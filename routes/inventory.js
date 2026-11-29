const express = require('express');
const { col, nextId, nowStamp, NOID, logStock } = require('../db/mongo');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireAdmin);

const LOW_STOCK = 5;
const wholeNumber = (v) => (Number.isInteger(Number(v)) && Number(v) >= 1 ? Number(v) : null);
const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });

async function supplierNames() {
  return new Map((await col('suppliers').find({}, NOID).toArray()).map((s) => [s.supplier_id, s.name]));
}

router.get('/', async (req, res) => {
  const names = await supplierNames();
  const open = new Map();
  for (const r of await col('restock_requests').find({ status: 'requested' }, NOID).toArray()) open.set(r.book_id, (open.get(r.book_id) || 0) + 1);

  const books = (await col('books').find({}, NOID).toArray())
    .map((b) => ({
      book_id: b.book_id, title: b.title, author: b.author, stock_count: b.stock_count, supplier_id: b.supplier_id,
      supplier_name: names.get(b.supplier_id) ?? null, pending_requests: open.get(b.book_id) || 0,
      level: b.stock_count === 0 ? 'out' : b.stock_count <= LOW_STOCK ? 'low' : 'ok'
    }))
    .sort((a, b) => a.stock_count - b.stock_count || byTitle(a, b));
  res.json({
    books,
    summary: {
      total_books: books.length,
      total_units: books.reduce((n, b) => n + b.stock_count, 0),
      low: books.filter((b) => b.level === 'low').length,
      out: books.filter((b) => b.level === 'out').length
    }
  });
});

router.get('/log', async (req, res) => {
  const rows = await col('inventory_log').find({}, NOID).sort({ log_id: -1 }).limit(100).toArray();
  const titles = new Map((await col('books').find({ book_id: { $in: [...new Set(rows.map((r) => r.book_id))] } }, NOID).toArray()).map((b) => [b.book_id, b.title]));
  res.json({ log: rows.map((l) => ({ ...l, title: titles.get(l.book_id) ?? null })) });
});

router.get('/restock', async (req, res) => {
  const names = await supplierNames();
  const rows = await col('restock_requests').find({}, NOID).toArray();
  const titles = new Map((await col('books').find({ book_id: { $in: [...new Set(rows.map((r) => r.book_id))] } }, NOID).toArray()).map((b) => [b.book_id, b.title]));
  const requests = rows
    .filter((r) => titles.has(r.book_id) && names.has(r.supplier_id))
    .map((r) => ({ ...r, title: titles.get(r.book_id), supplier_name: names.get(r.supplier_id) }))
    .sort((a, b) => (a.status === 'requested' ? 0 : 1) - (b.status === 'requested' ? 0 : 1) || b.request_id - a.request_id);
  res.json({ requests });
});

router.post('/restock', async (req, res) => {
  const bookId = String(req.body.book_id || '').trim().toUpperCase();
  const qty = wholeNumber(req.body.quantity);
  if (!bookId) return res.status(400).json({ error: 'Book ID is required.' });
  if (!qty) return res.status(400).json({ error: 'Quantity must be a whole number of at least 1.' });
  const book = await col('books').findOne({ book_id: bookId }, NOID);
  if (!book) return res.status(404).json({ error: 'Invalid book ID. Book not found.' });
  if (!book.supplier_id) return res.status(400).json({ error: `"${book.title}" has no supplier. Assign one on the Manage Books page first.` });
  if (await col('restock_requests').findOne({ book_id: bookId, status: 'requested' }, NOID))
    return res.status(409).json({ error: `A restock request for "${book.title}" is already waiting for delivery.` });

  await col('restock_requests').insertOne({
    request_id: await nextId('restock_requests'), book_id: bookId, supplier_id: book.supplier_id, requested_qty: qty,
    status: 'requested', delivered_qty: null, invoice_no: null, requested_at: nowStamp(), delivered_at: null
  });
  res.status(201).json({ message: `Restock request for ${qty} copies of "${book.title}" sent to the supplier.` });
});

router.post('/restock/:id/deliver', async (req, res) => {
  const qty = wholeNumber(req.body.delivered_qty);
  const invoice = String(req.body.invoice_no || '').trim();
  if (!qty) return res.status(400).json({ error: 'Delivered quantity must be a whole number of at least 1.' });
  if (!invoice) return res.status(400).json({ error: 'Invoice number is required.' });
  if (invoice.length > 40) return res.status(400).json({ error: 'Invoice number is too long (max 40 characters).' });

  const id = Number(req.params.id);
  const reqRow = await col('restock_requests').findOne({ request_id: id }, NOID);
  if (!reqRow) return res.status(404).json({ error: 'Restock request not found.' });
  const claimed = await col('restock_requests').updateOne(
    { request_id: id, status: 'requested' },
    { $set: { status: 'delivered', delivered_qty: qty, invoice_no: invoice, delivered_at: nowStamp() } }
  );
  if (!claimed.modifiedCount) return res.status(400).json({ error: 'This request was already delivered.' });

  await col('books').updateOne({ book_id: reqRow.book_id }, { $inc: { stock_count: qty } });
  await logStock(reqRow.book_id, qty, 'restocked');
  const stock = (await col('books').findOne({ book_id: reqRow.book_id }, NOID)).stock_count;
  res.json({ message: `Delivery recorded. Stock is now ${stock}.`, stock_count: stock });
});

module.exports = router;
