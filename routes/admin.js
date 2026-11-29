const express = require('express');
const { col, NOID, nowStamp } = require('../db/mongo');
const { requireAdmin } = require('../middleware/auth');
const { receiptNo } = require('../db/orderHelpers');

const router = express.Router();
router.use(requireAdmin);

const LOW_STOCK = 5;

router.get('/summary', async (req, res) => {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const tomorrow = new Date(midnight.getTime() + 24 * 60 * 60 * 1000);
  const todayFilter = { order_date: { $gte: nowStamp(midnight), $lt: nowStamp(tomorrow) } };

  const ordersToday = await col('orders').countDocuments({ ...todayFilter, status: { $in: ['paid', 'awaiting_payment', 'partially_returned', 'returned'] } });
  const soldToday = await col('orders').find({ ...todayFilter, status: { $in: ['paid', 'partially_returned', 'returned'] } }, NOID).toArray();
  const refunds = new Map();
  for (const r of await col('return_requests').find({ order_id: { $in: soldToday.map((o) => o.order_id) }, status: 'approved' }, NOID).toArray()) {
    refunds.set(r.order_id, (refunds.get(r.order_id) || 0) + r.refund_amount);
  }
  const salesToday = soldToday.reduce((sum, o) => sum + o.total_amount - (refunds.get(o.order_id) || 0), 0);

  const awaitingDocs = await col('orders').find({ status: 'awaiting_payment' }, NOID).sort({ order_id: 1 }).toArray();
  const waitingDocs = await col('return_requests').find({ status: 'requested' }, NOID).sort({ request_id: 1 }).toArray();
  const books = await col('books').find({}, NOID).toArray();
  const names = new Map((await col('suppliers').find({}, NOID).toArray()).map((s) => [s.supplier_id, s.name]));
  const open = new Map();
  for (const r of await col('restock_requests').find({ status: 'requested' }, NOID).toArray()) open.set(r.book_id, (open.get(r.book_id) || 0) + 1);

  const shown = awaitingDocs.slice(0, 5);
  const waitingShown = waitingDocs.slice(0, 5);
  const customerIds = shown.map((o) => o.customer_id);
  const waitingOrders = new Map((await col('orders').find({ order_id: { $in: waitingShown.map((r) => r.order_id) } }, NOID).toArray()).map((o) => [o.order_id, o]));
  const userIds = [...new Set([...customerIds, ...[...waitingOrders.values()].map((o) => o.customer_id)])];
  const users = new Map((await col('users').find({ user_id: { $in: userIds } }, NOID).toArray()).map((u) => [u.user_id, u.name]));

  res.json({
    orders_today: ordersToday,
    sales_today: Math.round(salesToday * 100) / 100,
    awaiting_payment: { count: awaitingDocs.length, amount: awaitingDocs.reduce((n, o) => n + o.total_amount, 0) },
    returns_waiting: waitingDocs.length,
    low_stock: books.filter((b) => b.stock_count >= 1 && b.stock_count <= LOW_STOCK).length,
    out_of_stock: books.filter((b) => b.stock_count === 0).length,
    restock_open: [...open.values()].reduce((n, c) => n + c, 0),
    awaiting_orders: shown.map((o) => ({
      order_id: o.order_id, order_date: o.order_date, total_amount: o.total_amount,
      customer_name: users.get(o.customer_id) ?? 'Unknown', receipt_no: o.receipt ? receiptNo(o.receipt.receipt_id) : null
    })),
    waiting_returns: waitingShown.map((r) => {
      const o = waitingOrders.get(r.order_id);
      const lines = new Map((o ? o.items : []).map((i) => [i.book_id, i.title]));
      return {
        request_id: r.request_id, order_id: r.order_id, refund_amount: r.refund_amount, requested_at: r.requested_at,
        customer_name: o ? users.get(o.customer_id) ?? 'Unknown' : 'Unknown',
        items: r.items.map((i) => ({ title: lines.get(i.book_id) ?? i.book_id, quantity: i.quantity }))
      };
    }),
    low_books: books
      .filter((b) => b.stock_count <= LOW_STOCK)
      .sort((a, b) => a.stock_count - b.stock_count || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
      .slice(0, 6)
      .map((b) => ({ book_id: b.book_id, title: b.title, stock_count: b.stock_count, supplier_name: names.get(b.supplier_id) ?? null, pending_requests: open.get(b.book_id) || 0 }))
  });
});

module.exports = router;
