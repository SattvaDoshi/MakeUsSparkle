import abandonedService from "../services/abandoned.service.js";

export async function syncAbandonedCart(req, res) {
	try {
		const result = await abandonedService.syncCart({
			userId: req.user?._id || null,
			sessionId: req.body?.sessionId,
			items: req.body?.items,
			cartTotal: req.body?.cartTotal,
			itemCount: req.body?.itemCount,
			isGift: req.body?.isGift,
			selectedGiftId: req.body?.selectedGiftId,
			giftMessage: req.body?.giftMessage,
		});
		res.json(result);
	} catch (error) {
		console.error("Sync abandoned cart error:", error);
		res.status(400).json({ success: false, message: error.message });
	}
}

export async function getAbandonedCarts(req, res) {
	try {
		const filters = {
			userId: req.query.userId,
			status: req.query.status,
		};
		const result = await abandonedService.getAbandonedCarts(filters);
		res.json(result);
	} catch (error) {
		console.error("Get abandoned carts error:", error);
		res.status(400).json({ success: false, message: error.message });
	}
}

export async function convertAbandonedCart(req, res) {
	try {
		const result = await abandonedService.convertToOrder(req.params.id, req.body || {});
		res.status(201).json(result);
	} catch (error) {
		console.error("Convert abandoned cart error:", error);
		res.status(400).json({ success: false, message: error.message });
	}
}

export async function deleteAbandonedCart(req, res) {
	try {
		const result = await abandonedService.deleteAbandonedCart(req.params.id);
		res.json(result);
	} catch (error) {
		console.error("Delete abandoned cart error:", error);
		res.status(400).json({ success: false, message: error.message });
	}
}
