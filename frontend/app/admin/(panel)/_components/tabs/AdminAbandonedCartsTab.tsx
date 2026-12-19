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
	selectedCharms?: Array<string | { name?: string; sourceId?: string; emoji?: string; customText?: string }>;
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
	if (!value) return "—";
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return "—";
	return d.toLocaleString("en-IN", {
		day: "2-digit",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	});
}

function formatRelativeTime(value?: string) {
	if (!value) return "";
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return "";
	const diffMs = Date.now() - d.getTime();
	if (diffMs < 0) return "";
	const mins = Math.floor(diffMs / 60000);
	if (mins < 1) return "Just now";
	if (mins < 60) return `${mins}m ago`;
	const hrs = Math.floor(mins / 60);
	if (hrs < 24) return `${hrs}h ago`;
	const days = Math.floor(hrs / 24);
	return `${days}d ago`;
}

function cleanPhoneForWa(phone?: string): string {
	const digits = String(phone || "").replace(/\D/g, "");
	if (digits.length === 10) return `91${digits}`;
	if (digits.length === 12 && digits.startsWith("91")) return digits;
	return "";
}

function getExtraCustomLines(customData?: { chainLength?: string; [key: string]: unknown }): Array<[string, string]> {
	if (!customData || typeof customData !== "object") return [];
	const lines: Array<[string, string]> = [];
	const selections = customData.selections;
	if (selections && typeof selections === "object") {
		for (const [k, v] of Object.entries(selections as Record<string, unknown>)) {
			if (v !== undefined && v !== null && String(v).trim()) {
				lines.push([k, String(v).trim()]);
			}
		}
	}
	if (customData.presetMessage && String(customData.presetMessage).trim()) {
		lines.push(["Card", String(customData.presetMessage).trim()]);
	}
	if (customData.personalMessage && String(customData.personalMessage).trim()) {
		lines.push(["Card Message", String(customData.personalMessage).trim()]);
	}
	return lines;
}

