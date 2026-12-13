"use client";

import { useMemo, useState } from "react";

export type AdminAbandonedCartItem = {
	productId?: string;
	name: string;
	image?: string;
	price: number;
	quantity: number;
	color?: string;
	size?: string;
	chain?: string;
	chainLabel?: string;
	customNote?: string;
	customData?: { chainLength?: string; [key: string]: unknown };
	selectedCharms?: Array<string | { name?: string; sourceId?: string }>;
	giftBox?: boolean;
	giftBoxDetails?: { heading?: string; price?: number };
	giftMessage?: string;
};

export type AdminAbandonedCart = {
	_id: string;
	user?: { _id?: string; name?: string; email?: string; phone?: string } | null;
	sessionId?: string | null;
	items: AdminAbandonedCartItem[];
	cartTotal: number;
	itemCount: number;
	isGift?: boolean;
	selectedGiftId?: string | null;
	giftMessage?: string;
	status: "active" | "recovery_email_sent" | "payment_link_sent" | "recovered";
	paymentLink?: string;
	draftOrderId?: string | { _id?: string; paymentStatus?: string } | null;
	lastActivityAt?: string;
	updatedAt?: string;
};

export type ConvertCartPayload = {
	paymentMode: "ONLINE" | "COD";
	discountAmount: number;
	customerName: string;
	customerPhone: string;
	customerEmail?: string;
};

export type ConvertCartResult = {
	orderId?: string;
	paymentLink?: string | null;
	customerPhone?: string;
	customerName?: string;
	totalAmount?: number;
};

type Props = {
	abandonedCarts: AdminAbandonedCart[];
	onRefresh: () => void;
	onDelete: (id: string) => void;
	onConvertToOrder: (id: string, payload: ConvertCartPayload) => Promise<ConvertCartResult | null>;
};

function formatTime(value?: string) {
	if (!value) return "-";
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return "-";
	return d.toLocaleString("en-IN", {
		day: "2-digit",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	});
}

function cleanPhoneForWa(phone?: string): string {
	const digits = String(phone || "").replace(/\D/g, "");
	if (digits.length === 10) return `91${digits}`;
	if (digits.length === 12 && digits.startsWith("91")) return digits;
	return "";
}

