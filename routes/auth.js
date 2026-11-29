const express = require('express');
const bcrypt = require('bcryptjs');
const { col, nextId, nowStamp, NOID } = require('../db/mongo');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\d{10}$/;

const publicUser = (u) => ({ user_id: u.user_id, name: u.name, email: u.email, phone: u.phone, role: u.role });

router.post('/register', async (req, res) => {
  const name = (req.body.name || '').trim();
  const email = (req.body.email || '').trim().toLowerCase();
  const phone = (req.body.phone || '').trim();
  const password = req.body.password || '';

  if (!name || !email || !phone || !password) {
    return res.status(400).json({ error: 'Name, email, phone number and password are required.' });
  }
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Invalid email address.' });
  if (!PHONE_RE.test(phone)) return res.status(400).json({ error: 'Phone number must be 10 digits.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });

  if (await col('users').findOne({ email }, NOID)) {
    return res.status(409).json({ error: 'Email already registered.' });
  }

  const user = {
    user_id: await nextId('users'), name, email, phone,
    password_hash: bcrypt.hashSync(password, 10), role: 'customer', created_at: nowStamp()
  };
  try {
    await col('users').insertOne({ ...user });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Email already registered.' });
    throw err;
  }
  req.session.user = publicUser(user);
  res.status(201).json({ message: 'Registration successful.', user: req.session.user });
});

router.post('/login', async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const password = req.body.password || '';

  if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });

  const user = await col('users').findOne({ email }, NOID);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  req.session.user = publicUser(user);
  res.json({ message: 'Login successful.', user: req.session.user });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ message: 'Logged out.' }));
});

router.get('/me', requireLogin, (req, res) => {
  res.json({ user: req.session.user });
});

router.put('/profile', requireLogin, async (req, res) => {
  const name = (req.body.name || '').trim();
  const phone = (req.body.phone || '').trim();
  if (!name || !phone) return res.status(400).json({ error: 'Name and phone number are required.' });
  if (name.length > 60) return res.status(400).json({ error: 'Name must be 60 characters or fewer.' });
  if (!PHONE_RE.test(phone)) return res.status(400).json({ error: 'Phone number must be 10 digits.' });

  await col('users').updateOne({ user_id: req.session.user.user_id }, { $set: { name, phone } });
  const user = await col('users').findOne({ user_id: req.session.user.user_id }, NOID);
  req.session.user = publicUser(user);
  res.json({ message: 'Profile updated.', user: req.session.user });
});

router.put('/password', requireLogin, async (req, res) => {
  const current = req.body.current_password || '';
  const next = req.body.new_password || '';
  if (!current || !next) return res.status(400).json({ error: 'Current password and new password are required.' });
  if (next.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters.' });

  const user = await col('users').findOne({ user_id: req.session.user.user_id }, NOID);
  if (!bcrypt.compareSync(current, user.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }
  if (current === next) return res.status(400).json({ error: 'New password must be different from the current one.' });

  await col('users').updateOne({ user_id: user.user_id }, { $set: { password_hash: bcrypt.hashSync(next, 10) } });
  res.json({ message: 'Password changed.' });
});

module.exports = router;
