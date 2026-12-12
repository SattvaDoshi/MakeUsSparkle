import { razorpayClient, razorpayKeyId, razorpayKeySecret } from "../config/payment.config.js";
import { createHmac, timingSafeEqual } from "crypto";
import Order from "../models/order.model.js";
import User from "../models/user.model.js";
import { normalizeOrderItem, resolveProductId } from "./orderItemSelection.service.js";
import affiliateService from "./affiliate.service.js";
import abandonedService from "./abandoned.service.js";
import inventoryService from "./inventory.service.js";
import Coupon from "../models/coupon.model.js";
import { priceOrder } from "./pricing.service.js";
import { failPendingOrder, completePaidOrder, releaseOrderPerks } from "./orderLifecycle.service.js";

class PaymentService {
	async resolveProductId(item = {}) {
		return resolveProductId(item);
	}

	/**
	 * Creates a Razorpay order and a pending order in the database.
	 * Returns the Razorpay order details so the frontend can open the Razorpay Checkout modal.
	 */
	async createPaymentOrder(userId, orderData) {
		try {
			if (!razorpayClient) {
				throw new Error("Razorpay credentials are not configured");
			}

			// What the shopper owes is decided here, from the catalog — never from the request body.
			const priced = await priceOrder(userId, orderData);
			if (priced.paymentMode === "COD") throw new Error("Use the cash-on-delivery order flow for COD.");
			const paymentMode = priced.paymentMode;
			const totalAmount = priced.totalAmount;
			const advanceAmount = priced.advanceAmount;
			const balanceAmount = priced.balanceAmount;

			// Amount in paise (Razorpay expects integer paise)
			const amountInPaise = Math.round(advanceAmount * 100);

			const orderItems = await Promise.all(
				(orderData.items || []).map((item) => normalizeOrderItem(item))
			);
			const userDoc = await User.findById(userId);
			const shippingAddress = orderData.shippingAddress
				? { ...orderData.shippingAddress, name: orderData.shippingAddress.name || userDoc?.name || "Customer" }
				: undefined;
			const billingAddress = (orderData.billingAddress || orderData.shippingAddress)
				? { ...(orderData.billingAddress || orderData.shippingAddress), name: (orderData.billingAddress || orderData.shippingAddress)?.name || userDoc?.name || "Customer" }
				: undefined;

			// 1. Take the shopper's reward points / coupon use (atomic: only if the balance still covers it).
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

			// 2. Save the order BEFORE contacting Razorpay, so a payment can never exist without an order to match it.
			let order;
			try {
				order = await Order.create({
					user: userId,
					items: orderItems,
					totalAmount,
					advanceAmount,
					balanceAmount,
					paidAmount: 0,
					shippingAddress,
					billingAddress,
					address: shippingAddress,
					isGift: orderData.isGift,
					giftMessage: orderData.giftMessage,
					status: "placed",
					paymentStatus: "pending",
					paymentMode,
					deliveryType: priced.deliveryType,
					discountAmount: priced.discountAmount,
					discountCode: priced.discountCode || undefined,
					autoDiscountAmount: priced.autoDiscountAmount,
					appliedOffers: priced.appliedOffers,
					rewardPointsRedeemed: rewardPointsToRedeem,
				});
			} catch (err) {
				// No order to release against: hand the perks straight back.
				if (rewardPointsToRedeem > 0) await User.updateOne({ _id: userId }, { $inc: { rewardPoints: rewardPointsToRedeem } });
				if (priced.discountCode) await Coupon.updateOne({ code: priced.discountCode, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } });
				throw err;
			}

			// 3. Create the Razorpay order. If that fails, cancel the order and give everything back.
			let rzpOrder;
			try {
				rzpOrder = await razorpayClient.orders.create({
					amount: amountInPaise,
					currency: "INR",
					receipt: String(order._id),
					payment_capture: 1,
					notes: {
						orderId: String(order._id),
						userId: String(userId),
						paymentMode,
					},
				});

				order.razorpayOrderId = rzpOrder.id;
				await order.save();
			} catch (err) {
				await failPendingOrder(order._id).catch((e) => console.error("Could not unwind order after Razorpay error:", e.message));
				throw err;
			}

			// Record affiliate attribution (pending commission awaiting delivery)
			await affiliateService.onOrderCreated(order, orderData);

			return {
				success: true,
				orderId: order._id,
				razorpayOrderId: rzpOrder.id,
				keyId: razorpayKeyId,
				amount: advanceAmount,
				amountInPaise,
				currency: rzpOrder.currency || "INR",
			};
		} catch (error) {
			console.error("Error creating payment order:", error);
			throw error;
		}
	}

	/**
	 * Verifies the Razorpay payment signature and payment status, then settles the order.
	 */
	async verifyPayment(paymentData, userId) {
		try {
			const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = paymentData || {};
			if (
				typeof orderId !== "string" ||
				typeof razorpay_order_id !== "string" ||
				typeof razorpay_payment_id !== "string" ||
				typeof razorpay_signature !== "string"
			) {
				throw new Error("Invalid payment reference");
			}

			// The Razorpay order must belong to THIS order, and the order to THIS user.
			const target = await Order.findById(orderId);
			if (!target || String(target.user) !== String(userId) || target.razorpayOrderId !== razorpay_order_id) {
				throw new Error("Order not found");
			}
			if (target.paymentStatus === "paid" || target.paymentStatus === "partial_paid") {
				return { success: true, state: "paid", message: "Payment already verified", order: target };
			}
			if (target.paymentStatus !== "pending") {
				throw new Error("This payment did not go through, so the order was cancelled.");
			}

			if (!razorpayKeySecret || !razorpayClient) {
				throw new Error("Razorpay credentials are not configured");
			}

			// Verify HMAC-SHA256 signature from Razorpay Checkout
			const expectedSig = createHmac("sha256", razorpayKeySecret)
				.update(`${razorpay_order_id}|${razorpay_payment_id}`)
				.digest("hex");

			const sigBuf = Buffer.from(razorpay_signature, "utf8");
			const expectedBuf = Buffer.from(expectedSig, "utf8");
			if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
				throw new Error("Payment signature verification failed");
			}

			// Confirm payment details directly with Razorpay API
			const rzpPayment = await razorpayClient.payments.fetch(razorpay_payment_id);
			if (!rzpPayment || rzpPayment.order_id !== razorpay_order_id) {
				throw new Error("Payment does not match order");
			}

			if (rzpPayment.status === "failed") {
				await failPendingOrder(target._id);
				throw new Error("Payment was not completed, so the order was cancelled.");
			}

			if (rzpPayment.status === "captured" || rzpPayment.status === "authorized") {
				const { order } = await completePaidOrder(target._id, {
					transactionId: razorpay_payment_id,
					signature: razorpay_signature,
					paidPaise: Number(rzpPayment.amount),
				});
				abandonedService.clearOnPurchase({ userId, sessionId: paymentData.cartSessionId }).catch((err) => {
					console.warn("Failed to clear abandoned cart after Razorpay verify:", err?.message || err);
				});
				return { success: true, state: "paid", message: "Payment verified successfully", order };
			}

			return { success: true, state: "pending", message: "Your payment is still being confirmed." };
		} catch (error) {
			console.error("Payment verification error:", error);
			throw error;
		}
	}

	/**
	 * Cancels a pending order when the shopper dismisses Razorpay modal or payment fails,
	 * immediately releasing any reserved reward points or coupon usage.
	 */
	async failPayment(orderId, userId) {
		try {
			if (!orderId) throw new Error("Order ID is required");
			const target = await Order.findById(orderId);
			if (!target || String(target.user) !== String(userId)) {
				throw new Error("Order not found");
			}
			if (target.paymentStatus === "pending") {
				await failPendingOrder(target._id);
			}
			return { success: true, message: "Pending payment cancelled" };
		} catch (error) {
			console.error("Fail payment error:", error);
			throw error;
		}
	}

	async getOrderStatus(orderId) {
		try {
			const order = await Order.findById(orderId);
			if (!order) {
				throw new Error("Order not found");
			}

			return {
				success: true,
				orderId: order._id,
				status: order.status,
				paymentStatus: order.paymentStatus,
				totalAmount: order.totalAmount,
			};
		} catch (error) {
			console.error("Error fetching order status:", error);
			throw error;
		}
	}

	async refundPayment(orderId, reason) {
		try {
			const order = await Order.findById(orderId);
			if (!order) {
				throw new Error("Order not found");
			}

			if (order.paymentStatus !== "paid" && order.paymentStatus !== "partial_paid") {
				throw new Error("Cannot refund an unpaid order");
			}

			// Razorpay refund can be triggered via their dashboard or API — mark as refunded here
			order.paymentStatus = "refunded";
			order.status = "cancelled";
			order.refundReason = reason;
			await order.save();

			await inventoryService.restoreOrderInventory(order);
			await releaseOrderPerks(order._id);

			return {
				success: true,
				message: "Refund processed successfully",
				order,
			};
		} catch (error) {
			console.error("Refund error:", error);
			throw error;
		}
	}
}

export default new PaymentService();
