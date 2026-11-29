const express = require('express');
const { col, NOID } = require('../db/mongo');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

router.use(requireLogin, (req, res, next) => {
  if (req.session.user.role !== 'customer') return res.status(403).json({ error: 'Only customers can use the cart.' });
  next();
});

function parseQty(v) {
  const q = Number(v);
  return Number.isInteger(q) && q >= 1 ? q : null;
}

async function getCart(userId) {
  const lines = await col('cart_items').find({ user_id: userId }, NOID).toArray();
  const books = await col('books').find({ book_id: { $in: lines.map((l) => l.book_id) } }, NOID).toArray();
  const byId = new Map(books.map((b) => [b.book_id, b]));
  const items = lines
    .filter((l) => byId.has(l.book_id))
    .map((l) => {
      const b = byId.get(l.book_id);
      return {
        book_id: l.book_id, quantity: l.quantity, title: b.title, author: b.author, price: b.price,
        stock_count: b.stock_count, cover_url: b.cover_url, category: b.category,
        line_total: Math.round(b.price * l.quantity * 100) / 100,
        problem: b.stock_count === 0 ? 'Out of stock' : l.quantity > b.stock_count ? `Only ${b.stock_count} in stock` : null
      };
    })
    .sort((x, y) => x.title.localeCompare(y.title, undefined, { sensitivity: 'base' }));
  const total = Math.round(items.reduce((t, i) => t + i.line_total, 0) * 100) / 100;
  const count = items.reduce((n, i) => n + i.quantity, 0);
  return { items, total, count, has_problem: items.some((i) => i.problem) };
}

router.get('/', async (req, res) => {
  res.json(await getCart(req.session.user.user_id));
});

router.post('/', async (req, res) => {
  const uid = req.session.user.user_id;
  const bookId = String(req.body.book_id || '').trim().toUpperCase();
  const qty = parseQty(req.body.quantity ?? 1);
  if (!bookId) return res.status(400).json({ error: 'Invalid book details: book ID is required.' });
  if (!qty) return res.status(400).json({ error: 'Quantity must be a whole number of at least 1.' });

  const book = await col('books').findOne({ book_id: bookId }, NOID);
  if (!book) return res.status(404).json({ error: 'No book found.' });
  if (book.stock_count === 0) return res.status(400).json({ error: `"${book.title}" is out of stock.` });

  const inCart = (await col('cart_items').findOne({ user_id: uid, book_id: bookId }, NOID))?.quantity || 0;
  if (inCart + qty > book.stock_count) {
    const room = book.stock_count - inCart;
    return res.status(400).json({
      error: room > 0
        ? `Only ${book.stock_count} in stock. You already have ${inCart} in your cart, so you can add ${room} more.`
        : `Only ${book.stock_count} in stock and all of them are already in your cart.`
    });
  }
  await col('cart_items').updateOne({ user_id: uid, book_id: bookId }, { $inc: { quantity: qty } }, { upsert: true });
  res.status(201).json({ message: `"${book.title}" added to your cart.`, ...(await getCart(uid)) });
});

router.put('/:book_id', async (req, res) => {
  const uid = req.session.user.user_id;
  const bookId = req.params.book_id.toUpperCase();
  const qty = parseQty(req.body.quantity);
  if (!qty) return res.status(400).json({ error: 'Quantity must be a whole number of at least 1.' });

  if (!(await col('cart_items').findOne({ user_id: uid, book_id: bookId }, NOID)))
    return res.status(404).json({ error: 'That book is not in your cart.' });
  const book = await col('books').findOne({ book_id: bookId }, NOID);
  if (!book) return res.status(404).json({ error: 'That book is not in your cart.' });
  if (qty > book.stock_count) return res.status(400).json({ error: `Only ${book.stock_count} in stock.` });

  await col('cart_items').updateOne({ user_id: uid, book_id: bookId }, { $set: { quantity: qty } });
  res.json({ message: 'Cart updated.', ...(await getCart(uid)) });
});

router.delete('/:book_id', async (req, res) => {
  const uid = req.session.user.user_id;
  const info = await col('cart_items').deleteOne({ user_id: uid, book_id: req.params.book_id.toUpperCase() });
  if (!info.deletedCount) return res.status(404).json({ error: 'That book is not in your cart.' });
  res.json({ message: 'Book removed from cart.', ...(await getCart(uid)) });
});

router.delete('/', async (req, res) => {
  await col('cart_items').deleteMany({ user_id: req.session.user.user_id });
  res.json({ message: 'Cart cleared.', ...(await getCart(req.session.user.user_id)) });
});

module.exports = router;
