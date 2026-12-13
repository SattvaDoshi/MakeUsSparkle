import mongoose from "mongoose";

const abandonedItemSchema = new mongoose.Schema(
	{
		productId: { type: String, default: "" },
		name: { type: String, required: true, trim: true },
		image: { type: String, default: "" },
		price: { type: Number, default: 0 },
		quantity: { type: Number, default: 1 },
		color: { type: String, default: "" },
		size: { type: String, default: "" },
		chain: { type: String, default: "" },
		chainLabel: { type: String, default: "" },
		customNote: { type: String, default: "" },
		customData: { type: mongoose.Schema.Types.Mixed, default: undefined },
		selectedCharms: { type: [mongoose.Schema.Types.Mixed], default: [] },
		giftBox: { type: Boolean, default: false },
		giftBoxDetails: { type: mongoose.Schema.Types.Mixed, default: undefined },
		giftMessage: { type: String, default: "" },
	},
	{ _id: false }
);

const abandonedSchema = new mongoose.Schema(
	{
		user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
		sessionId: { type: String, default: null, index: true },
		items: { type: [abandonedItemSchema], default: [] },
		cartTotal: { type: Number, default: 0 },
		itemCount: { type: Number, default: 0 },
		isGift: { type: Boolean, default: false },
		selectedGiftId: { type: String, default: null },
		giftMessage: { type: String, default: "" },
		status: {
			type: String,
			enum: ["active", "recovery_email_sent", "payment_link_sent", "recovered"],
			default: "active",
		},
		paymentLink: { type: String, default: "" },
		draftOrderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", default: null },
		lastActivityAt: { type: Date, default: Date.now, index: true },
	},
	{ timestamps: true }
);

const AbandonedCart = mongoose.models.AbandonedCart || mongoose.model("AbandonedCart", abandonedSchema);

export default AbandonedCart;
export { abandonedSchema };
