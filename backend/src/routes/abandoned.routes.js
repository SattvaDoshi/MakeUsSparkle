import { Router } from "express";
import {
	convertAbandonedCart,
	deleteAbandonedCart,
	getAbandonedCarts,
	syncAbandonedCart,
} from "../controllers/abandoned.controller.js";
import { optionalAuth, requireAdmin, requireAuth } from "../middleware/auth.middleware.js";

const router = Router();

router.post("/sync", optionalAuth, syncAbandonedCart);
router.get("/admin", requireAuth, requireAdmin, getAbandonedCarts);
router.post("/admin/:id/convert", requireAuth, requireAdmin, convertAbandonedCart);
router.delete("/admin/:id", requireAuth, requireAdmin, deleteAbandonedCart);

export default router;
