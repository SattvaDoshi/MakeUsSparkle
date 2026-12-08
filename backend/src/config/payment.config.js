import Razorpay from "razorpay";

const razorpayKeyId = (process.env.RAZORPAY_KEY_ID || "").trim();
const razorpayKeySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();

const hasRazorpayCredentials = Boolean(razorpayKeyId && razorpayKeySecret);

// Initialize Razorpay client only when credentials are available so app startup
// does not fail in local/dev environments.
let razorpayClient = null;
if (hasRazorpayCredentials) {
	try {
		razorpayClient = new Razorpay({
			key_id: razorpayKeyId,
			key_secret: razorpayKeySecret,
		});
	} catch (err) {
		console.warn("Razorpay client init warning:", err.message);
	}
}

export { razorpayClient, razorpayKeyId, razorpayKeySecret };
