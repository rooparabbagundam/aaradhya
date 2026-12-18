import React, { useMemo, useState } from 'react';
import {
  ExchangeRequest,
  Order,
  Product,
  RefundRecord,
  ReturnRequest,
  UserProfile,
} from '../../types';
import { formatINR } from '../../data/seedCatalog';

interface OverviewProps {
  orders: Order[];
  customers: UserProfile[];
  products: Product[];
  returns: ReturnRequest[];
  exchanges: ExchangeRequest[];
  refunds: RefundRecord[];
  onSeedCatalog: () => Promise<void>;
  seeding: boolean;
  seedNotice: string | null;
}

export const AdminOverviewSection: React.FC<OverviewProps> = ({
  orders,
  customers,
  products,
  returns,
  exchanges,
  refunds,
  onSeedCatalog,
  seeding,
  seedNotice,
}) => {
  const [chartPeriod, setChartPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('monthly');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const day = o.createdAt.slice(0, 10);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      return true;
    });
  }, [orders, dateFrom, dateTo]);

  const metrics = useMemo(() => {
    const activeOrders = filteredOrders.filter((o) => o.orderStatus !== 'Cancelled');
    const totalRevenue = activeOrders.reduce((s, o) => s + o.totalAmount, 0);
    const pendingOrders = filteredOrders.filter((o) =>
      ['Order Placed', 'Order Confirmed', 'Processing', 'Jewellery Packed', 'Shipped', 'Out for Delivery'].includes(
        o.orderStatus
      )
    ).length;
    const deliveredOrders = filteredOrders.filter((o) => o.orderStatus === 'Delivered').length;
    const cancelledOrders = filteredOrders.filter((o) => o.orderStatus === 'Cancelled').length;
    const totalRefunds = refunds.reduce((s, r) => s + r.amount, 0);
    const orderingCustomers = new Set(activeOrders.map((o) => o.userId)).size;
    const conversionRate =
      customers.length > 0 ? Math.min(100, Math.round((orderingCustomers / customers.length) * 1000) / 10) : 0;

    return {
      totalRevenue,
      totalOrders: filteredOrders.length,
      totalCustomers: customers.length,
      totalProducts: products.length,
      pendingOrders,
      deliveredOrders,
      cancelledOrders,
      returnRequests: returns.length,
      exchangeRequests: exchanges.length,
      totalRefunds,
      conversionRate,
    };
  }, [filteredOrders, customers.length, products.length, returns.length, exchanges.length, refunds]);

  const chartSeries = useMemo(() => {
    const map = new Map<string, { label: string; revenue: number; count: number }>();
    filteredOrders
      .filter((o) => o.orderStatus !== 'Cancelled')
      .forEach((o) => {
        const d = new Date(o.createdAt);
        let key = '';
        if (chartPeriod === 'daily') {
          key = o.createdAt.slice(0, 10);
        } else if (chartPeriod === 'weekly') {
          const firstDay = new Date(d);
          firstDay.setDate(d.getDate() - d.getDay());
          key = `Wk ${firstDay.toISOString().slice(5, 10)}`;
        } else if (chartPeriod === 'monthly') {
          key = o.createdAt.slice(0, 7);
        } else {
          key = o.createdAt.slice(0, 4);
        }
        const prev = map.get(key) || { label: key, revenue: 0, count: 0 };
        prev.revenue += o.totalAmount;
        prev.count += 1;
        map.set(key, prev);
      });
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label)).slice(-12);
  }, [filteredOrders, chartPeriod]);

  const maxRev = Math.max(1, ...chartSeries.map((s) => s.revenue));

  return (
    <div className="space-y-6">
      {/* Database Catalog Sync Action */}
      <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[#161210]">
            Firestore Storefront & Sample Catalogue Sync
          </p>
          <p className="text-xs text-[#5C4D40]">
            Publish or reset the 12 heritage categories, 12 flagship jewellery pieces, coupons, and
            quiz tiers into Cloud Firestore.
          </p>
          {seedNotice && <p className="text-xs text-emerald-700 mt-1 font-medium">{seedNotice}</p>}
        </div>
        <button
          type="button"
          disabled={seeding}
          onClick={onSeedCatalog}
          className="px-4 py-2 bg-[#161210] text-[#E6C27A] border border-[#C99E46]/50 text-xs font-semibold hover:bg-[#261F1B] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {seeding ? 'Syncing to Firestore...' : 'Publish Sample Catalog to Firestore'}
        </button>
      </div>

      {/* Date Filters */}
      <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="text-[#5C4D40]">From:</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-2.5 py-1.5 bg-white border border-[#D8CBB3] text-xs font-mono"
          />
          <label className="text-[#5C4D40]">To:</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-2.5 py-1.5 bg-white border border-[#D8CBB3] text-xs font-mono"
          />
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
              }}
              className="text-xs text-[#8A611C] underline"
            >
              Clear Dates
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#FAF6EE] border border-[#DFD4BE]">
          {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setChartPeriod(p)}
              className={`px-3 py-1 text-xs font-medium capitalize ${
                chartPeriod === p ? 'bg-[#161210] text-[#E6C27A]' : 'text-[#5C4D40]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
        {[
          { label: 'Total Revenue', val: formatINR(metrics.totalRevenue) },
          { label: 'Total Orders', val: String(metrics.totalOrders) },
          { label: 'Total Customers', val: String(metrics.totalCustomers) },
          { label: 'Total Products', val: String(metrics.totalProducts) },
          { label: 'Pending Orders', val: String(metrics.pendingOrders) },
          { label: 'Delivered Orders', val: String(metrics.deliveredOrders) },
          { label: 'Cancelled Orders', val: String(metrics.cancelledOrders) },
          { label: 'Return Requests', val: String(metrics.returnRequests) },
          { label: 'Exchange Requests', val: String(metrics.exchangeRequests) },
          { label: 'Total Refunds', val: formatINR(metrics.totalRefunds) },
          { label: 'Conversion Rate', val: `${metrics.conversionRate}%` },
        ].map((k) => (
          <div key={k.label} className="bg-[#FFFDF9] border border-[#DFD4BE] p-4">
            <p className="text-[11px] uppercase tracking-wider text-[#6A5B4D]">{k.label}</p>
            <p className="text-lg font-semibold text-[#161210] font-mono tabular-nums mt-1">
              {k.val}
            </p>
          </div>
        ))}
      </div>

      {/* SVG Revenue Chart */}
      <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-semibold text-[#161210] capitalize">
              {chartPeriod} Sales Performance
            </h2>
            <p className="text-xs text-[#5C4D40]">
              Computed directly from non-cancelled Firestore orders
            </p>
          </div>
          <span className="text-xs font-mono text-[#6A5B4D]">
            {chartSeries.length} periods
          </span>
        </div>

        {chartSeries.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#6A5B4D] border border-dashed border-[#D8CBB3]">
            No order revenue recorded in the selected date window yet. Place a customer order to
            populate live sales charts.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <svg viewBox="0 0 760 220" className="w-full min-w-[520px] h-56">
              {chartSeries.map((pt, idx) => {
                const slotW = 700 / Math.max(1, chartSeries.length);
                const barW = Math.min(44, slotW * 0.6);
                const x = 40 + idx * slotW + (slotW - barW) / 2;
                const barH = Math.max(6, (pt.revenue / maxRev) * 150);
                const y = 175 - barH;
                return (
                  <g key={pt.label}>
                    <rect x={x} y={y} width={barW} height={barH} fill="#B8872F" />
                    <text
                      x={x + barW / 2}
                      y={y - 6}
                      textAnchor="middle"
                      fontSize="9"
                      fill="#161210"
                      fontFamily="monospace"
                    >
                      {formatINR(pt.revenue)}
                    </text>
                    <text
                      x={x + barW / 2}
                      y={195}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#5C4D40"
                      fontFamily="monospace"
                    >
                      {pt.label}
                    </text>
                  </g>
                );
              })}
              <line x1="30" y1="175" x2="740" y2="175" stroke="#D8CBB3" strokeWidth="1" />
            </svg>
          </div>
        )}
      </div>
    </div>
  );
};

export const AdminSalesAnalyticsSection: React.FC<{
  orders: Order[];
  products: Product[];
}> = ({ orders, products }) => {
  const analytics = useMemo(() => {
    const activeOrders = orders.filter((o) => o.orderStatus !== 'Cancelled');
    const prodStats = new Map<
      string,
      { id: string; name: string; category: string; unitsSold: number; revenue: number; orderCount: number; stock: number }
    >();

    products.forEach((p) => {
      prodStats.set(p.id, {
        id: p.id,
        name: p.name,
        category: p.categoryName,
        unitsSold: 0,
        revenue: 0,
        orderCount: 0,
        stock: p.stockQty,
      });
    });

    const catStats = new Map<string, { category: string; unitsSold: number; revenue: number; orders: number }>();
    const monthlyStats = new Map<string, { month: string; orders: number; revenue: number }>();

    activeOrders.forEach((o) => {
      const mKey = o.createdAt.slice(0, 7);
      const mPrev = monthlyStats.get(mKey) || { month: mKey, orders: 0, revenue: 0 };
      mPrev.orders += 1;
      mPrev.revenue += o.totalAmount;
      monthlyStats.set(mKey, mPrev);

      const seenProdInOrder = new Set<string>();
      const seenCatInOrder = new Set<string>();

      o.items.forEach((it) => {
        const cur = prodStats.get(it.productId) || {
          id: it.productId,
          name: it.name,
          category: it.categoryName,
          unitsSold: 0,
          revenue: 0,
          orderCount: 0,
          stock: 0,
        };
        cur.unitsSold += it.quantity;
        cur.revenue += it.unitPrice * it.quantity;
        if (!seenProdInOrder.has(it.productId)) {
          cur.orderCount += 1;
          seenProdInOrder.add(it.productId);
        }
        prodStats.set(it.productId, cur);

        const cCur = catStats.get(it.categoryName) || {
          category: it.categoryName,
          unitsSold: 0,
          revenue: 0,
          orders: 0,
        };
        cCur.unitsSold += it.quantity;
        cCur.revenue += it.unitPrice * it.quantity;
        if (!seenCatInOrder.has(it.categoryName)) {
          cCur.orders += 1;
          seenCatInOrder.add(it.categoryName);
        }
        catStats.set(it.categoryName, cCur);
      });
    });

    const allProductsList = Array.from(prodStats.values());
    const topSelling = [...allProductsList].sort((a, b) => b.revenue - a.revenue).slice(0, 6);
    const leastSelling = [...allProductsList].sort((a, b) => a.unitsSold - b.unitsSold).slice(0, 6);
    const categoriesSorted = Array.from(catStats.values()).sort((a, b) => b.revenue - a.revenue);
    const lowStock = products.filter((p) => p.stockQty <= 5);
    const monthly = Array.from(monthlyStats.values()).sort((a, b) => b.month.localeCompare(a.month));

    return { topSelling, leastSelling, categoriesSorted, lowStock, monthly };
  }, [orders, products]);

  const maxCatRev = Math.max(1, ...analytics.categoriesSorted.map((c) => c.revenue));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Category Revenue Breakdown */}
        <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-6">
          <h2 className="text-lg font-semibold text-[#161210] mb-1">
            Sales & Revenue by Category
          </h2>
          <p className="text-xs text-[#5C4D40] mb-4">
            Best-performing vs low-performing categories from live order data
          </p>
          {analytics.categoriesSorted.length === 0 ? (
            <p className="text-xs text-[#6A5B4D] py-8 text-center">No sales recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {analytics.categoriesSorted.map((c) => (
                <div key={c.category} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-[#161210]">{c.category}</span>
                    <span className="font-mono tabular-nums text-[#4A3D33]">
                      {formatINR(c.revenue)} ({c.unitsSold} sold)
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-[#EFE8DA]">
                    <div
                      className="h-full bg-[#B8872F]"
                      style={{ width: `${Math.max(4, (c.revenue / maxCatRev) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Low Stock Alert Table */}
        <div className="bg-white border border-neutral-200 p-6">
          <h2 className="text-lg font-semibold text-neutral-900 mb-1">
            Low-Stock Jewellery Alerts (&le; 5 units)
          </h2>
          <p className="text-xs text-neutral-500 mb-4">
            Pieces requiring atelier restocking
          </p>
          {analytics.lowStock.length === 0 ? (
            <p className="text-xs text-emerald-700">All catalogue items are well stocked.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 text-neutral-500">
                    <th className="py-2 pr-3">Product</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 text-right">Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.lowStock.map((p) => (
                    <tr key={p.id} className="border-b border-neutral-100">
                      <td className="py-2 pr-3 font-medium text-neutral-900">{p.name}</td>
                      <td className="py-2 pr-3 text-neutral-600">{p.categoryName}</td>
                      <td className="py-2 text-right font-mono font-semibold text-red-700 tabular-nums">
                        {p.stockQty}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Top Selling vs Least Selling Products */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-neutral-200 p-6">
          <h2 className="text-lg font-semibold text-neutral-900 mb-3">
            Top-Selling Jewellery Products
          </h2>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 text-neutral-500">
                <th className="py-2 pr-3">Product</th>
                <th className="py-2 pr-3 text-right">Orders</th>
                <th className="py-2 pr-3 text-right">Units</th>
                <th className="py-2 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody>
              {analytics.topSelling.map((p) => (
                <tr key={p.id} className="border-b border-neutral-100">
                  <td className="py-2 pr-3 font-medium">{p.name}</td>
                  <td className="py-2 pr-3 text-right font-mono tabular-nums">{p.orderCount}</td>
                  <td className="py-2 pr-3 text-right font-mono tabular-nums">{p.unitsSold}</td>
                  <td className="py-2 text-right font-mono tabular-nums font-semibold">
                    {formatINR(p.revenue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-neutral-200 p-6">
          <h2 className="text-lg font-semibold text-neutral-900 mb-3">
            Least-Selling Products (Marketing Focus)
          </h2>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 text-neutral-500">
                <th className="py-2 pr-3">Product</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3 text-right">Sold</th>
                <th className="py-2 text-right">Stock</th>
              </tr>
            </thead>
            <tbody>
              {analytics.leastSelling.map((p) => (
                <tr key={p.id} className="border-b border-neutral-100">
                  <td className="py-2 pr-3 font-medium">{p.name}</td>
                  <td className="py-2 pr-3 text-neutral-600">{p.category}</td>
                  <td className="py-2 pr-3 text-right font-mono tabular-nums">{p.unitsSold}</td>
                  <td className="py-2 text-right font-mono tabular-nums">{p.stock}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const AdminReturnAnalyticsSection: React.FC<{
  orders: Order[];
  returns: ReturnRequest[];
  exchanges: ExchangeRequest[];
  refunds: RefundRecord[];
}> = ({ orders, returns, exchanges, refunds }) => {
  const stats = useMemo(() => {
    const soldByProduct = new Map<string, { name: string; category: string; soldQty: number; returnedQty: number; exchangedQty: number }>();
    const soldByCategory = new Map<string, { category: string; soldQty: number; returnedQty: number }>();

    orders
      .filter((o) => o.orderStatus !== 'Cancelled')
      .forEach((o) => {
        o.items.forEach((it) => {
          const p = soldByProduct.get(it.productId) || {
            name: it.name,
            category: it.categoryName,
            soldQty: 0,
            returnedQty: 0,
            exchangedQty: 0,
          };
          p.soldQty += it.quantity;
          soldByProduct.set(it.productId, p);

          const c = soldByCategory.get(it.categoryName) || {
            category: it.categoryName,
            soldQty: 0,
            returnedQty: 0,
          };
          c.soldQty += it.quantity;
          soldByCategory.set(it.categoryName, c);
        });
      });

    const reasonCounts = new Map<string, number>();
    returns.forEach((r) => {
      const p = soldByProduct.get(r.productId) || {
        name: r.productName,
        category: r.categoryName,
        soldQty: 0,
        returnedQty: 0,
        exchangedQty: 0,
      };
      p.returnedQty += r.quantity;
      soldByProduct.set(r.productId, p);

      const c = soldByCategory.get(r.categoryName) || {
        category: r.categoryName,
        soldQty: 0,
        returnedQty: 0,
      };
      c.returnedQty += r.quantity;
      soldByCategory.set(r.categoryName, c);

      reasonCounts.set(r.reason, (reasonCounts.get(r.reason) || 0) + 1);
    });

    exchanges.forEach((ex) => {
      const p = soldByProduct.get(ex.productId);
      if (p) p.exchangedQty += 1;
    });

    const productReturnRates = Array.from(soldByProduct.values())
      .filter((x) => x.returnedQty > 0 || x.exchangedQty > 0)
      .map((x) => ({
        ...x,
        returnPct: x.soldQty > 0 ? Math.round((x.returnedQty / x.soldQty) * 1000) / 10 : 100,
        exchangePct: x.soldQty > 0 ? Math.round((x.exchangedQty / x.soldQty) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.returnPct - a.returnPct);

    const categoryReturnRates = Array.from(soldByCategory.values())
      .filter((c) => c.returnedQty > 0)
      .map((c) => ({
        ...c,
        returnPct: c.soldQty > 0 ? Math.round((c.returnedQty / c.soldQty) * 1000) / 10 : 100,
      }))
      .sort((a, b) => b.returnPct - a.returnPct);

    return {
      totalReturns: returns.length,
      approvedReturns: returns.filter((r) => ['Approved', 'Picked Up', 'Refunded'].includes(r.status)).length,
      rejectedReturns: returns.filter((r) => r.status === 'Rejected').length,
      pendingReturns: returns.filter((r) => r.status === 'Pending').length,
      totalExchanges: exchanges.length,
      completedExchanges: exchanges.filter((e) => e.status === 'Completed').length,
      totalRefundAmount: refunds.reduce((s, r) => s + r.amount, 0),
      productReturnRates,
      categoryReturnRates,
      reasons: Array.from(reasonCounts.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [orders, returns, exchanges, refunds]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Total Returns', val: stats.totalReturns },
          { label: 'Approved', val: stats.approvedReturns },
          { label: 'Rejected', val: stats.rejectedReturns },
          { label: 'Pending', val: stats.pendingReturns },
          { label: 'Exchanges', val: stats.totalExchanges },
          { label: 'Done Exchanges', val: stats.completedExchanges },
          { label: 'Refunds Total', val: formatINR(stats.totalRefundAmount) },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-neutral-200 p-3.5">
            <p className="text-[11px] text-neutral-500">{k.label}</p>
            <p className="text-base font-semibold font-mono tabular-nums mt-0.5">{k.val}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-neutral-200 p-5">
          <h3 className="text-base font-semibold text-neutral-900 mb-1">
            Product-wise Return & Exchange Rate
          </h3>
          <p className="text-xs text-neutral-500 mb-3">
            Formula: Return % = (Returned Quantity / Sold Quantity) × 100
          </p>
          {stats.productReturnRates.length === 0 ? (
            <p className="text-xs text-neutral-500">No returns or exchanges recorded yet.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 text-neutral-500">
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3 text-right">Sold</th>
                  <th className="py-2 pr-3 text-right">Returned</th>
                  <th className="py-2 pr-3 text-right">Return %</th>
                  <th className="py-2 text-right">Exchange %</th>
                </tr>
              </thead>
              <tbody>
                {stats.productReturnRates.map((p) => (
                  <tr key={p.name} className="border-b border-neutral-100">
                    <td className="py-2 pr-3 font-medium">{p.name}</td>
                    <td className="py-2 pr-3 text-neutral-600">{p.category}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">{p.soldQty}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">{p.returnedQty}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums font-semibold text-red-700">
                      {p.returnPct}%
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums">{p.exchangePct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-white border border-neutral-200 p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-neutral-900 mb-2">
              Category Return %
            </h3>
            {stats.categoryReturnRates.length === 0 ? (
              <p className="text-xs text-neutral-500">No category returns yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {stats.categoryReturnRates.map((c) => (
                  <div key={c.category} className="flex justify-between">
                    <span>{c.category}</span>
                    <span className="font-mono font-semibold text-red-700">{c.returnPct}%</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="border-t border-neutral-200 pt-4">
            <h3 className="text-base font-semibold text-neutral-900 mb-2">Common Return Reasons</h3>
            {stats.reasons.length === 0 ? (
              <p className="text-xs text-neutral-500">No return reasons logged.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {stats.reasons.map(([reason, count]) => (
                  <div key={reason} className="flex justify-between">
                    <span>{reason}</span>
                    <span className="font-mono">{count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
