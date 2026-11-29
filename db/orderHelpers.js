const { col, NOID } = require('./mongo');

const receiptNo = (id) => 'RCT-' + String(id).padStart(5, '0');

function describeRequest(request, orderItems) {
  const lines = new Map(orderItems.map((i) => [i.book_id, i]));
  return {
    ...request,
    items: (request.items || []).map((i) => ({
      book_id: i.book_id,
      quantity: i.quantity,
      title: lines.get(i.book_id)?.title ?? i.book_id,
      unit_price: lines.get(i.book_id)?.unit_price ?? 0
    }))
  };
}

async function loadOrders(docs) {
  if (!docs.length) return [];
  const orderIds = docs.map((o) => o.order_id);
  const users = new Map(
    (await col('users').find({ user_id: { $in: [...new Set(docs.map((o) => o.customer_id))] } }, NOID).toArray()).map((u) => [u.user_id, u])
  );

  const returned = new Map();
  for (const r of await col('returns').find({ order_id: { $in: orderIds } }, NOID).toArray()) {
    const key = r.order_id + '|' + r.book_id;
    returned.set(key, (returned.get(key) || 0) + r.quantity);
  }

  const latest = new Map();
  const requests = await col('return_requests').find({ order_id: { $in: orderIds } }, NOID).sort({ request_id: 1 }).toArray();
  for (const r of requests) latest.set(r.order_id, r);

  return docs.map((o) => {
    const user = users.get(o.customer_id);
    const items = o.items.map((i) => {
      const returned_qty = returned.get(o.order_id + '|' + i.book_id) || 0;
      return { ...i, line_total: i.quantity * i.unit_price, returned_qty, returnable_qty: i.quantity - returned_qty };
    });
    const rr = latest.get(o.order_id);
    const return_request = rr && rr.status !== 'cancelled' ? describeRequest(rr, o.items) : null;
    const { _id, ...rest } = o;
    return {
      ...rest,
      customer_name: user ? user.name : 'Unknown',
      customer_email: user ? user.email : '',
      items,
      payment: o.payment || null,
      receipt: o.receipt ? { ...o.receipt, receipt_no: receiptNo(o.receipt.receipt_id) } : null,
      return_request,
      return_pending: !!(return_request && return_request.status === 'requested')
    };
  });
}

async function loadOrder(orderId) {
  const doc = await col('orders').findOne({ order_id: orderId });
  if (!doc) return null;
  return (await loadOrders([doc]))[0];
}

module.exports = { loadOrder, loadOrders, describeRequest, receiptNo };
