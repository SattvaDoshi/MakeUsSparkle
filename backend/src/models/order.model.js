import mongoose from "mongoose";

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, unique: true, sparse: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    items: [
      {
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
        sourceId: String,
        name: String,
        category: String,
        quantity: Number,
        price: Number,
        color: String,
        colorHex: String,
        size: String,
        chain: String,
        chainLabel: String,
        chainImage: String,
        sku: String,
        customNote: String,
        customImages: [String],
        customData: mongoose.Schema.Types.Mixed,
        giftBox: { type: Boolean, default: false },
        giftBoxDetails: {
          heading: String,
          description: String,
          price: Number,
          image: String,
        },
        selectedCharms: [{ type: mongoose.Schema.Types.ObjectId, ref: "CharmItem" }],
        selectionGroups: [
          {
            type: { type: String, default: "multi_item_selection" },
            category: String,
            label: String,
            selectionKey: String,
            // itemRefModel stored for metadata / future multi-model support
            itemRefModel: { type: String, default: "CharmItem" },
            items: [
              {
                // ObjectId reference — currently always a CharmItem.
                // Using ref: "CharmItem" directly (refPath on a nested subdoc field
                // requires the refPath field to be on the same subdocument, which
                // Mongoose does not support reliably across nested arrays).
                item: { type: mongoose.Schema.Types.ObjectId, ref: "CharmItem" },
                sourceId: String,
                name: String,
                quantity: { type: Number, default: 1 },
                price: { type: Number, default: 0 },
                image: String,
                images: [String],
                emoji: String,
                customText: String,
                customData: mongoose.Schema.Types.Mixed,
              },
            ],
            metadata: mongoose.Schema.Types.Mixed,
          },
        ],
      },
    ],
    totalAmount: Number,
    advanceAmount: { type: Number, default: 0 },
    balanceAmount: { type: Number, default: 0 },
    paidAmount: { type: Number, default: 0 },
    isGift: Boolean,
    giftMessage: String,
    paymentMode: {
      type: String,
      enum: ["COD", "ONLINE", "PARTIAL_COD"],
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "partial_paid", "failed", "refunded"],
      default: "pending",
    },
    inventoryDeducted: {
      type: Boolean,
      default: false,
    },
    razorpayOrderId: String,         // Razorpay order_id (rzp_order)
    razorpayPaymentId: String,       // Razorpay payment_id returned after payment
    razorpaySignature: String,       // Razorpay signature verified on server
    phonePeOrderId: String,          // Legacy PhonePe merchantOrderId
    phonePeTransactionId: String,    // Legacy PhonePe transactionId
    deliveryCharge: Number,
    deliveryType: { type: String, enum: ["standard", "express"], default: "standard" },
    discountAmount: { type: Number, default: 0 },
    discountCode: String,
    autoDiscountAmount: { type: Number, default: 0 },
    rewardPointsRedeemed: { type: Number, default: 0 },
    perksReleased: { type: Boolean, default: false }, // reward points / coupon use already handed back (cancel, failed payment)
    affiliateUser: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    affiliateCode: { type: String, default: null },
    affiliateLink: { type: mongoose.Schema.Types.ObjectId, ref: "AffiliateLink", default: null },
    affiliateProduct: { type: mongoose.Schema.Types.ObjectId, ref: "Product", default: null },
    appliedOffers: [
      {
        id: String,
        title: String,
        amount: Number,
      }
    ],
    shippingAddress: {
      name: String,
      addressLine1: String,
      addressLine2: String,
      landmark: String,
      city: String,
      state: String,
      pincode: String,
      phone: String,
      alternativePhone: String,
    },
    billingAddress: {
      name: String,
      addressLine1: String,
      addressLine2: String,
      landmark: String,
      city: String,
      state: String,
      pincode: String,
      phone: String,
      alternativePhone: String,
    },
    address: {
      name: String,
      addressLine1: String,
      addressLine2: String,
      fullAddress: String,
      landmark: String,
      city: String,
      state: String,
      pincode: String,
      phone: String,
      alternativePhone: String,
    },
    status: {
      type: String,
      // "manifested" and "rto" are iThink-specific intermediate states added
      // without removing any existing enum values.
      enum: ["placed", "manifested", "shipped", "delivered", "cancelled", "rto"],
      default: "placed",
    },

    // iThink Logistics shipping details — added as a self-contained sub-document.
    // No existing fields are touched.
    shipping: {
      awbNumber:           { type: String, default: null },
      logisticName:        { type: String, default: null },
      trackingUrl:         { type: String, default: null },
      currentStatus:       { type: String, default: null },
      currentStatusCode:   { type: String, default: null },
      expectedDeliveryDate:{ type: String, default: null },
      pickupAddressId:     { type: String, default: null },
      lastSyncedAt:        { type: Date,   default: null },
      cancelStatus:        { type: String, default: null },
    },
  },
  { timestamps: true }
);

const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});
const Counter = mongoose.models.Counter || mongoose.model("Counter", counterSchema);

orderSchema.pre("save", async function () {
  if (this.isNew && !this.orderNumber) {
    const counter = await Counter.findOneAndUpdate(
      { _id: "orderNumber" },
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: "after" }
    );
    this.orderNumber = String(counter.seq).padStart(4, "0");
  }
});

const Order = mongoose.model("Order", orderSchema);

export default Order;
export { orderSchema };
