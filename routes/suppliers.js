const express = require('express');
const { col, nextId, NOID } = require('../db/mongo');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireAdmin);

async function readSupplier(body, ignoreId) {
  const name = String(body.name ?? '').trim();
  const contact = String(body.contact ?? '').trim();
  if (!name) return { error: 'Supplier name is required.' };
  if (name.length > 80) return { error: 'Supplier name must be 80 characters or fewer.' };
  if (contact.length > 120) return { error: 'Contact must be 120 characters or fewer.' };
  const same = await col('suppliers').findOne({ name_lower: name.toLowerCase() }, NOID);
  if (same && same.supplier_id !== ignoreId) return { error: 'A supplier with this name already exists.', status: 409 };
  return { name, contact: contact || null };
}

router.get('/', async (req, res) => {
  const list = await col('suppliers').find({}, NOID).toArray();
  const suppliers = [];
  for (const s of list) {
    suppliers.push({
      supplier_id: s.supplier_id,
      name: s.name,
      contact: s.contact,
      book_count: await col('books').countDocuments({ supplier_id: s.supplier_id }),
      request_count: await col('restock_requests').countDocuments({ supplier_id: s.supplier_id })
    });
  }
  suppliers.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  res.json({ suppliers });
});

router.post('/', async (req, res) => {
  const s = await readSupplier(req.body);
  if (s.error) return res.status(s.status || 400).json({ error: s.error });
  const supplier_id = await nextId('suppliers');
  try {
    await col('suppliers').insertOne({ supplier_id, name: s.name, name_lower: s.name.toLowerCase(), contact: s.contact });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'A supplier with this name already exists.' });
    throw err;
  }
  res.status(201).json({ message: `Supplier "${s.name}" added.`, supplier: { supplier_id, name: s.name, contact: s.contact } });
});

router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!(await col('suppliers').findOne({ supplier_id: id }, NOID))) return res.status(404).json({ error: 'Supplier not found.' });
  const s = await readSupplier(req.body, id);
  if (s.error) return res.status(s.status || 400).json({ error: s.error });
  try {
    await col('suppliers').updateOne({ supplier_id: id }, { $set: { name: s.name, name_lower: s.name.toLowerCase(), contact: s.contact } });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'A supplier with this name already exists.' });
    throw err;
  }
  res.json({ message: 'Supplier updated.' });
});

router.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const sup = await col('suppliers').findOne({ supplier_id: id }, NOID);
  if (!sup) return res.status(404).json({ error: 'Supplier not found.' });
  const books = await col('books').countDocuments({ supplier_id: id });
  if (books) return res.status(409).json({ error: `Cannot delete "${sup.name}": ${books} book${books === 1 ? ' uses' : 's use'} this supplier. Change their supplier first.` });
  const reqs = await col('restock_requests').countDocuments({ supplier_id: id });
  if (reqs) return res.status(409).json({ error: `Cannot delete "${sup.name}": it has ${reqs} restock request${reqs === 1 ? '' : 's'} on record.` });
  await col('suppliers').deleteOne({ supplier_id: id });
  res.json({ message: `Supplier "${sup.name}" deleted.` });
});

module.exports = router;
