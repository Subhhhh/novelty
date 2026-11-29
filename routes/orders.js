const express = require('express');
const { col, nextId, nowStamp, NOID, logStock } = require('../db/mongo');
const { requireLogin, requireAdmin } = require('../middleware/auth');
const { loadOrder, loadOrders, receiptNo } = require('../db/orderHelpers');

const router = express.Router();
const METHODS = ['Card', 'UPI', 'Pay at counter'];

function simulatePayment(method, d) {
  if (method === 'Card') {
    const num = String(d.card_number || '').replace(/[\s-]/g, '');
    if (!/^\d{16}$/.test(num)) return { error: 'Invalid card number. Enter 16 digits.' };
    const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(String(d.expiry || '').trim());
    if (!m || +m[1] < 1 || +m[1] > 12) return { error: 'Invalid expiry date. Use MM/YY.' };
    const now = new Date();
    const expEnd = new Date(2000 + +m[2], +m[1], 1);
    if (expEnd <= now) return { error: 'This card has expired.' };
    if (!/^\d{3}$/.test(String(d.cvv || ''))) return { error: 'Invalid CVV. Enter 3 digits.' };
    if (num.endsWith('0000')) return { ok: false, reason: 'Payment declined by the bank. Please try another card.' };
    return { ok: true };
  }
  if (method === 'UPI') {
    const id = String(d.upi_id || '').trim();
    if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(id)) return { error: 'Invalid UPI ID. Example: name@bank' };
    if (id.toLowerCase().startsWith('fail')) return { ok: false, reason: 'UPI payment failed. Please try again or use another method.' };
    return { ok: true };
  }
  return { ok: true };
}

async function newTransactionId() {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const n = await nextId('txn-' + day);
  return `TXN-${day}-${String(n).padStart(4, '0')}`;
}

const money = (n) => Math.round(n * 100) / 100;

router.post('/checkout', requireLogin, async (req, res) => {
  const user = req.session.user;
  if (user.role !== 'customer') return res.status(403).json({ error: 'Only customers can place orders.' });

  const method = req.body.payment_method;
  if (!METHODS.includes(method)) return res.status(400).json({ error: 'Please choose a payment method.' });

  const lines = await col('cart_items').find({ user_id: user.user_id }, NOID).toArray();
  const books = new Map((await col('books').find({ book_id: { $in: lines.map((l) => l.book_id) } }, NOID).toArray()).map((b) => [b.book_id, b]));
  const cart = lines
    .filter((l) => books.has(l.book_id))
    .map((l) => ({ book_id: l.book_id, quantity: l.quantity, title: books.get(l.book_id).title, price: books.get(l.book_id).price, stock_count: books.get(l.book_id).stock_count }));
  if (!cart.length) return res.status(400).json({ error: 'Your cart is empty.' });

  const pay = simulatePayment(method, req.body);
  if (pay.error) return res.status(400).json({ error: pay.error });

  const short = cart.filter((i) => i.quantity > i.stock_count);
  if (short.length) {
    return res.status(409).json({
      error: 'Insufficient stock: ' + short.map((i) => `"${i.title}" (only ${i.stock_count} left, you have ${i.quantity})`).join('; ') + '. Please update your cart.'
    });
  }

  const total = money(cart.reduce((t, i) => t + i.price * i.quantity, 0));
  const atCounter = method === 'Pay at counter';
  const order_id = await nextId('orders');
  const transaction_id = await newTransactionId();
  const stamp = nowStamp();
  const items = cart.map((i) => ({ book_id: i.book_id, title: i.title, quantity: i.quantity, unit_price: i.price }));
  const customer = { order_id, customer_id: user.user_id, order_date: stamp, total_amount: total, items };

  if (!pay.ok) {
    await col('orders').insertOne({
      ...customer, status: 'failed', receipt: null,
      payment: { transaction_id, method, amount: total, status: 'failed', paid_at: stamp }
    });
    return res.status(402).json({ error: pay.reason, order_id, transaction_id, cart_kept: true });
  }

  const taken = [];
  for (const i of cart) {
    const r = await col('books').updateOne({ book_id: i.book_id, stock_count: { $gte: i.quantity } }, { $inc: { stock_count: -i.quantity } });
    if (r.modifiedCount !== 1) {
      for (const t of taken) await col('books').updateOne({ book_id: t.book_id }, { $inc: { stock_count: t.quantity } });
      return res.status(409).json({ error: `"${i.title}" just went out of stock. Please update your cart.` });
    }
    taken.push(i);
  }

  const receipt_id = await nextId('receipts');
  try {
    await col('orders').insertOne({
      ...customer,
      status: atCounter ? 'awaiting_payment' : 'paid',
      payment: { transaction_id, method, amount: total, status: atCounter ? 'pending' : 'success', paid_at: stamp },
      receipt: { receipt_id, generated_at: stamp }
    });
  } catch (err) {
    for (const t of taken) await col('books').updateOne({ book_id: t.book_id }, { $inc: { stock_count: t.quantity } });
    return res.status(500).json({ error: 'Could not place the order. Please try again.' });
  }

  for (const i of cart) await logStock(i.book_id, -i.quantity, 'sold', { order_id, receipt_no: receiptNo(receipt_id) });
  await col('cart_items').deleteMany({ user_id: user.user_id });

  const order = await loadOrder(order_id);
  const placed = order.status === 'awaiting_payment'
    ? `Order placed. Pay ₹${order.total_amount.toFixed(2)} at the counter and quote receipt number ${order.receipt.receipt_no}.`
    : 'Order placed successfully.';
  res.status(201).json({ message: placed, order });
});

