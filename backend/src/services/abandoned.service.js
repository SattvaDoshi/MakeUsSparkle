import AbandonedCart from "../models/abandonedCart.model.js";
import Order from "../models/order.model.js";
import { razorpayClient } from "../config/payment.config.js";
import { normalizeOrderItem } from "./orderItemSelection.service.js";
import inventoryService from "./inventory.service.js";

class AbandonedCartService {
	async syncCart({ userId, sessionId, items, cartTotal, itemCount, isGift, selectedGiftId, giftMessage }) {
		const cleanSession = typeof sessionId === "string" ? sessionId.trim() : "";
		if (!userId && !cleanSession) {
			return { success: true, skipped: true };
		}

		const normalizedItems = Array.isArray(items)
			? items
					.filter((i) => i && i.name)
					.map((i) => ({
						productId: String(i.productId || i.id || i.sourceId || ""),
						name: String(i.name),
						image: String(i.image || ""),
						price: Number(i.price) || 0,
						quantity: Math.max(1, Number(i.quantity || i.qty) || 1),
						color: String(i.color || ""),
						size: String(i.size || ""),
						chain: String(i.chain || ""),
						chainLabel: String(i.chainLabel || ""),
						customNote: String(i.customNote || ""),
						customData: i.customData && typeof i.customData === "object" ? i.customData : undefined,
						selectedCharms: Array.isArray(i.selectedCharms) ? i.selectedCharms : [],
						giftBox: Boolean(i.giftBox),
						giftBoxDetails: i.giftBoxDetails && typeof i.giftBoxDetails === "object" ? i.giftBoxDetails : undefined,
						giftMessage: String(i.giftMessage || ""),
					}))
			: [];

		const identityQuery = userId
			? cleanSession
				? { $or: [{ user: userId }, { sessionId: cleanSession }] }
				: { user: userId }
			: { sessionId: cleanSession };

		if (normalizedItems.length === 0) {
			await AbandonedCart.deleteMany(identityQuery);
			return { success: true, cleared: true };
		}

		const existing = await AbandonedCart.findOne(identityQuery).sort({ updatedAt: -1 });
		const payload = {
			...(userId ? { user: userId } : {}),
			...(cleanSession ? { sessionId: cleanSession } : {}),
			items: normalizedItems,
			cartTotal: Number(cartTotal) || normalizedItems.reduce((sum, i) => sum + i.price * i.quantity, 0),
			itemCount: Number(itemCount) || normalizedItems.reduce((sum, i) => sum + i.quantity, 0),
			isGift: Boolean(isGift),
			selectedGiftId: selectedGiftId ? String(selectedGiftId) : null,
			giftMessage: typeof giftMessage === "string" ? giftMessage : "",
			status: "active",
			lastActivityAt: new Date(),
		};

		if (existing) {
			Object.assign(existing, payload);
			await existing.save();
			await AbandonedCart.deleteMany({ ...identityQuery, _id: { $ne: existing._id } });
			return { success: true, abandoned: existing };
		}

		const abandoned = await AbandonedCart.create(payload);
		return { success: true, abandoned };
	}

	async clearOnPurchase({ userId, sessionId }) {
		const cleanSession = typeof sessionId === "string" ? sessionId.trim() : "";
		const conditions = [];
		if (userId) conditions.push({ user: userId });
		if (cleanSession) conditions.push({ sessionId: cleanSession });
		if (conditions.length === 0) return { success: true, deletedCount: 0 };

		const res = await AbandonedCart.deleteMany(
			conditions.length === 1 ? conditions[0] : { $or: conditions }
		);
		return { success: true, deletedCount: res.deletedCount || 0 };
	}