export default function AdminAbandonedCartsTab({
	abandonedCarts,
	onRefresh,
	onDelete,
	onConvertToOrder,
}: Props) {
	const [search, setSearch] = useState("");
	const [typeFilter, setTypeFilter] = useState<"all" | "user" | "guest">("all");
	const [statusFilter, setStatusFilter] = useState<"all" | "active" | "link_sent">("all");
	const [copiedCartId, setCopiedCartId] = useState<string | null>(null);

	const [draftCart, setDraftCart] = useState<AdminAbandonedCart | null>(null);
	const [paymentMode, setPaymentMode] = useState<"ONLINE" | "COD">("ONLINE");
	const [discountInput, setDiscountInput] = useState("0");
	const [customerName, setCustomerName] = useState("");
	const [customerPhone, setCustomerPhone] = useState("");
	const [converting, setConverting] = useState(false);
	const [convertResult, setConvertResult] = useState<ConvertCartResult | null>(null);
	const [copiedModalLink, setCopiedModalLink] = useState(false);

	const filtered = useMemo(() => {
		const q = search.trim().toLowerCase();
		return abandonedCarts.filter((cart) => {
			if (typeFilter === "user" && !cart.user) return false;
			if (typeFilter === "guest" && cart.user) return false;
			const hasLink = Boolean(cart.paymentLink);
			if (statusFilter === "active" && hasLink) return false;
			if (statusFilter === "link_sent" && !hasLink) return false;
			if (!q) return true;
			const userText = `${cart.user?.name || ""} ${cart.user?.email || ""} ${cart.user?.phone || ""} ${cart.sessionId || ""}`.toLowerCase();
			const itemsText = (cart.items || [])
				.map((i) => `${i.name || ""} ${i.customNote || ""}`)
				.join(" ")
				.toLowerCase();
			return userText.includes(q) || itemsText.includes(q) || (cart.giftMessage || "").toLowerCase().includes(q);
		});
	}, [abandonedCarts, search, typeFilter, statusFilter]);

	const totalPotential = useMemo(
		() => abandonedCarts.reduce((sum, c) => sum + (Number(c.cartTotal) || 0), 0),
		[abandonedCarts]
	);
	const loggedInCount = useMemo(
		() => abandonedCarts.filter((c) => Boolean(c.user)).length,
		[abandonedCarts]
	);
	const linkSentCount = useMemo(
		() => abandonedCarts.filter((c) => Boolean(c.paymentLink)).length,
		[abandonedCarts]
	);

	const handleCopyCartLink = (cartId: string, link: string) => {
		if (!link) return;
		void navigator.clipboard.writeText(link);
		setCopiedCartId(cartId);
		setTimeout(() => {
			setCopiedCartId((prev) => (prev === cartId ? null : prev));
		}, 2200);
	};

	const openDraftModal = (cart: AdminAbandonedCart) => {
		setDraftCart(cart);
		setPaymentMode("ONLINE");
		setDiscountInput("0");
		setCustomerName(cart.user?.name || "");
		setCustomerPhone((cart.user?.phone || "").replace(/\D/g, "").slice(-10));
		setConvertResult(null);
		setCopiedModalLink(false);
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

	const modalSubtotal = Number(draftCart?.cartTotal || 0);
	const modalDiscount = Math.min(modalSubtotal, Math.max(0, Number(discountInput) || 0));
	const modalFinalTotal = Math.max(1, Math.round(modalSubtotal - modalDiscount));

	return (
		<section className="admin-content">
			<style>{`
				.ac-header-row {
					display: flex;
					justify-content: space-between;
					align-items: flex-start;
					gap: 12px;
					flex-wrap: wrap;
					margin-bottom: 16px;
				}
				.ac-subtitle {
					margin: 4px 0 0;
					font-size: 13px;
					color: #5e6456;
					line-height: 1.45;
				}
				.ac-stats-grid {
					display: grid;
					grid-template-columns: repeat(auto-fit, minmax(165px, 1fr));
					gap: 10px;
					margin-bottom: 16px;
				}
				.ac-stat {
					border-radius: 12px;
					padding: 12px 14px;
					border: 1px solid #e6e1d3;
					background: #f8f7f1;
				}
				.ac-stat.green { background: #eef5ea; border-color: #cfe0c8; }
				.ac-stat.amber { background: #fcf6e6; border-color: #eadab2; }
				.ac-stat.blue  { background: #eef4fb; border-color: #cbdcf0; }
				.ac-stat-label {
					font-size: 11px;
					font-weight: 700;
					text-transform: uppercase;
					letter-spacing: 0.08em;
					color: #686e5d;
				}
				.ac-stat.green .ac-stat-label { color: #3b572d; }
				.ac-stat.amber .ac-stat-label { color: #7a5b18; }
				.ac-stat.blue  .ac-stat-label { color: #2b4e77; }
				.ac-stat-val {
					font-size: 22px;
					font-weight: 700;
					color: #1d2616;
					margin-top: 4px;
				}
				.ac-stat.green .ac-stat-val { color: #1f3d16; }
				.ac-stat.amber .ac-stat-val { color: #4d380c; }
				.ac-stat.blue  .ac-stat-val { color: #163253; }

				.ac-list {
					display: flex;
					flex-direction: column;
					gap: 14px;
					min-width: 0;
				}
				.ac-card {
					background: #ffffff;
					border: 1px solid rgba(74, 92, 34, 0.14);
					border-radius: 14px;
					box-shadow: 0 2px 10px rgba(26, 31, 15, 0.04);
					overflow: hidden;
					transition: box-shadow 0.2s ease, border-color 0.2s ease;
					min-width: 0;
				}
				.ac-card:hover {
					border-color: rgba(74, 92, 34, 0.28);
					box-shadow: 0 6px 20px rgba(26, 31, 15, 0.08);
				}
				.ac-card-head {
					display: flex;
					justify-content: space-between;
					align-items: flex-start;
					gap: 14px;
					flex-wrap: wrap;
					padding: 14px 18px;
					background: #fafaf6;
					border-bottom: 1px solid rgba(74, 92, 34, 0.1);
				}
				.ac-shopper {
					display: flex;
					align-items: flex-start;
					gap: 12px;
					min-width: 0;
					flex: 1 1 240px;
				}
				.ac-avatar {
					width: 38px;
					height: 38px;
					border-radius: 50%;
					background: linear-gradient(135deg, #4a5c22, #2d3318);
					color: #f5e6b8;
					display: flex;
					align-items: center;
					justify-content: center;
					font-weight: 700;
					font-size: 14px;
					flex-shrink: 0;
				}
				.ac-avatar.guest {
					background: #ece9dc;
					color: #6a685b;
				}
				.ac-shopper-info {
					display: flex;
					flex-direction: column;
					gap: 3px;
					min-width: 0;
				}
				.ac-shopper-name-row {
					display: flex;
					align-items: center;
					gap: 8px;
					flex-wrap: wrap;
				}
				.ac-shopper-name {
					font-weight: 700;
					font-size: 14.5px;
					color: #1d2616;
					overflow-wrap: anywhere;
				}
				.ac-badge {
					display: inline-flex;
					align-items: center;
					font-size: 11px;
					font-weight: 700;
					padding: 2px 8px;
					border-radius: 999px;
					white-space: nowrap;
				}
				.ac-badge-guest { background: #f0ede2; color: #615f52; }
				.ac-badge-active { background: #fff4dc; color: #8a5b08; border: 1px solid #edd69e; }
				.ac-badge-link { background: #e8f5e9; color: #1f5c24; border: 1px solid #c3e4c6; }
				.ac-meta-row {
					display: flex;
					flex-wrap: wrap;
					gap: 6px 12px;
					font-size: 12.5px;
					color: #5e6456;
					overflow-wrap: anywhere;
				}
				.ac-summary-right {
					display: flex;
					flex-direction: column;
					align-items: flex-end;
					gap: 2px;
					flex-shrink: 0;
				}
				.ac-total {
					font-size: 18px;
					font-weight: 700;
					color: #1f3d16;
					line-height: 1.2;
				}
				.ac-sub-count {
					font-size: 12px;
					color: #5e6456;
				}
				.ac-time {
					font-size: 11.5px;
					color: #777c6e;
					margin-top: 2px;
				}

				.ac-card-body {
					padding: 14px 18px;
					display: flex;
					flex-direction: column;
					gap: 10px;
				}
				.ac-item {
					display: flex;
					align-items: flex-start;
					gap: 12px;
					padding: 10px 12px;
					border-radius: 10px;
					background: #fcfcf9;
					border: 1px solid #ece9dd;
					min-width: 0;
				}
				.ac-item-img {
					width: 48px;
					height: 48px;
					border-radius: 8px;
					object-fit: cover;
					border: 1px solid #e4dfd1;
					flex-shrink: 0;
					background: #f3f1e9;
				}
				.ac-item-placeholder {
					width: 48px;
					height: 48px;
					border-radius: 8px;
					border: 1px solid #e4dfd1;
					background: #f3f1e9;
					display: flex;
					align-items: center;
					justify-content: center;
					font-size: 18px;
					flex-shrink: 0;
				}
				.ac-item-details {
					flex: 1;
					min-width: 0;
					display: flex;
					flex-direction: column;
					gap: 4px;
				}
				.ac-item-top {
					display: flex;
					justify-content: space-between;
					align-items: baseline;
					gap: 10px;
					flex-wrap: wrap;
				}
				.ac-item-name {
					font-weight: 600;
					font-size: 13.5px;
					color: #1d2616;
					overflow-wrap: anywhere;
				}
				.ac-item-price {
					font-size: 13px;
					font-weight: 600;
					color: #2d3318;
					white-space: nowrap;
				}
				.ac-chips {
					display: flex;
					flex-wrap: wrap;
					gap: 6px;
					margin-top: 2px;
				}
				.ac-chip {
					font-size: 11px;
					background: #f0f2e6;
					color: #3d4a20;
					padding: 2px 8px;
					border-radius: 6px;
					font-weight: 500;
					overflow-wrap: anywhere;
				}
				.ac-chip.charm { background: #f8f1eb; color: #5d4037; }
				.ac-chip.gift  { background: #fef7e0; color: #7a5b18; }
				.ac-note {
					font-size: 12px;
					color: #5d4037;
					background: #faf6f0;
					border-left: 3px solid #c9a84c;
					padding: 4px 8px;
					border-radius: 0 6px 6px 0;
					font-style: italic;
					overflow-wrap: anywhere;
				}
				.ac-gift-banner {
					font-size: 12.5px;
					background: #fef9e7;
					border: 1px solid #eadab2;
					border-radius: 8px;
					padding: 8px 12px;
					color: #5d4037;
					overflow-wrap: anywhere;
				}
				.ac-link-banner {
					display: flex;
					align-items: center;
					justify-content: space-between;
					gap: 10px;
					flex-wrap: wrap;
					background: #f1f7ee;
					border: 1px solid #cce0c4;
					border-radius: 8px;
					padding: 8px 12px;
					font-size: 12px;
					color: #1f3d16;
				}
				.ac-link-url {
					font-family: monospace;
					overflow-wrap: anywhere;
					flex: 1;
					min-width: 180px;
				}
				.ac-card-actions {
					display: flex;
					justify-content: space-between;
					align-items: center;
					gap: 10px;
					flex-wrap: wrap;
					padding: 12px 18px;
					background: #fafaf6;
					border-top: 1px solid rgba(74, 92, 34, 0.08);
				}
				.ac-action-group {
					display: flex;
					flex-wrap: wrap;
					gap: 8px;
					align-items: center;
				}
				.ac-btn-outline {
					border: 1px solid rgba(74, 92, 34, 0.35);
					border-radius: 0.5rem;
					padding: 0.42rem 0.78rem;
					background: #ffffff;
					color: #2d3318;
					cursor: pointer;
					font-size: 0.82rem;
					font-weight: 500;
					text-decoration: none;
					display: inline-flex;
					align-items: center;
					gap: 4px;
				}
				.ac-btn-outline:hover {
					background: #f2f4e8;
				}
				.ac-empty {
					text-align: center;
					padding: 48px 16px;
					color: #686e5d;
					background: #fafaf6;
					border: 1px dashed #d9d5c5;
					border-radius: 12px;
				}
				.ac-modal-summary {
					background: #f5f4ec;
					border: 1px solid #e2decb;
					border-radius: 10px;
					padding: 10px 12px;
					margin-bottom: 12px;
					font-size: 12.5px;
					color: #2d3318;
				}
				.ac-modal-total-box {
					display: flex;
					justify-content: space-between;
					align-items: center;
					background: #eef4ea;
					border: 1px solid #cfe0c8;
					border-radius: 8px;
					padding: 10px 12px;
					font-size: 13.5px;
					color: #1f3d16;
				}

				@media (max-width: 640px) {
					.ac-card-head {
						padding: 12px 14px;
					}
					.ac-summary-right {
						align-items: flex-start;
						width: 100%;
						padding-top: 8px;
						border-top: 1px dashed #e5e2d5;
					}
					.ac-card-body {
						padding: 12px 14px;
					}
					.ac-card-actions {
						padding: 10px 14px;
					}
				}
			`}</style>

			<div className="admin-panel">
				<div className="ac-header-row">
					<div>
						<h2 style={{ margin: 0 }}>
							Abandoned Carts &amp; Draft Orders{" "}
							<span style={{ fontSize: 15, fontWeight: 400, color: "#686e5d" }}>
								({filtered.length}{filtered.length !== abandonedCarts.length ? ` of ${abandonedCarts.length}` : ""})
							</span>
						</h2>
						<p className="ac-subtitle">
							Live carts with full customisation. Automatically removed on purchase, or convert any cart to a COD order or Razorpay payment link.
						</p>
					</div>
					<button type="button" className="admin-btn" onClick={onRefresh}>
						Refresh
					</button>
				</div>

				<div className="ac-stats-grid">
					<div className="ac-stat">
						<div className="ac-stat-label">Active Abandoned</div>
						<div className="ac-stat-val">{abandonedCarts.length}</div>
					</div>
					<div className="ac-stat green">
						<div className="ac-stat-label">Potential Value</div>
						<div className="ac-stat-val">₹{totalPotential.toLocaleString("en-IN")}</div>
					</div>
					<div className="ac-stat amber">
						<div className="ac-stat-label">Logged-in Shoppers</div>
						<div className="ac-stat-val">{loggedInCount}</div>
					</div>
					<div className="ac-stat blue">
						<div className="ac-stat-label">Payment Links Sent</div>
						<div className="ac-stat-val">{linkSentCount}</div>
					</div>
				</div>

				<div className="admin-controls">
					<input
						type="text"
						className="admin-search"
						placeholder="Search by customer name, phone, email, product, or note..."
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
					<select
						className="admin-filter"
						value={statusFilter}
						onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "link_sent")}
					>
						<option value="all">All Statuses</option>
						<option value="active">Active Only</option>
						<option value="link_sent">Link Sent Only</option>
					</select>
				</div>

				<div className="ac-list">
					{filtered.map((cart) => {
						const waPhone = cleanPhoneForWa(cart.user?.phone);
						const waText = encodeURIComponent(
							`Hi ${cart.user?.name || "there"}! You left ${(cart.items || []).map((i) => i.name).slice(0, 2).join(", ")} in your Make You Sparkle cart. Need any help completing your order?`
						);
						const displayName = cart.user ? (cart.user.name || "Customer") : "Guest Shopper";
						const initials = cart.user
							? (cart.user.name || "C").trim().slice(0, 2).toUpperCase()
							: "G";
						const activityTs = cart.lastActivityAt || cart.updatedAt;
						const relTime = formatRelativeTime(activityTs);

						return (
							<article key={cart._id} className="ac-card">
								<div className="ac-card-head">
									<div className="ac-shopper">
										<div className={`ac-avatar ${cart.user ? "" : "guest"}`}>{initials}</div>
										<div className="ac-shopper-info">
											<div className="ac-shopper-name-row">
												<span className="ac-shopper-name">{displayName}</span>
												{!cart.user && (
													<span className="ac-badge ac-badge-guest">
														Guest{cart.sessionId ? ` #${cart.sessionId.slice(-6)}` : ""}
													</span>
												)}
												{cart.paymentLink ? (
													<span className="ac-badge ac-badge-link">Payment Link Sent</span>
												) : (
													<span className="ac-badge ac-badge-active">Active Cart</span>
												)}
											</div>
											<div className="ac-meta-row">
												{cart.user?.phone && <span>📞 {cart.user.phone}</span>}
												{cart.user?.email && <span>✉️ {cart.user.email}</span>}
												{!cart.user?.phone && !cart.user?.email && (
													<span>{cart.user ? "No contact details on file" : "Anonymous browser session"}</span>
												)}
											</div>
										</div>
									</div>

									<div className="ac-summary-right">
										<div className="ac-total">₹{Number(cart.cartTotal || 0).toLocaleString("en-IN")}</div>
										<div className="ac-sub-count">
											{cart.itemCount || cart.items?.length || 0} item(s)
										</div>
										<div className="ac-time">
											{formatTime(activityTs)}{relTime ? ` (${relTime})` : ""}
										</div>
									</div>
								</div>

								<div className="ac-card-body">
									{(cart.items || []).map((item, idx) => {
										const charmsText = (item.selectedCharms || [])
											.map((c) => {
												if (typeof c === "string") return c;
												const base = c?.name || c?.sourceId || "";
												return c?.customText ? `${base} ("${c.customText}")` : base;
											})
											.filter(Boolean)
											.join(", ");
										const extraLines = getExtraCustomLines(item.customData);
										const lineTotal = (Number(item.price) || 0) * (Number(item.quantity) || 1);

										return (
											<div key={`${item.productId || item.name}-${idx}`} className="ac-item">
												{item.image ? (
													/* eslint-disable-next-line @next/next/no-img-element */
													<img src={item.image} alt={item.name} className="ac-item-img" />
												) : (
													<div className="ac-item-placeholder">✨</div>
												)}
												<div className="ac-item-details">
													<div className="ac-item-top">
														<span className="ac-item-name">
															{item.name} × {item.quantity}
														</span>
														<span className="ac-item-price">
															₹{lineTotal.toLocaleString("en-IN")}
															{item.quantity > 1 && (
																<span style={{ fontWeight: 400, color: "#686e5d", fontSize: 11.5 }}>
																	{" "}(₹{Number(item.price || 0).toLocaleString("en-IN")} each)
																</span>
															)}
														</span>
													</div>

													<div className="ac-chips">
														{item.color && item.color !== "Default" && (
															<span className="ac-chip">Color: {item.color}</span>
														)}
														{item.size && <span className="ac-chip">Size: {item.size}</span>}
														{item.chain && (
															<span className="ac-chip">Chain: {item.chainLabel || item.chain}</span>
														)}
														{item.customData?.chainLength && (
															<span className="ac-chip">
																🔗 Chain Length: {String(item.customData.chainLength)}
															</span>
														)}
														{extraLines.map(([k, v]) => (
															<span key={k} className="ac-chip">
																{k}: {v}
															</span>
														))}
														{charmsText && (
															<span className="ac-chip charm">✨ Charms: {charmsText}</span>
														)}
														{item.giftBox && (
															<span className="ac-chip gift">
																🎁 {item.giftBoxDetails?.heading || "Gift Box"}
															</span>
														)}
													</div>

													{item.customNote && (
														<div className="ac-note">📝 {item.customNote}</div>
													)}
													{item.giftMessage && (
														<div className="ac-note">💌 Item Gift Note: &ldquo;{item.giftMessage}&rdquo;</div>
													)}
												</div>
											</div>
										);
									})}

									{(cart.isGift || cart.giftMessage) && (
										<div className="ac-gift-banner">
											🎁 <strong>Gift Order</strong>
											{cart.giftMessage ? <> — &ldquo;{cart.giftMessage}&rdquo;</> : ""}
										</div>
									)}

									{cart.paymentLink && (
										<div className="ac-link-banner">
											<span className="ac-link-url">🔗 {cart.paymentLink}</span>
											<a
												href={cart.paymentLink}
												target="_blank"
												rel="noopener noreferrer"
												style={{ color: "#1f3d16", fontWeight: 600, textDecoration: "underline", whiteSpace: "nowrap" }}
											>
												Open Link ↗
											</a>
										</div>
									)}
								</div>

								<div className="ac-card-actions">
									<div className="ac-action-group">
										{cart.paymentLink ? (
											<>
												<button
													type="button"
													className="admin-btn"
													onClick={() => handleCopyCartLink(cart._id, cart.paymentLink || "")}
												>
													{copiedCartId === cart._id ? "✓ Copied!" : "Copy Payment Link"}
												</button>
												{waPhone && (
													<a
														className="ac-btn-outline"
														href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
															`Hi ${cart.user?.name || "there"}! Here is your Make You Sparkle payment link for ₹${cart.cartTotal}: ${cart.paymentLink}`
														)}`}
														target="_blank"
														rel="noopener noreferrer"
													>
														Send on WhatsApp
													</a>
												)}
											</>
										) : (
											<>
												<button
													type="button"
													className="admin-btn"
													onClick={() => openDraftModal(cart)}
												>
													Create Order / Payment Link
												</button>
												{waPhone && (
													<a
														className="ac-btn-outline"
														href={`https://wa.me/${waPhone}?text=${waText}`}
														target="_blank"
														rel="noopener noreferrer"
													>
														Message on WhatsApp
													</a>
												)}
											</>
										)}
									</div>

									<button
										type="button"
										className="admin-btn admin-btn-danger"
										onClick={() => {
											if (window.confirm("Remove this abandoned cart?")) {
												onDelete(cart._id);
											}
										}}
									>
										Remove
									</button>
								</div>
							</article>
						);
					})}

					{filtered.length === 0 && (
						<div className="ac-empty">
							<div style={{ fontSize: 32, marginBottom: 8 }}>🛒</div>
							<div style={{ fontWeight: 600, fontSize: 15, color: "#3d4a20" }}>
								No abandoned carts found
							</div>
							<div style={{ fontSize: 13, marginTop: 4 }}>
								{search || typeFilter !== "all" || statusFilter !== "all"
									? "Try clearing your search or filters."
									: "Active shopper carts will appear here automatically."}
							</div>
						</div>
					)}
				</div>
			</div>

			{draftCart && (
				<div className="admin-modal-backdrop" onClick={() => setDraftCart(null)}>
					<div className="admin-modal" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
						<div className="admin-modal-header">
							<h3>{convertResult ? "Order Created" : "Create Draft Order / Payment Link"}</h3>
							<button
								type="button"
								className="admin-btn admin-btn-muted"
								onClick={() => setDraftCart(null)}
							>
								Close
							</button>
						</div>

						{convertResult ? (
							<div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
								<p style={{ margin: 0, fontSize: 14, color: "#1f3d16" }}>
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
													setCopiedModalLink(true);
												}}
											>
												{copiedModalLink ? "✓ Copied!" : "Copy Link"}
											</button>
											{cleanPhoneForWa(convertResult.customerPhone) && (
												<a
													className="ac-btn-outline"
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
							<>
								<div className="ac-modal-summary">
									<strong>{draftCart.itemCount || draftCart.items?.length || 0} item(s)</strong>:{" "}
									{(draftCart.items || []).map((i) => `${i.name} × ${i.quantity}`).join(", ")}
								</div>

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
										<label>Custom Discount (₹)</label>
										<input
											type="number"
											min="0"
											max={draftCart.cartTotal || 0}
											value={discountInput}
											onChange={(e) => setDiscountInput(e.target.value)}
										/>
									</div>
									<div className="ac-modal-total-box">
										<span>Final Payable Total</span>
										<strong>₹{modalFinalTotal.toLocaleString("en-IN")}</strong>
									</div>
									<button type="submit" className="admin-btn" disabled={converting} style={{ padding: "0.65rem 1rem", fontWeight: 600 }}>
										{converting ? "Creating…" : paymentMode === "ONLINE" ? "Create Order & Payment Link" : "Create COD Order"}
									</button>
								</form>
							</>
						)}
					</div>
				</div>
			)}
		</section>
	);
}