export default function AdminAbandonedCartsTab({
	abandonedCarts,
	onRefresh,
	onDelete,
	onConvertToOrder,
}: Props) {
	const [search, setSearch] = useState("");
	const [typeFilter, setTypeFilter] = useState<"all" | "user" | "guest">("all");

	const [draftCart, setDraftCart] = useState<AdminAbandonedCart | null>(null);
	const [paymentMode, setPaymentMode] = useState<"ONLINE" | "COD">("ONLINE");
	const [discountInput, setDiscountInput] = useState("0");
	const [customerName, setCustomerName] = useState("");
	const [customerPhone, setCustomerPhone] = useState("");
	const [converting, setConverting] = useState(false);
	const [convertResult, setConvertResult] = useState<ConvertCartResult | null>(null);
	const [copiedLink, setCopiedLink] = useState(false);

	const filtered = useMemo(() => {
		const q = search.trim().toLowerCase();
		return abandonedCarts.filter((cart) => {
			if (typeFilter === "user" && !cart.user) return false;
			if (typeFilter === "guest" && cart.user) return false;
			if (!q) return true;
			const userText = `${cart.user?.name || ""} ${cart.user?.email || ""} ${cart.user?.phone || ""} ${cart.sessionId || ""}`.toLowerCase();
			const itemsText = (cart.items || []).map((i) => i.name).join(" ").toLowerCase();
			return userText.includes(q) || itemsText.includes(q);
		});
	}, [abandonedCarts, search, typeFilter]);

	const totalPotential = useMemo(
		() => abandonedCarts.reduce((sum, c) => sum + (Number(c.cartTotal) || 0), 0),
		[abandonedCarts]
	);
	const loggedInCount = useMemo(
		() => abandonedCarts.filter((c) => Boolean(c.user)).length,
		[abandonedCarts]
	);

	const openDraftModal = (cart: AdminAbandonedCart) => {
		setDraftCart(cart);
		setPaymentMode("ONLINE");
		setDiscountInput("0");
		setCustomerName(cart.user?.name || "");
		setCustomerPhone((cart.user?.phone || "").replace(/\D/g, "").slice(-10));
		setConvertResult(null);
		setCopiedLink(false);
	};

	const handleConvertSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!draftCart || converting) return;
		setConverting(true);
		try {
			const res = await onConvertToOrder(draftCart._id, {
				paymentMode,
				discountAmount: Math.max(0, Number(discountInput) || 0),
				customerName: customerName.trim() || "Customer",
				customerPhone: customerPhone.replace(/\D/g, "").slice(-10),
				customerEmail: draftCart.user?.email || undefined,
			});
			if (res) {
				setConvertResult(res);
			}
		} finally {
			setConverting(false);
		}
	};

	return (
		<section className="admin-panel-card">
			<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
				<div>
					<h2 style={{ margin: 0 }}>Abandoned Carts &amp; Draft Orders</h2>
					<p style={{ margin: "4px 0 0", fontSize: 13, color: "#5e6456" }}>
						Live carts with full customisation. Automatically removed on purchase, or convert any cart to a COD order or Razorpay payment link.
					</p>
				</div>
				<button type="button" className="admin-btn" onClick={onRefresh}>
					Refresh
				</button>
			</div>

			<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 16 }}>
				<div style={{ background: "#f7f5ee", border: "1px solid #e6e1d3", borderRadius: 10, padding: "12px 14px" }}>
					<div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "#686e5d" }}>Active Abandoned</div>
					<div style={{ fontSize: 22, fontWeight: 700, color: "#1d2616", marginTop: 4 }}>{abandonedCarts.length}</div>
				</div>
				<div style={{ background: "#eef4ea", border: "1px solid #cfe0c8", borderRadius: 10, padding: "12px 14px" }}>
					<div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "#3b572d" }}>Potential Value</div>
					<div style={{ fontSize: 22, fontWeight: 700, color: "#1f3d16", marginTop: 4 }}>₹{totalPotential.toLocaleString("en-IN")}</div>
				</div>
				<div style={{ background: "#fcf6e6", border: "1px solid #eadab2", borderRadius: 10, padding: "12px 14px" }}>
					<div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "#7a5b18" }}>Logged-in Shoppers</div>
					<div style={{ fontSize: 22, fontWeight: 700, color: "#4d380c", marginTop: 4 }}>{loggedInCount}</div>
				</div>
			</div>

			<div className="admin-controls">
				<input
					type="text"
					className="admin-search"
					placeholder="Search by customer name, phone, email, or product..."
					value={search}
					onChange={(e) => setSearch(e.target.value)}
				/>
				<select
					className="admin-filter"
					value={typeFilter}
					onChange={(e) => setTypeFilter(e.target.value as "all" | "user" | "guest")}
				>
					<option value="all">All Shoppers</option>
					<option value="user">Logged-in Only</option>
					<option value="guest">Guests Only</option>
				</select>
			</div>

			<div className="admin-table-wrap">
				<table className="admin-table">
					<thead>
						<tr>
							<th>Shopper</th>
							<th>Items &amp; Customisations</th>
							<th>Total</th>
							<th>Last Activity</th>
							<th>Actions</th>
						</tr>
					</thead>
					<tbody>
						{filtered.map((cart) => {
							const waPhone = cleanPhoneForWa(cart.user?.phone);
							const waText = encodeURIComponent(
								`Hi ${cart.user?.name || "there"}! You left ${(cart.items || []).map((i) => i.name).slice(0, 2).join(", ")} in your Make You Sparkle cart. Need any help completing your order?`
							);
							return (
								<tr key={cart._id}>
									<td>
										{cart.user ? (
											<div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
												<strong>{cart.user.name || "Customer"}</strong>
												{cart.user.phone && <span style={{ fontSize: 12, color: "#3d4a20" }}>{cart.user.phone}</span>}
												{cart.user.email && <span style={{ fontSize: 12, color: "#686e5d" }}>{cart.user.email}</span>}
											</div>
										) : (
											<div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
												<span style={{ display: "inline-block", width: "fit-content", fontSize: 11, fontWeight: 700, background: "#f2efe4", color: "#6a685b", padding: "2px 8px", borderRadius: 999 }}>
													Guest
												</span>
												{cart.sessionId && (
													<span style={{ fontSize: 11, fontFamily: "monospace", color: "#8a8a7e" }}>
														#{cart.sessionId.slice(-8)}
													</span>
												)}
											</div>
										)}
									</td>
									<td>
										<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
											{(cart.items || []).map((item, idx) => {
												const charmsText = (item.selectedCharms || [])
													.map((c) => (typeof c === "string" ? c : c?.name || c?.sourceId || ""))
													.filter(Boolean)
													.join(", ");
												return (
													<div key={`${item.productId || item.name}-${idx}`} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
														{item.image ? (
															/* eslint-disable-next-line @next/next/no-img-element */
															<img
																src={item.image}
																alt={item.name}
																style={{ width: 36, height: 36, borderRadius: 6, objectFit: "cover", border: "1px solid #e6e1d3", flexShrink: 0 }}
															/>
														) : null}
														<div style={{ fontSize: 12.5, lineHeight: 1.35 }}>
															<div style={{ fontWeight: 600 }}>{item.name} × {item.quantity}</div>
															<div style={{ fontSize: 11, color: "#686e5d" }}>
																₹{Number(item.price || 0).toLocaleString("en-IN")}
																{item.color && item.color !== "Default" ? ` · ${item.color}` : ""}
																{item.size ? ` · Size ${item.size}` : ""}
																{item.chain ? ` · Chain: ${item.chainLabel || item.chain}` : ""}
															</div>
															{item.customData?.chainLength && (
																<div style={{ fontSize: 11, color: "#1f3d16", fontWeight: 600, marginTop: 2 }}>
																	🔗 Chain Length: {String(item.customData.chainLength)}
																</div>
															)}
															{charmsText && (
																<div style={{ fontSize: 11, color: "#5d4037", marginTop: 2 }}>
																	✨ Charms: {charmsText}
																</div>
															)}
															{item.customNote && (
																<div style={{ fontSize: 11, color: "#5d4037", fontStyle: "italic", marginTop: 2 }}>
																	📝 {item.customNote}
																</div>
															)}
															{item.giftBox && (
																<div style={{ fontSize: 11, color: "#7a5b18", marginTop: 2 }}>
																	🎁 {item.giftBoxDetails?.heading || "Gift Box"}
																</div>
															)}
														</div>
													</div>
												);
											})}
											{cart.giftMessage && (
												<div style={{ fontSize: 11.5, background: "#fef9e7", border: "1px solid #eadab2", borderRadius: 6, padding: "4px 8px", color: "#5d4037" }}>
													💌 Message: &ldquo;{cart.giftMessage}&rdquo;
												</div>
											)}
										</div>
									</td>
									<td>
										<div style={{ fontWeight: 700, color: "#1f3d16" }}>
											₹{Number(cart.cartTotal || 0).toLocaleString("en-IN")}
										</div>
										<div style={{ fontSize: 11, color: "#686e5d" }}>
											{cart.itemCount || cart.items?.length || 0} item(s)
										</div>
									</td>
									<td style={{ fontSize: 12, color: "#5e6456", whiteSpace: "nowrap" }}>
										{formatTime(cart.lastActivityAt || cart.updatedAt)}
									</td>
									<td>
										<div className="admin-inline-actions" style={{ flexWrap: "wrap" }}>
											{cart.paymentLink ? (
												<>
													<span style={{ fontSize: 11, fontWeight: 700, background: "#eef4ea", color: "#1f3d16", padding: "3px 8px", borderRadius: 999 }}>
														Link Sent
													</span>
													<button
														type="button"
														className="admin-btn"
														onClick={() => void navigator.clipboard.writeText(cart.paymentLink || "")}
													>
														Copy Link
													</button>
													{waPhone && (
														<a
															className="admin-btn"
															href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
																`Hi ${cart.user?.name || "there"}! Here is your Make You Sparkle payment link for ₹${cart.cartTotal}: ${cart.paymentLink}`
															)}`}
															target="_blank"
															rel="noopener noreferrer"
														>
															Send Link
														</a>
													)}
												</>
											) : (
												<button
													type="button"
													className="admin-btn"
													onClick={() => openDraftModal(cart)}
												>
													Create Order / Link
												</button>
											)}
											{!cart.paymentLink && waPhone && (
												<a
													className="admin-btn"
													href={`https://wa.me/${waPhone}?text=${waText}`}
													target="_blank"
													rel="noopener noreferrer"
												>
													WhatsApp
												</a>
											)}
											<button
												type="button"
												className="admin-btn admin-btn-danger"
												onClick={() => onDelete(cart._id)}
											>
												Remove
											</button>
										</div>
									</td>
								</tr>
							);
						})}
						{filtered.length === 0 && (
							<tr>
								<td colSpan={5} style={{ textAlign: "center", padding: "24px 12px", color: "#686e5d" }}>
									No abandoned carts found.
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>

			{draftCart && (
				<div className="admin-modal-backdrop" onClick={() => setDraftCart(null)}>
					<div className="admin-modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
						<div className="admin-modal-head">
							<h3>{convertResult ? "Order Created" : "Create Draft Order / Payment Link"}</h3>
							<button type="button" className="admin-btn admin-btn-muted" onClick={() => setDraftCart(null)}>
								Close
							</button>
						</div>

						{convertResult ? (
							<div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
								<p style={{ margin: 0, fontSize: 13.5, color: "#1f3d16" }}>
									Order <strong>#{String(convertResult.orderId || "").slice(-6).toUpperCase()}</strong> created for{" "}
									<strong>₹{Number(convertResult.totalAmount || 0).toLocaleString("en-IN")}</strong>.
								</p>
								{convertResult.paymentLink && (
									<div style={{ background: "#f7f5ee", border: "1px solid #dcd6c2", borderRadius: 10, padding: 12 }}>
										<div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "#686e5d", marginBottom: 4 }}>
											Razorpay Payment Link
										</div>
										<div style={{ fontSize: 12.5, wordBreak: "break-all", fontFamily: "monospace", marginBottom: 10 }}>
											{convertResult.paymentLink}
										</div>
										<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
											<button
												type="button"
												className="admin-btn"
												onClick={() => {
													void navigator.clipboard.writeText(convertResult.paymentLink || "");
													setCopiedLink(true);
												}}
											>
												{copiedLink ? "Copied!" : "Copy Link"}
											</button>
											{cleanPhoneForWa(convertResult.customerPhone) && (
												<a
													className="admin-btn"
													href={`https://wa.me/${cleanPhoneForWa(convertResult.customerPhone)}?text=${encodeURIComponent(
														`Hi ${convertResult.customerName || "there"}! Here is your Make You Sparkle payment link for ₹${convertResult.totalAmount}: ${convertResult.paymentLink}`
													)}`}
													target="_blank"
													rel="noopener noreferrer"
												>
													Send on WhatsApp
												</a>
											)}
										</div>
									</div>
								)}
							</div>
						) : (
							<form className="admin-form-grid" onSubmit={handleConvertSubmit}>
								<div className="admin-form-group">
									<label>Customer Name</label>
									<input
										type="text"
										value={customerName}
										onChange={(e) => setCustomerName(e.target.value)}
										placeholder="Customer Name"
										required
									/>
								</div>
								<div className="admin-form-group">
									<label>Customer Phone (10 digits)</label>
									<input
										type="tel"
										value={customerPhone}
										onChange={(e) => setCustomerPhone(e.target.value)}
										placeholder="9876543210"
										maxLength={10}
									/>
								</div>
								<div className="admin-form-group">
									<label>Payment Mode</label>
									<select
										value={paymentMode}
										onChange={(e) => setPaymentMode(e.target.value as "ONLINE" | "COD")}
									>
										<option value="ONLINE">Generate Razorpay Payment Link</option>
										<option value="COD">Cash on Delivery (COD)</option>
									</select>
								</div>
								<div className="admin-form-group">
									<label>Custom Discount (₹) — Cart Subtotal: ₹{Number(draftCart.cartTotal || 0).toLocaleString("en-IN")}</label>
									<input
										type="number"
										min="0"
										max={draftCart.cartTotal || 0}
										value={discountInput}
										onChange={(e) => setDiscountInput(e.target.value)}
									/>
								</div>
								<button type="submit" className="admin-btn" disabled={converting}>
									{converting ? "Creating…" : paymentMode === "ONLINE" ? "Create Order & Payment Link" : "Create COD Order"}
								</button>
							</form>
						)}
					</div>
				</div>
			)}
		</section>
	);
}