	async getAbandonedCarts(filters = {}) {
		const query = { "items.0": { $exists: true } };
		if (filters.userId) query.user = filters.userId;
		if (filters.status) query.status = filters.status;

		let abandoned = await AbandonedCart.find(query)
			.populate("user", "name email phone")
			.populate("draftOrderId", "paymentStatus")
			.sort({ lastActivityAt: -1, updatedAt: -1 })
			.lean();

		// Auto-remove carts whose draft Razorpay Payment Link order has already been paid
		const paidIds = abandoned
			.filter((c) => c.draftOrderId && (c.draftOrderId.paymentStatus === "paid" || c.draftOrderId.paymentStatus === "partial_paid"))
			.map((c) => c._id);
		if (paidIds.length > 0) {
			await AbandonedCart.deleteMany({ _id: { $in: paidIds } });
			const paidSet = new Set(paidIds.map(String));
			abandoned = abandoned.filter((c) => !paidSet.has(String(c._id)));
		}

		return { success: true, abandoned };
	}

	async convertToOrder(cartId, options = {}) {
		const abandoned = await AbandonedCart.findById(cartId).populate("user", "name email phone");
		if (!abandoned) throw new Error("Abandoned cart not found");
		if (!abandoned.items || abandoned.items.length === 0) {
			throw new Error("Abandoned cart has no items");
		}

		const paymentMode = options.paymentMode === "COD" ? "COD" : "ONLINE";
		const discountAmount = Math.max(0, Number(options.discountAmount) || 0);
		const subtotal = Number(abandoned.cartTotal) || abandoned.items.reduce((s, i) => s + (i.price || 0) * (i.quantity || 1), 0);
		const totalAmount = Math.max(1, Math.round(subtotal - discountAmount));

		const customerName = String(options.customerName || abandoned.user?.name || "Customer").trim();
		const customerPhone = String(options.customerPhone || abandoned.user?.phone || "").replace(/\D/g, "").slice(-10);
		const customerEmail = String(options.customerEmail || abandoned.user?.email || "").trim();

		const orderItems = [];
		for (const item of abandoned.items) {
			const normalized = await normalizeOrderItem({
				productId: item.productId,
				name: item.name,
				price: item.price,
				quantity: item.quantity,
				color: item.color,
				size: item.size,
				chain: item.chain,
				customNote: item.customNote,
				customData: item.customData,
				selectedCharms: item.selectedCharms,
				giftBox: item.giftBox,
				giftBoxDetails: item.giftBoxDetails,
			});
			orderItems.push(normalized);
		}

		const order = await Order.create({
			user: abandoned.user?._id || undefined,
			items: orderItems,
			totalAmount,
			discountAmount,
			isGift: Boolean(abandoned.isGift),
			giftMessage: abandoned.giftMessage || undefined,
			shippingAddress: {
				name: customerName,
				phone: customerPhone,
			},
			status: "placed",
			paymentStatus: "pending",
			paymentMode,
		});

		let paymentLink = null;
		if (paymentMode === "ONLINE") {
			if (!razorpayClient) {
				await Order.findByIdAndDelete(order._id);
				throw new Error("Razorpay is not configured on the server.");
			}
			const customerPayload = { name: customerName };
			if (customerPhone.length === 10) customerPayload.contact = `+91${customerPhone}`;
			if (customerEmail) customerPayload.email = customerEmail;

			const link = await razorpayClient.paymentLink.create({
				amount: Math.round(totalAmount * 100),
				currency: "INR",
				description: `Make You Sparkle Order #${String(order._id).slice(-6).toUpperCase()}`,
				reference_id: String(order._id),
				customer: customerPayload,
				notify: { sms: false, email: false },
			});
			paymentLink = link?.short_url || null;
			abandoned.status = "payment_link_sent";
			abandoned.paymentLink = paymentLink || "";
			abandoned.draftOrderId = order._id;
			await abandoned.save();
		} else {
			await inventoryService.deductOrderInventory(order);
			await AbandonedCart.findByIdAndDelete(abandoned._id);
		}

		return { success: true, order, paymentLink };
	}

	async deleteAbandonedCart(cartId) {
		await AbandonedCart.findByIdAndDelete(cartId);
		return { success: true, message: "Abandoned cart deleted" };
	}
}

export default new AbandonedCartService();
