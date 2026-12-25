import { releaseOrderPerks } from "./orderLifecycle.service.js";
import Order from "../models/order.model.js";
import User from "../models/user.model.js";
import Review from "../models/review.model.js";
import emailService from "./email.service.js";
import { normalizeOrderItem, resolveProductId, isSelectableCategory } from "./orderItemSelection.service.js";
import Offer from "../models/offer.model.js";
import Coupon from "../models/coupon.model.js";
import inventoryService from "./inventory.service.js";
import affiliateService from "./affiliate.service.js";
import { syncOrderToItl } from "./ithinkLogistics.service.js";
import abandonedService from "./abandoned.service.js";
import { priceOrder } from "./pricing.service.js";

class OrderService {
	async resolveProductId(item = {}) {
		return resolveProductId(item);
	}

	async getOrders(userId) {
		try {
			const rawOrders = await Order.find({ user: userId })
				.populate("items.product")
				.populate("items.selectedCharms")
				.populate("items.selectionGroups.items.item")
				.sort({ createdAt: -1 })
				.lean();

			const userReviews = await Review.find({ user: userId }).lean();
			const reviewMap = new Map();
			for (const r of userReviews) {
				if (r.product) reviewMap.set(String(r.product), r);
				if (r.combo) reviewMap.set(String(r.combo), r);
			}

			const orders = rawOrders.map((order) => {
				const items = (order.items || []).map((item) => {
					const prodObj =
						item.product && typeof item.product === "object" ? item.product : null;
					const targetId =
						(prodObj ? String(prodObj._id) : null) ||
						(typeof item.product === "string" ? String(item.product) : null) ||
						item.sourceId ||
						item._id;

					const name =
						item.name ||
						(prodObj ? prodObj.name || prodObj.title : null) ||
						"Order item";
					const image =
						(prodObj ? prodObj.mainImage || (prodObj.images && prodObj.images[0]) || (prodObj.variants && prodObj.variants[0]?.image) : null) ||
						null;
					const rev = targetId ? reviewMap.get(String(targetId)) : null;

					return {
						...item,
						name,
						image,
						productId: targetId,
						reviewed: Boolean(rev),
						rating: rev ? rev.rating || 5 : 0,
						reviewText: rev ? rev.body || "" : "",
					};
				});
				return {
					...order,
					items,
				};
			});

			return { success: true, orders };
		} catch (error) {
			console.error("Error fetching orders:", error);
			throw error;
		}
	}

	async getOrderById(orderId, userId) {
		try {
			const order = await Order.findOne({ _id: orderId, user: userId })
				.populate("items.product")
				.populate("items.selectedCharms")
				.populate("items.selectionGroups.items.item");
			if (!order) {
				throw new Error("Order not found");
			}
			return { success: true, order };
		} catch (error) {
			console.error("Error fetching order:", error);
			throw error;
		}
	}

