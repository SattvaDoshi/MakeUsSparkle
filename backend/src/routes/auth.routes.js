import { Router } from "express";
import {
	completeOtpSignup,
	forgotPassword,
	getMe,
	login,
	logout,
	register,
	resendOtp,
	resetPassword,
	sendOtp,
	verifyEmail,
	verifyOtp,
} from "../controllers/auth.controller.js";
import { loginLimiter, accountLimiter } from "../middleware/rateLimit.js";
import { requireAuth } from "../middleware/auth.middleware.js";

const router = Router();

router.post("/register", accountLimiter, register);
router.post("/login", loginLimiter, login);
router.post("/logout", logout);
router.get("/me", requireAuth, getMe);
router.post("/forgot-password", accountLimiter, forgotPassword);
router.post("/reset-password", accountLimiter, resetPassword);
router.post("/verify-email", accountLimiter, verifyEmail);
router.post("/otp/send", accountLimiter, sendOtp);
router.post("/otp/resend", accountLimiter, resendOtp);
router.post("/otp/verify", loginLimiter, verifyOtp);
router.post("/otp/complete-signup", accountLimiter, completeOtpSignup);

export default router;