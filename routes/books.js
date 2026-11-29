const express = require('express');
const { col, nextId, nowStamp, NOID, logStock, escapeRegex } = require('../db/mongo');
const { requireLogin, requireAdmin } = require('../middleware/auth');

const router = express.Router();
const ID_RE = /^[A-Za-z0-9_-]{1,20}$/;

const supplierValue = (v) => (v === '' || v === undefined || v === null ? null : Number(v));

async function validateBook(b, partial) {
  const text = ['title', 'author', 'publisher', 'category'];
  for (const f of text) {
    if (b[f] === undefined && partial) continue;
    if (!String(b[f] ?? '').trim()) return `Missing required field: ${f}.`;
  }
  if (!(partial && b.price === undefined)) {
    const price = Number(b.price);
    if (b.price === '' || b.price === null || b.price === undefined || !Number.isFinite(price) || price < 0)
      return 'Invalid price. Enter a number 0 or more.';
  }
  if (!(partial && b.stock_count === undefined)) {
    const q = Number(b.stock_count);
    if (b.stock_count === '' || b.stock_count === null || b.stock_count === undefined || !Number.isInteger(q) || q < 0)
      return 'Invalid quantity. Enter a whole number 0 or more.';
  }
  if (b.rating !== undefined && b.rating !== null && b.rating !== '') {
    const r = Number(b.rating);
    if (!Number.isFinite(r) || r < 0 || r > 5) return 'Invalid rating. Enter a number from 0 to 5.';
  }
  if (b.isbn && !/^[0-9Xx-]{10,17}$/.test(String(b.isbn).trim())) return 'Invalid ISBN. Use 10 or 13 digits.';
  if (b.cover_url && !/^(https?:\/\/\S+|\/covers\/[\w.-]+)$/.test(String(b.cover_url).trim()) || String(b.cover_url || '').length > 500)
    return 'Invalid cover image. Use a web link (http/https) or /covers/filename.jpg.';
  if (b.description && String(b.description).length > 2000) return 'Description is too long (max 2000 characters).';
  if (b.supplier_id !== undefined && b.supplier_id !== null && b.supplier_id !== '') {
    if (!(await col('suppliers').findOne({ supplier_id: Number(b.supplier_id) }, NOID))) return 'Invalid supplier.';
  }
  return null;
}

const optText = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim());
const optRating = (v) => (v === undefined || v === null || v === '' ? null : Number(v));

router.get('/', requireLogin, async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const category = String(req.query.category ?? '').trim();
  if (q.length > 100 || category.length > 100) return res.status(400).json({ error: 'Invalid search query.' });

  const filter = {};
  if (q) {
    const like = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ book_id: like }, { title: like }, { author: like }, { category: like }];
  }
  if (category) filter.category = new RegExp('^' + escapeRegex(category) + '$', 'i');

  const found = await col('books').find(filter, NOID).toArray();
  const suppliers = new Map((await col('suppliers').find({}, NOID).toArray()).map((s) => [s.supplier_id, s.name]));
  const books = found
    .map((b) => ({ ...b, supplier_name: suppliers.get(b.supplier_id) ?? null }))
    .sort((x, y) => x.title.localeCompare(y.title, undefined, { sensitivity: 'base' }));
  res.json({ books, count: books.length, message: books.length ? undefined : 'No book found.' });
});

router.get('/categories', requireLogin, async (req, res) => {
  const categories = (await col('books').distinct('category')).sort((x, y) => x.localeCompare(y, undefined, { sensitivity: 'base' }));
  res.json({ categories });
});

router.get('/suppliers', requireAdmin, async (req, res) => {
  const suppliers = await col('suppliers').find({}, NOID).toArray();
  suppliers.forEach((s) => delete s.name_lower);
  suppliers.sort((x, y) => x.name.localeCompare(y.name));
  res.json({ suppliers });
});

router.post('/', requireAdmin, async (req, res) => {
  const b = req.body;
  const id = String(b.book_id || '').trim().toUpperCase();
  if (!id) return res.status(400).json({ error: 'Missing required field: book_id.' });
  if (!ID_RE.test(id)) return res.status(400).json({ error: 'Invalid book ID. Use letters, numbers, - or _ (max 20).' });
  const err = await validateBook(b, false);
  if (err) return res.status(400).json({ error: err });
  if (await col('books').findOne({ book_id: id }, NOID)) return res.status(409).json({ error: 'Book ID already exists.' });

  try {
    await col('books').insertOne({
      book_id: id, title: b.title.trim(), author: b.author.trim(), publisher: b.publisher.trim(), category: b.category.trim(),
      price: Number(b.price), stock_count: Number(b.stock_count), supplier_id: supplierValue(b.supplier_id),
      isbn: optText(b.isbn), description: optText(b.description), rating: optRating(b.rating), cover_url: optText(b.cover_url)
    });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'Book ID already exists.' });
    throw e;
  }
  if (Number(b.stock_count) > 0) await logStock(id, Number(b.stock_count), 'initial');
  res.status(201).json({ message: 'Book successfully added.', book_id: id });
});

router.put('/:id', requireAdmin, async (req, res) => {
  const id = req.params.id.toUpperCase();
  const old = await col('books').findOne({ book_id: id }, NOID);
  if (!old) return res.status(404).json({ error: 'Book not found.' });
  const err = await validateBook(req.body, true);
  if (err) return res.status(400).json({ error: err });

  const n = { ...old };
  for (const f of ['title', 'author', 'publisher', 'category']) if (req.body[f] !== undefined) n[f] = String(req.body[f]).trim();
  if (req.body.price !== undefined) n.price = Number(req.body.price);
  if (req.body.stock_count !== undefined) n.stock_count = Number(req.body.stock_count);
  if (req.body.isbn !== undefined) n.isbn = optText(req.body.isbn);
  if (req.body.description !== undefined) n.description = optText(req.body.description);
  if (req.body.cover_url !== undefined) n.cover_url = optText(req.body.cover_url);
  if (req.body.rating !== undefined) n.rating = optRating(req.body.rating);
  if (req.body.supplier_id !== undefined) n.supplier_id = supplierValue(req.body.supplier_id);

  await col('books').updateOne({ book_id: id }, { $set: n });
  if (n.stock_count !== old.stock_count) await logStock(id, n.stock_count - old.stock_count, 'admin_update');
  res.json({ message: 'Book details updated successfully.' });
});

router.delete('/:id', requireAdmin, async (req, res) => {
  const id = req.params.id.toUpperCase();
  const removed = await col('books').deleteOne({ book_id: id });
  if (!removed.deletedCount) return res.status(404).json({ error: 'Invalid book ID. Book not found.' });
  await col('cart_items').deleteMany({ book_id: id });
  await col('restock_requests').deleteMany({ book_id: id });
  res.json({ message: 'Book successfully removed.' });
});

module.exports = router;