	async createOrder(userId, orderData) {
		try {
			// Validate: warn (don't block) when a selectable-category item has no selections
			for (const item of orderData.items || []) {
				const cat = item.category || item.parentCategory || item.sourceId || "";
				if (isSelectableCategory(cat)) {
					const hasSelections =
						(Array.isArray(item.selectionGroups) && item.selectionGroups.some((g) => g.items?.length > 0)) ||
						(Array.isArray(item.selectedCharms) && item.selectedCharms.length > 0);
					if (!hasSelections) {
						console.warn(
							`[Order] Item "${item.name || cat}" belongs to selectable category "${cat}" but has no selectionGroups or selectedCharms.`
						);
					}
				}
			}

			// Every amount comes from the server's own pricing, never from the request body.
			// Online and partial-COD orders are created by the payment flow (/payment/create-order) and only become
			// "placed" once the money arrives. This endpoint must never accept them, or an unpaid order could be placed.
			const priced = await priceOrder(userId, orderData);
			if (priced.paymentMode !== "COD") throw new Error("Online and partial-COD orders must be paid through the payment flow.");
			const orderItems = await Promise.all((orderData.items || []).map((item) => normalizeOrderItem(item)));

			// Handle reward points redemption (atomic: only deducts if the balance still covers it)
			const rewardPointsToRedeem = priced.rewardPointsRedeemed;
			if (rewardPointsToRedeem > 0) {
				const deducted = await User.findOneAndUpdate(
					{ _id: userId, rewardPoints: { $gte: rewardPointsToRedeem } },
					{ $inc: { rewardPoints: -rewardPointsToRedeem } }
				);
				if (!deducted) throw new Error("Insufficient reward points");
			}
			if (priced.discountCode) {
				await Coupon.updateOne({ code: priced.discountCode }, { $inc: { usedCount: 1 } });
			}

			const userDoc = await User.findById(userId);
			const shippingAddress = orderData.shippingAddress
				? { ...orderData.shippingAddress, name: orderData.shippingAddress.name || userDoc?.name || "Customer" }
				: undefined;
			const billingAddress = (orderData.billingAddress || orderData.shippingAddress)
				? { ...(orderData.billingAddress || orderData.shippingAddress), name: (orderData.billingAddress || orderData.shippingAddress)?.name || userDoc?.name || "Customer" }
				: undefined;

			const order = await Order.create({
				user: userId,
				items: orderItems,
				totalAmount: priced.totalAmount,
				advanceAmount: priced.advanceAmount,
				balanceAmount: priced.balanceAmount,
				paidAmount: 0,
				shippingAddress,
				billingAddress,
				address: shippingAddress,
				isGift: orderData.isGift,
				giftMessage: orderData.giftMessage,
				status: "placed",
				paymentStatus: "pending",
				paymentMode: priced.paymentMode,
				deliveryType: priced.deliveryType,
				discountAmount: priced.discountAmount,
				discountCode: priced.discountCode || undefined,
				autoDiscountAmount: priced.autoDiscountAmount,
				rewardPointsRedeemed: rewardPointsToRedeem,
				appliedOffers: priced.appliedOffers,
			});

			// Deduct inventory for all items in the order
			await inventoryService.deductOrderInventory(order);

			abandonedService.clearOnPurchase({ userId, sessionId: orderData.cartSessionId }).catch((err) => {
				console.warn("Failed to clear abandoned cart after COD order:", err?.message || err);
			});

			if (priced.appliedOffers.length > 0) {
				const offerIds = priced.appliedOffers.map((o) => o.id);
				await Offer.updateMany(
					{ _id: { $in: offerIds } },
					{ $inc: { usedCount: 1 } }
				);
			}

			if (priced.paymentMode === 'COD') {
				const populatedOrder = await order.populate([
					{ path: "user" },
					{ path: "items.product", select: "title" },
					{ path: "items.selectedCharms" },
					{ path: "items.selectionGroups.items.item" },
				]);
				await emailService.sendOrderConfirmationEmail(populatedOrder.user.email, populatedOrder.orderNumber || populatedOrder._id, populatedOrder.items, populatedOrder.totalAmount);
				await syncOrderToItl(order);
			}

			// Record affiliate attribution (pending commission awaiting delivery)
			await affiliateService.onOrderCreated(order, orderData);

			return { success: true, order };
		} catch (error) {
			console.error("Error creating order:", error);
			throw error;
		}
	}

	async updateOrder(orderId, updateData, userId) {
		try {
			const order = await Order.findOneAndUpdate({ _id: orderId, user: userId }, updateData, { returnDocument: "after" });

			if (!order) {
				throw new Error("Order not found");
			}

			return { success: true, order };
		} catch (error) {
			console.error("Error updating order:", error);
			throw error;
		}
	}

	async updateOrderStatus(orderId, status) {
		try {
			const order = await Order.findByIdAndUpdate(orderId, { status }, { returnDocument: "after" });

			if (!order) {
				throw new Error("Order not found");
			}

			if (status === "cancelled") {
				await inventoryService.restoreOrderInventory(order);
				await releaseOrderPerks(order._id);
			}

			// When admin marks order delivered, reflect commission in affiliate dashboard!
			if (status === "delivered" || status === "completed") {
				await affiliateService.onOrderDelivered(order);
			} else if (status === "cancelled" || status === "rto") {
				await affiliateService.onOrderCancelled(order);
			}

			return { success: true, order };
		} catch (error) {
			console.error("Error updating order status:", error);
			throw error;
		}
	}

	async cancelOrder(orderId, userId) {
		try {
			const order = await Order.findOne({ _id: orderId, user: userId });

			if (!order) {
				throw new Error("Order not found");
			}

			if (["completed", "shipped", "delivered"].includes(order.status)) {
				throw new Error("Cannot cancel a shipped or delivered order");
			}

			order.status = "cancelled";
			await order.save();

			await inventoryService.restoreOrderInventory(order);
			await releaseOrderPerks(order._id);
			await affiliateService.onOrderCancelled(order);

			return { success: true, message: "Order cancelled successfully", order };
		} catch (error) {
			console.error("Error cancelling order:", error);
			throw error;
		}
	}

	async sendShipmentNotification(orderId, trackingNumber, carrier) {
		try {
			const order = await Order.findByIdAndUpdate(orderId, { status: "shipped", trackingNumber, carrier }, { returnDocument: "after" });

			if (!order) {
				throw new Error("Order not found");
			}

			// Send email notification
			const user = await order.populate("user");
			await emailService.sendShipmentNotificationEmail(user.user.email, trackingNumber, carrier);

			return { success: true, message: "Shipment notification sent", order };
		} catch (error) {
			console.error("Error sending shipment notification:", error);
			throw error;
		}
	}
}

export default new OrderService();
