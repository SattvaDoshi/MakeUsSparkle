import type { DashboardStatsResponse, SalesAnalyticsItem, ProductAnalyticsItem, OrderAnalyticsItem } from "../../_lib/admin.types";
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";

type AdminHomeTabProps = {
	stats: DashboardStatsResponse["stats"] | null;
	totalManagedItems: number;
	salesAnalytics: SalesAnalyticsItem[];
	productAnalytics: ProductAnalyticsItem[];
	orderAnalytics: OrderAnalyticsItem[];
};

const COLORS = ["#4a5c22", "#8da848", "#283513", "#c9a84c", "#6b8235", "#a3b86c"];

const formatInr = (val: number) => `₹${Math.round(Number(val || 0)).toLocaleString("en-IN")}`;

export default function AdminHomeTab({ stats, totalManagedItems, salesAnalytics, productAnalytics, orderAnalytics }: AdminHomeTabProps) {
	const topProducts = (productAnalytics || [])
		.filter((p) => p && (p.ordersCount > 0 || (p.revenue ?? 0) > 0))
		.slice(0, 6)
		.map((p) => ({
			...p,
			name: p.name || "Product",
		}));

	const last7 = stats?.last7DaysRevenue ?? 0;
	const prev7 = stats?.prev7DaysRevenue ?? 0;
	const trendPct = prev7 > 0 ? Math.round(((last7 - prev7) / prev7) * 100) : null;
	const pb = stats?.paymentBreakdown || {};
	const onlineCount = pb.ONLINE?.count || 0;
	const partialCount = pb.PARTIAL_COD?.count || 0;
	const codCount = pb.COD?.count || 0;
	const totalValidForMix = onlineCount + partialCount + codCount;
	const onlineShare = totalValidForMix > 0 ? Math.round(((onlineCount + partialCount) / totalValidForMix) * 100) : 0;

	return (
		<section className="admin-content">
			{!!stats && (
				<>
					<section className="admin-stats-grid">
						<article className="admin-stat-card">
							<h3>Revenue</h3>
							<p>{formatInr(stats.revenue)}</p>
							<small style={{ color: "#5f6b4e", fontSize: 12 }}>
								Today: {formatInr(stats.todayRevenue ?? 0)} ({stats.todayOrders ?? 0} orders)
							</small>
						</article>
						<article className="admin-stat-card">
							<h3>Valid Orders</h3>
							<p>{stats.orders}</p>
							<small style={{ color: "#5f6b4e", fontSize: 12 }}>
								{stats.cancelledOrders ?? 0} cancelled · {stats.failedOrders ?? 0} failed
							</small>
						</article>
						<article className="admin-stat-card">
							<h3>Avg Order Value</h3>
							<p>{formatInr(stats.aov ?? (stats.orders > 0 ? stats.revenue / stats.orders : 0))}</p>
							<small style={{ color: "#5f6b4e", fontSize: 12 }}>
								Last 7d: {formatInr(last7)} ({stats.last7DaysOrders ?? 0} orders)
							</small>
						</article>
						<article className="admin-stat-card">
							<h3>Users</h3>
							<p>{stats.users}</p>
							<small style={{ color: "#5f6b4e", fontSize: 12 }}>
								{stats.repeatCustomers ?? 0} repeat customers
							</small>
						</article>
						<article className="admin-stat-card">
							<h3>Products</h3>
							<p>{stats.products}</p>
							<small style={{ color: (stats.outOfStockCount ?? 0) > 0 ? "#a94442" : "#5f6b4e", fontSize: 12 }}>
								{stats.lowStockCount ?? 0} low stock · {stats.outOfStockCount ?? 0} out of stock
							</small>
						</article>
					</section>

					{/* Actionable Business Insights */}
					<section
						style={{
							display: "grid",
							gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
							gap: 14,
							marginBottom: 22,
						}}
					>
						<div style={{ background: "#fff", border: "1px solid rgba(74,92,34,0.12)", borderRadius: 12, padding: "14px 16px" }}>
							<div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".08em", color: "#6d785b", fontWeight: 700 }}>
								7-Day Revenue Trend
							</div>
							<div style={{ fontSize: 20, fontWeight: 700, color: "#283513", marginTop: 4 }}>
								{formatInr(last7)}
							</div>
							<div style={{ fontSize: 12, color: trendPct !== null && trendPct < 0 ? "#a94442" : "#3b6e22", marginTop: 4 }}>
								{trendPct === null
									? `Prev 7 days: ${formatInr(prev7)}`
									: `${trendPct >= 0 ? "↑" : "↓"} ${Math.abs(trendPct)}% vs prev 7 days (${formatInr(prev7)})`}
							</div>
						</div>

						<div style={{ background: "#fff", border: "1px solid rgba(74,92,34,0.12)", borderRadius: 12, padding: "14px 16px" }}>
							<div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".08em", color: "#6d785b", fontWeight: 700 }}>
								Payment Mix (Valid Orders)
							</div>
							<div style={{ fontSize: 20, fontWeight: 700, color: "#283513", marginTop: 4 }}>
								{onlineShare}% Prepaid / Partial
							</div>
							<div style={{ fontSize: 12, color: "#5f6b4e", marginTop: 4 }}>
								Online: {onlineCount} · Partial COD: {partialCount} · COD: {codCount}
							</div>
						</div>

						<div style={{ background: "#fff", border: "1px solid rgba(74,92,34,0.12)", borderRadius: 12, padding: "14px 16px" }}>
							<div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".08em", color: "#6d785b", fontWeight: 700 }}>
								Top Product Highlight
							</div>
							<div style={{ fontSize: 16, fontWeight: 700, color: "#283513", marginTop: 6, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
								{topProducts[0] ? topProducts[0].name : "No sales yet"}
							</div>
							<div style={{ fontSize: 12, color: "#5f6b4e", marginTop: 4 }}>
								{topProducts[0]
									? `${topProducts[0].ordersCount} units sold · ${formatInr(topProducts[0].revenue ?? 0)}`
									: "Valid orders will appear here"}
							</div>
						</div>

						<div style={{ background: "#fff", border: "1px solid rgba(74,92,34,0.12)", borderRadius: 12, padding: "14px 16px" }}>
							<div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".08em", color: "#6d785b", fontWeight: 700 }}>
								Catalog Health
							</div>
							<div style={{ fontSize: 20, fontWeight: 700, color: "#283513", marginTop: 4 }}>
								{totalManagedItems} Records
							</div>
							<div style={{ fontSize: 12, color: (stats.lowStockCount ?? 0) + (stats.outOfStockCount ?? 0) > 0 ? "#9a6700" : "#5f6b4e", marginTop: 4 }}>
								{stats.outOfStockCount ?? 0} sold out · {stats.lowStockCount ?? 0} low stock (&le; 5)
							</div>
						</div>
					</section>
				</>
			)}

			<section className="admin-charts-grid">
				<article className="admin-chart-card">
					<h3>Revenue Over Time</h3>
					<div className="admin-chart-container">
						{salesAnalytics.length === 0 ? (
							<p style={{ color: "#788268", fontSize: 13, textAlign: "center", paddingTop: 110 }}>No valid sales data yet.</p>
						) : (
							<ResponsiveContainer width="100%" height={300}>
								<LineChart data={salesAnalytics} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
									<CartesianGrid strokeDasharray="3 3" opacity={0.3} />
									<XAxis dataKey="_id" tick={{ fontSize: 12 }} />
									<YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `₹${v}`} />
									<Tooltip
										formatter={(value: any) => [formatInr(Number(value || 0)), "Revenue"]}
										contentStyle={{ borderRadius: "8px", border: "none", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }}
									/>
									<Legend />
									<Line type="monotone" dataKey="totalSales" name="Revenue (INR)" stroke="#4a5c22" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
								</LineChart>
							</ResponsiveContainer>
						)}
					</div>
				</article>

				<article className="admin-chart-card">
					<h3>Top Selling Products</h3>
					<div className="admin-chart-container">
						{topProducts.length === 0 ? (
							<p style={{ color: "#788268", fontSize: 13, textAlign: "center", paddingTop: 110 }}>No product sales data yet.</p>
						) : (
							<ResponsiveContainer width="100%" height={300}>
								<BarChart data={topProducts} margin={{ top: 10, right: 16, left: -10, bottom: 10 }}>
									<CartesianGrid strokeDasharray="3 3" opacity={0.3} />
									<XAxis
										dataKey="name"
										tick={{ fontSize: 11 }}
										interval={0}
										tickFormatter={(val) => {
											const s = String(val || "Product");
											return s.length > 14 ? `${s.substring(0, 14)}…` : s;
										}}
									/>
									<YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
									<Tooltip
										formatter={(value: any, _name: any, item: any) => {
											const rev = item?.payload?.revenue;
											return [
												rev != null ? `${value} units (${formatInr(rev)})` : `${value} units`,
												"Units Sold",
											];
										}}
										contentStyle={{ borderRadius: "8px", border: "none", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }}
									/>
									<Legend />
									<Bar dataKey="ordersCount" name="Units Sold" fill="#8da848" radius={[4, 4, 0, 0]} />
								</BarChart>
							</ResponsiveContainer>
						)}
					</div>
				</article>

				<article className="admin-chart-card admin-chart-full">
					<h3>Order Status Breakdown</h3>
					<div className="admin-chart-container">
						{orderAnalytics.length === 0 ? (
							<p style={{ color: "#788268", fontSize: 13, textAlign: "center", paddingTop: 110 }}>No order status data yet.</p>
						) : (
							<ResponsiveContainer width="100%" height={300}>
								<PieChart>
									<Tooltip
										formatter={(value: any, name: any, item: any) => [
											`${value} orders (${formatInr(item?.payload?.total ?? 0)})`,
											String(name || "Status"),
										]}
										contentStyle={{ borderRadius: "8px", border: "none", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }}
									/>
									<Legend />
									<Pie
										data={orderAnalytics}
										cx="50%"
										cy="50%"
										labelLine={false}
										outerRadius={100}
										fill="#8884d8"
										dataKey="count"
										nameKey="_id"
										label={({ name, percent }) => `${name} ${((percent || 0) * 100).toFixed(0)}%`}
									>
										{orderAnalytics.map((_entry, index) => (
											<Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
										))}
									</Pie>
								</PieChart>
							</ResponsiveContainer>
						)}
					</div>
				</article>
			</section>
		</section>
	);
}