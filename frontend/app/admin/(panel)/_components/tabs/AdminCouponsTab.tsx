import { useState, useMemo } from "react";
import type { AdminCoupon, AdminOffer } from "../../_lib/admin.types";
import { apiRequest } from "@/lib/api";

type AdminCouponsTabProps = {
	coupons: AdminCoupon[];
	offers: AdminOffer[];
	onEditCoupon: (coupon: AdminCoupon) => void;
	onDeleteCoupon: (id: string) => void;
	onEditOffer: (offer: AdminOffer) => void;
	onDeleteOffer: (id: string) => void;
	onAddCoupon: () => void;
	onAddOffer: () => void;
};

export default function AdminCouponsTab({
	coupons,
	offers,
	onEditCoupon,
	onDeleteCoupon,
	onEditOffer,
	onDeleteOffer,
	onAddCoupon,
	onAddOffer,
}: AdminCouponsTabProps) {
	const [offerSearch, setOfferSearch] = useState("");
	const [offerTypeFilter, setOfferTypeFilter] = useState("all");

	const [couponSearch, setCouponSearch] = useState("");
	const [couponTypeFilter, setCouponTypeFilter] = useState("all");

	// Welcome coupons modal state
	const [showWelcomeModal, setShowWelcomeModal] = useState(false);
	const [welcomeCoupons, setWelcomeCoupons] = useState<Array<AdminCoupon & { issuedForEmail?: string }>>([]);
	const [welcomeLoading, setWelcomeLoading] = useState(false);
	const [welcomeSearch, setWelcomeSearch] = useState("");

	const openWelcomeCouponsModal = async () => {
		setShowWelcomeModal(true);
		setWelcomeLoading(true);
		try {
			const res = await apiRequest<{ success: boolean; coupons: Array<AdminCoupon & { issuedForEmail?: string }> }>("/admin/coupons?onlyWelcome=true&limit=200");
			if (res.success && Array.isArray(res.coupons)) {
				setWelcomeCoupons(res.coupons);
			}
		} catch (err) {
			console.error("Failed to fetch welcome coupons:", err);
		} finally {
			setWelcomeLoading(false);
		}
	};

	const filteredWelcomeCoupons = useMemo(() => {
		const q = welcomeSearch.trim().toLowerCase();
		if (!q) return welcomeCoupons;
		return welcomeCoupons.filter(
			(c) =>
				c.code.toLowerCase().includes(q) ||
				c.name.toLowerCase().includes(q) ||
				(c.issuedForEmail || "").toLowerCase().includes(q)
		);
	}, [welcomeCoupons, welcomeSearch]);

	const filteredOffers = useMemo(() => {
		return offers.filter(o => {
			const q = offerSearch.toLowerCase();
			const matchesSearch = !q || o.title.toLowerCase().includes(q);
			const matchesType = offerTypeFilter === "all" || o.offerType === offerTypeFilter;
			return matchesSearch && matchesType;
		});
	}, [offers, offerSearch, offerTypeFilter]);

	const filteredCoupons = useMemo(() => {
		return coupons.filter(c => {
			if ((c as any).isWelcomeOffer || (c as any).isAffiliateCoupon) return false;
			const q = couponSearch.toLowerCase();
			const matchesSearch = !q || c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
			const matchesType = couponTypeFilter === "all" || c.discountType === couponTypeFilter;
			return matchesSearch && matchesType;
		});
	}, [coupons, couponSearch, couponTypeFilter]);

	return (
		<section className="admin-content">
			<div className="admin-panel">
				<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
					<h2>Offers</h2>
					<button className="admin-btn" onClick={onAddOffer}>Add Offer</button>
				</div>
				<div className="admin-controls">
					<input 
						type="text" 
						className="admin-search" 
						placeholder="Search offers by title..." 
						value={offerSearch}
						onChange={(e) => setOfferSearch(e.target.value)}
					/>
					<select className="admin-filter" value={offerTypeFilter} onChange={(e) => setOfferTypeFilter(e.target.value)}>
						<option value="all">All Types</option>
						<option value="bogo">BOGO</option>
						<option value="percentage">Percentage</option>
						<option value="fixed">Fixed</option>
						<option value="buy_x_for_y">Buy X for Y</option>
						<option value="free_shipping">Free Shipping</option>
					</select>
				</div>
				<div className="admin-table-wrap">
					<table className="admin-table">
						<thead><tr><th>Title</th><th>Type</th><th>Value</th><th>Usage</th><th>Expiry</th><th>Active</th><th>Actions</th></tr></thead>
						<tbody>
							{filteredOffers.map((entry) => (
								<tr key={entry._id}>
									<td>{entry.title}</td>
									<td>{entry.offerType === "bogo" ? `Buy ${entry.buyQuantity} Get ${entry.getQuantity}` : entry.offerType === "buy_x_for_y" ? `Buy ${entry.buyQuantity} for ${entry.discountValue}` : entry.offerType === "free_shipping" ? "Free Shipping" : entry.offerType}</td>
									<td>{entry.offerType === "bogo" || entry.offerType === "free_shipping" || entry.offerType === "buy_x_for_y" ? "-" : entry.discountValue}</td>
									<td>{entry.usedCount ?? 0}/{entry.usageLimit === 0 ? "∞" : entry.usageLimit}</td>
									<td>{entry.expiryDate ? String(entry.expiryDate).slice(0, 10) : "-"}</td>
									<td>{entry.isActive ? "Yes" : "No"}</td>
									<td>
										<div className="admin-inline-actions">
											<button className="admin-btn" onClick={() => onEditOffer(entry)}>Edit</button>
											<button className="admin-btn admin-btn-danger" onClick={() => onDeleteOffer(entry._id)}>Delete</button>
										</div>
									</td>
								</tr>
							))}
							{filteredOffers.length === 0 && (
								<tr><td colSpan={7} style={{ textAlign: "center" }}>No offers found.</td></tr>
							)}
						</tbody>
					</table>
				</div>
			</div>

			<div className="admin-panel" style={{ marginTop: "2rem" }}>
				<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: "1rem" }}>
					<h2>Coupons List</h2>
					<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
						<button
							type="button"
							className="admin-btn"
							style={{ background: "#f4f6ee", color: "#3d4a22", border: "1px solid rgba(61,74,34,0.25)" }}
							onClick={openWelcomeCouponsModal}
						>
							Welcome Coupons
						</button>
						<button className="admin-btn" onClick={onAddCoupon}>Add Coupon</button>
					</div>
				</div>
				<div className="admin-controls">
					<input 
						type="text" 
						className="admin-search" 
						placeholder="Search coupons by code or name..." 
						value={couponSearch}
						onChange={(e) => setCouponSearch(e.target.value)}
					/>
					<select className="admin-filter" value={couponTypeFilter} onChange={(e) => setCouponTypeFilter(e.target.value)}>
						<option value="all">All Types</option>
						<option value="percentage">Percentage</option>
						<option value="fixed">Fixed</option>
						<option value="free_shipping">Free Shipping</option>
					</select>
				</div>
				<div className="admin-table-wrap">
					<table className="admin-table">
						<thead><tr><th>Code</th><th>Name</th><th>Type</th><th>Value</th><th>Min Order</th><th>Used/Limit</th><th>Expiry</th><th>Active</th><th>Actions</th></tr></thead>
						<tbody>
							{filteredCoupons.map((entry) => (
								<tr key={entry._id}>
									<td>{entry.code}</td>
									<td>{entry.name}</td>
									<td>{entry.discountType === "free_shipping" ? "Free Shipping" : entry.discountType}</td>
									<td>{entry.discountType === "free_shipping" ? "-" : entry.discountValue}</td>
									<td>{entry.minOrderValue ?? 0}</td>
									<td>{entry.usedCount ?? 0}/{entry.usageLimit === 0 ? "∞" : entry.usageLimit}</td>
									<td>{entry.expiryDate ? String(entry.expiryDate).slice(0, 10) : "-"}</td>
									<td>{entry.isActive ? "Yes" : "No"}</td>
									<td>
										<div className="admin-inline-actions">
											<button className="admin-btn" onClick={() => onEditCoupon(entry)}>Edit</button>
											<button className="admin-btn admin-btn-danger" onClick={() => onDeleteCoupon(entry._id)}>Delete</button>
										</div>
									</td>
								</tr>
							))}
							{filteredCoupons.length === 0 && (
								<tr><td colSpan={9} style={{ textAlign: "center" }}>No coupons found.</td></tr>
							)}
						</tbody>
					</table>
				</div>
			</div>

			{showWelcomeModal && (
				<div
					style={{
						position: "fixed",
						inset: 0,
						background: "rgba(0,0,0,0.5)",
						backdropFilter: "blur(3px)",
						zIndex: 1000,
						display: "flex",
						alignItems: "center",
						justifyContent: "center",
						padding: 16,
					}}
					onClick={(e) => {
						if (e.target === e.currentTarget) setShowWelcomeModal(false);
					}}
				>
					<div
						style={{
							background: "#fff",
							borderRadius: 16,
							width: "100%",
							maxWidth: 780,
							maxHeight: "85vh",
							display: "flex",
							flexDirection: "column",
							overflow: "hidden",
							boxShadow: "0 20px 50px rgba(0,0,0,0.25)",
						}}
					>
						<div style={{ padding: "16px 20px", borderBottom: "1px solid #eaeaea", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
							<div>
								<h3 style={{ margin: 0, fontSize: 18, color: "#283513" }}>Welcome Coupons ({filteredWelcomeCoupons.length})</h3>
								<p style={{ margin: "2px 0 0", fontSize: 12, color: "#666" }}>Auto-generated signup welcome coupons</p>
							</div>
							<button
								type="button"
								onClick={() => setShowWelcomeModal(false)}
								style={{ border: "1px solid #ddd", background: "#fff", borderRadius: 8, width: 32, height: 32, cursor: "pointer", fontSize: 16 }}
							>
								✕
							</button>
						</div>
						<div style={{ padding: "12px 20px", borderBottom: "1px solid #f0f0f0" }}>
							<input
								type="text"
								className="admin-search"
								style={{ width: "100%" }}
								placeholder="Search by code, name, or user email..."
								value={welcomeSearch}
								onChange={(e) => setWelcomeSearch(e.target.value)}
							/>
						</div>
						<div style={{ overflow: "auto", padding: "12px 20px", flex: 1 }}>
							{welcomeLoading ? (
								<p style={{ textAlign: "center", padding: 30, color: "#666" }}>Loading welcome coupons...</p>
							) : filteredWelcomeCoupons.length === 0 ? (
								<p style={{ textAlign: "center", padding: 30, color: "#666" }}>No welcome coupons found.</p>
							) : (
								<table className="admin-table">
									<thead>
										<tr>
											<th>Code</th>
											<th>User Email</th>
											<th>Value</th>
											<th>Used/Limit</th>
											<th>Expiry</th>
											<th>Active</th>
										</tr>
									</thead>
									<tbody>
										{filteredWelcomeCoupons.map((wc) => (
											<tr key={wc._id}>
												<td>{wc.code}</td>
												<td>{wc.issuedForEmail || "-"}</td>
												<td>{wc.discountValue}%</td>
												<td>{wc.usedCount ?? 0}/{wc.usageLimit === 0 ? "∞" : wc.usageLimit}</td>
												<td>{wc.expiryDate ? String(wc.expiryDate).slice(0, 10) : "-"}</td>
												<td>{wc.isActive ? "Yes" : "No"}</td>
											</tr>
										))}
									</tbody>
								</table>
							)}
						</div>
					</div>
				</div>
			)}
		</section>
	);
}