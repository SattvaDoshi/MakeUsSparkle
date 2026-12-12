import jwt from "jsonwebtoken";
import { getJwtSecret } from "../config/jwt.js";

export function requireAuth(req, res, next) {
	const authHeader = req.headers.authorization || "";
	const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

	if (!token) {
		return res.status(401).json({ success: false, message: "Authentication required" });
	}

	try {
		const payload = jwt.verify(token, getJwtSecret());
		const userId = payload.sub || payload.id || payload._id || payload.userId;

		if (!userId) {
			return res.status(401).json({ success: false, message: "Invalid token payload" });
		}

		req.user = {
			_id: String(userId),
			id: String(userId),
			role: payload.role,
			email: payload.email,
		};
		next();
	} catch {
		return res.status(401).json({ success: false, message: "Invalid or expired token" });
	}

	return undefined;
}

export function optionalAuth(req, _res, next) {
	const authHeader = req.headers.authorization || "";
	const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
	if (!token) return next();

	try {
		const payload = jwt.verify(token, getJwtSecret());
		const userId = payload.sub || payload.id || payload._id || payload.userId;
		if (userId) {
			req.user = {
				_id: String(userId),
				id: String(userId),
				role: payload.role,
				email: payload.email,
			};
		}
	} catch {
		// Ignore invalid/expired token for optional auth
	}
	next();
}

export function requireAdmin(req, res, next) {
	const role = req.user?.role;

	if (role !== "admin") {
		return res.status(403).json({ success: false, message: "Admin access required" });
	}

	next();
}