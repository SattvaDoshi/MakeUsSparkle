import axios from "axios";

const MSG91_BASE = "https://control.msg91.com/api/v5/otp";

function getConfig() {
	const authKey = process.env.MSG91_AUTH_KEY?.trim();
	const templateId = process.env.MSG91_OTP_TEMPLATE_ID?.trim();
	if (!authKey || !templateId) {
		throw new Error("OTP service is not configured. Missing MSG91 credentials.");
	}
	return { authKey, templateId };
}

/** Normalize an Indian mobile number to 10 digits (e.g. "9876543210"). */
export function normalizeIndianPhone(raw) {
	const digits = String(raw || "").replace(/\D/g, "");
	const tenDigits = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
	if (!/^[6-9]\d{9}$/.test(tenDigits)) {
		throw new Error("Please enter a valid 10-digit Indian mobile number.");
	}
	return tenDigits;
}

class Msg91Service {
	async sendOtp(phone) {
		const tenDigits = normalizeIndianPhone(phone);
		const { authKey, templateId } = getConfig();
		const mobile = `91${tenDigits}`;

		const { data } = await axios.post(
			MSG91_BASE,
			{},
			{
				params: {
					template_id: templateId,
					mobile,
					otp_length: 4,
					otp_expiry: 10,
				},
				headers: {
					authkey: authKey,
					"Content-Type": "application/json",
				},
				timeout: 10000,
			}
		);

		if (data?.type !== "success") {
			throw new Error(data?.message || "Failed to send OTP. Please try again.");
		}
		return { success: true, phone: tenDigits };
	}

	async resendOtp(phone, retryType = "text") {
		const tenDigits = normalizeIndianPhone(phone);
		const { authKey } = getConfig();
		const mobile = `91${tenDigits}`;

		const { data } = await axios.get(`${MSG91_BASE}/retry`, {
			params: {
				retrytype: retryType,
				mobile,
			},
			headers: { authkey: authKey },
			timeout: 10000,
		});

		if (data?.type !== "success") {
			throw new Error(data?.message || "Failed to resend OTP. Please try again.");
		}
		return { success: true };
	}

	async verifyOtp(phone, otp) {
		const tenDigits = normalizeIndianPhone(phone);
		const cleanOtp = String(otp || "").replace(/\D/g, "");
		if (!/^\d{4}$/.test(cleanOtp)) {
			throw new Error("Please enter a valid 4-digit OTP.");
		}

		const { authKey } = getConfig();
		const mobile = `91${tenDigits}`;

		const { data } = await axios.get(`${MSG91_BASE}/verify`, {
			params: {
				otp: cleanOtp,
				mobile,
			},
			headers: { authkey: authKey },
			timeout: 10000,
		});

		if (data?.type !== "success") {
			throw new Error(data?.message || "Invalid or expired OTP.");
		}
		return { success: true, phone: tenDigits };
	}
}

export default new Msg91Service();
