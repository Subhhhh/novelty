const express = require('express');
const { col, nextId, nowStamp, NOID, logStock } = require('../db/mongo');
const { requireAdmin } = require('../middleware/auth');
const { loadOrder, describeRequest } = require('../db/orderHelpers');

const router = express.Router();
router.use(requireAdmin);

async function describeAll(requests) {
  if (!requests.length) return [];
  const orders = new Map(
    (await col('orders').find({ order_id: { $in: [...new Set(requests.map((r) => r.order_id))] } }, NOID).toArray()).map((o) => [o.order_id, o])
  );
  const users = new Map(
    (await col('users').find({ user_id: { $in: [...new Set([...orders.values()].map((o) => o.customer_id))] } }, NOID).toArray()).map((u) => [u.user_id, u])
  );
  return requests.map((rr) => {
    const o = orders.get(rr.order_id);
    const u = o && users.get(o.customer_id);
    return {
      ...describeRequest(rr, o ? o.items : []),
      order_date: o ? o.order_date : null,
      total_amount: o ? o.total_amount : 0,
      customer_name: u ? u.name : 'Unknown',
      customer_email: u ? u.email : ''
    };
  });
}

router.get('/', async (req, res) => {
  const status = String(req.query.status || '');
  const rows = await col('return_requests').find(status ? { status } : {}, NOID).toArray();
  rows.sort((a, b) => {
    const aw = a.status === 'requested', bw = b.status === 'requested';
    if (aw !== bw) return aw ? -1 : 1;
    return aw ? a.request_id - b.request_id : b.request_id - a.request_id;
  });
  res.json({ requests: await describeAll(rows), waiting: await col('return_requests').countDocuments({ status: 'requested' }) });
});

router.post('/:id/approve', async (req, res) => {
  const rr = await col('return_requests').findOne({ request_id: Number(req.params.id) }, NOID);
  if (!rr) return res.status(404).json({ error: 'Return request not found.' });
  if (rr.status !== 'requested') return res.status(409).json({ error: 'This request has already been dealt with.' });

  const order = await loadOrder(rr.order_id);
  const described = describeRequest(rr, order.items);
  for (const i of described.items) {
    const line = order.items.find((l) => l.book_id === i.book_id);
    if (!line || i.quantity > line.returnable_qty) return res.status(409).json({ error: `"${i.title}" can no longer be returned in that quantity.` });
  }

  const claimed = await col('return_requests').updateOne(
    { request_id: rr.request_id, status: 'requested' },
    { $set: { status: 'approved', decided_at: nowStamp() } }
  );
  if (!claimed.modifiedCount) return res.status(409).json({ error: 'This request has already been dealt with.' });

  const stamp = nowStamp();
  for (const i of described.items) {
    await col('returns').insertOne({
      return_id: await nextId('returns'), order_id: rr.order_id, book_id: i.book_id, quantity: i.quantity, reason: rr.reason, returned_at: stamp
    });
    const r = await col('books').updateOne({ book_id: i.book_id }, { $inc: { stock_count: i.quantity } });
    if (r.matchedCount) await logStock(i.book_id, i.quantity, 'returned', { order_id: rr.order_id, receipt_no: order.receipt && order.receipt.receipt_no });
  }

  const after = await loadOrder(rr.order_id);
  const left = after.items.reduce((n, l) => n + l.returnable_qty, 0);
  await col('orders').updateOne({ order_id: rr.order_id }, { $set: { status: left === 0 ? 'returned' : 'partially_returned' } });

  const fresh = await col('return_requests').findOne({ request_id: rr.request_id }, NOID);
  res.json({
    message: `Return approved. Refund of ₹${rr.refund_amount.toFixed(2)} for order #${rr.order_id} recorded and the books are back in stock.`,
    request: (await describeAll([fresh]))[0]
  });
});

router.post('/:id/reject', async (req, res) => {
  const rr = await col('return_requests').findOne({ request_id: Number(req.params.id) }, NOID);
  if (!rr) return res.status(404).json({ error: 'Return request not found.' });
  if (rr.status !== 'requested') return res.status(409).json({ error: 'This request has already been dealt with.' });
  const note = String(req.body.note || '').trim();
  if (!note) return res.status(400).json({ error: 'Please give a short reason for rejecting the return.' });
  if (note.length > 200) return res.status(400).json({ error: 'Reason is too long (max 200 characters).' });
  const claimed = await col('return_requests').updateOne(
    { request_id: rr.request_id, status: 'requested' },
    { $set: { status: 'rejected', admin_note: note, decided_at: nowStamp() } }
  );
  if (!claimed.modifiedCount) return res.status(409).json({ error: 'This request has already been dealt with.' });
  const fresh = await col('return_requests').findOne({ request_id: rr.request_id }, NOID);
  res.json({ message: `Return request for order #${rr.order_id} rejected.`, request: (await describeAll([fresh]))[0] });
});

module.exports = router;