router.post('/:id/mark-paid', requireAdmin, async (req, res) => {
  const order = await loadOrder(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  const claimed = await col('orders').updateOne(
    { order_id: order.order_id, status: 'awaiting_payment' },
    { $set: { status: 'paid', 'payment.status': 'success', 'payment.paid_at': nowStamp() } }
  );
  if (!claimed.modifiedCount) {
    return res.status(400).json({ error: 'Only orders that are awaiting payment can be marked as paid.' });
  }
  res.json({ message: `Order #${order.order_id} marked as paid. Receipt ${order.receipt.receipt_no} is now a payment receipt.`, order: await loadOrder(order.order_id) });
});

router.post('/:id/cancel', requireAdmin, async (req, res) => {
  const order = await loadOrder(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  const claimed = await col('orders').updateOne(
    { order_id: order.order_id, status: 'awaiting_payment' },
    { $set: { status: 'cancelled', 'payment.status': 'cancelled' } }
  );
  if (!claimed.modifiedCount) {
    return res.status(400).json({ error: 'Only orders that are awaiting payment can be cancelled.' });
  }
  for (const i of order.items) {
    const r = await col('books').updateOne({ book_id: i.book_id }, { $inc: { stock_count: i.quantity } });
    if (r.matchedCount) await logStock(i.book_id, i.quantity, 'cancelled', { order_id: order.order_id, receipt_no: order.receipt && order.receipt.receipt_no });
  }
  res.json({ message: `Order #${order.order_id} cancelled and its books returned to stock.`, order: await loadOrder(order.order_id) });
});

router.post('/:id/return', requireLogin, async (req, res) => {
  const user = req.session.user;
  if (user.role !== 'customer') return res.status(403).json({ error: 'Only customers can return items.' });

  const order = await loadOrder(Number(req.params.id));
  if (!order || order.customer_id !== user.user_id) return res.status(404).json({ error: 'Order not found.' });
  if (!['paid', 'partially_returned'].includes(order.status)) {
    return res.status(400).json({ error: order.status === 'returned' ? 'All items of this order are already returned.' : 'Only paid orders can be returned.' });
  }
  if (order.return_pending) {
    return res.status(409).json({ error: 'You already have a return request waiting for the store\'s response for this order.' });
  }

  const reason = String(req.body.reason || '').trim();
  if (reason.length > 200) return res.status(400).json({ error: 'Reason is too long (max 200 characters).' });
  const wanted = (Array.isArray(req.body.items) ? req.body.items : []).filter((i) => Number(i.quantity) !== 0);
  if (!wanted.length) return res.status(400).json({ error: 'Select at least one item to return.' });

  const seen = new Set();
  for (const w of wanted) {
    const line = order.items.find((i) => i.book_id === String(w.book_id).toUpperCase());
    const qty = Number(w.quantity);
    if (!line) return res.status(400).json({ error: `Invalid book ID: ${w.book_id} is not in this order.` });
    if (seen.has(line.book_id)) return res.status(400).json({ error: 'Each book can appear only once.' });
    seen.add(line.book_id);
    if (!Number.isInteger(qty) || qty < 1) return res.status(400).json({ error: `Invalid quantity for "${line.title}".` });
    if (qty > line.returnable_qty) {
      return res.status(400).json({
        error: line.returnable_qty === 0
          ? `"${line.title}" is already fully returned.`
          : `You can return at most ${line.returnable_qty} of "${line.title}" (bought ${line.quantity}, already returned ${line.returned_qty}).`
      });
    }
    w.line = line;
    w.qty = qty;
  }

  const refund = money(wanted.reduce((sum, w) => sum + w.qty * w.line.unit_price, 0));
  await col('return_requests').insertOne({
    request_id: await nextId('return_requests'),
    order_id: order.order_id,
    status: 'requested',
    reason: reason || null,
    admin_note: null,
    requested_at: nowStamp(),
    decided_at: null,
    refund_amount: refund,
    items: wanted.map((w) => ({ book_id: w.line.book_id, quantity: w.qty }))
  });

  res.status(201).json({
    message: `Return request sent. The store will review it, and a refund of ₹${refund.toFixed(2)} is issued once it is approved.`,
    refund,
    order: await loadOrder(order.order_id)
  });
});

router.post('/:id/return/cancel', requireLogin, async (req, res) => {
  const user = req.session.user;
  const order = await loadOrder(Number(req.params.id));
  if (!order || user.role !== 'customer' || order.customer_id !== user.user_id) return res.status(404).json({ error: 'Order not found.' });
  if (!order.return_pending) return res.status(400).json({ error: 'There is no waiting return request on this order.' });
  await col('return_requests').updateOne(
    { request_id: order.return_request.request_id, status: 'requested' },
    { $set: { status: 'cancelled', decided_at: nowStamp() } }
  );
  res.json({ message: 'Return request cancelled.', order: await loadOrder(order.order_id) });
});

router.get('/', requireLogin, async (req, res) => {
  const docs = await col('orders').find({ customer_id: req.session.user.user_id }).sort({ order_id: -1 }).toArray();
  res.json({ orders: await loadOrders(docs) });
});

router.get('/all', requireAdmin, async (req, res) => {
  const docs = await col('orders').find({}).sort({ order_id: -1 }).toArray();
  res.json({ orders: await loadOrders(docs) });
});

router.get('/:id', requireLogin, async (req, res) => {
  const order = await loadOrder(Number(req.params.id));
  if (!order || (req.session.user.role !== 'admin' && order.customer_id !== req.session.user.user_id)) {
    return res.status(404).json({ error: 'Order not found.' });
  }
  res.json({ order });
});

module.exports = router;
