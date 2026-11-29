const { MongoClient } = require('mongodb');

let client = null;
let database = null;

async function connect(uri, dbName = 'novelty') {
  client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  database = client.db(dbName);
  await database.command({ ping: 1 });
  return database;
}

function getDb() {
  if (!database) throw new Error('Database is not connected yet.');
  return database;
}

function getClient() {
  if (!client) throw new Error('Database is not connected yet.');
  return client;
}

function col(name) {
  return getDb().collection(name);
}

async function close() {
  if (client) await client.close();
  client = null;
  database = null;
}

async function nextId(name) {
  const doc = await col('counters').findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' }
  );
  return doc.seq;
}

function nowStamp(date = new Date()) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

async function createIndexes() {
  await col('users').createIndex({ user_id: 1 }, { unique: true });
  await col('users').createIndex({ email: 1 }, { unique: true });
  await col('suppliers').createIndex({ supplier_id: 1 }, { unique: true });
  await col('suppliers').createIndex({ name_lower: 1 }, { unique: true });
  await col('books').createIndex({ book_id: 1 }, { unique: true });
  await col('books').createIndex({ category: 1 });
  await col('cart_items').createIndex({ user_id: 1, book_id: 1 }, { unique: true });
  await col('orders').createIndex({ order_id: 1 }, { unique: true });
  await col('orders').createIndex({ customer_id: 1 });
  await col('orders').createIndex({ 'receipt.receipt_id': 1 });
  await col('return_requests').createIndex({ request_id: 1 }, { unique: true });
  await col('return_requests').createIndex({ order_id: 1 });
  await col('returns').createIndex({ return_id: 1 }, { unique: true });
  await col('restock_requests').createIndex({ request_id: 1 }, { unique: true });
  await col('inventory_log').createIndex({ log_id: 1 }, { unique: true });
  await col('inventory_log').createIndex({ book_id: 1 });
}

const NOID = { projection: { _id: 0 } };

async function logStock(book_id, change_qty, reason, extra = {}) {
  await col('inventory_log').insertOne({
    log_id: await nextId('inventory_log'), book_id, change_qty, reason, logged_at: nowStamp(),
    order_id: extra.order_id ?? null, receipt_no: extra.receipt_no ?? null
  });
}

const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

module.exports = { NOID, logStock, escapeRegex, connect, getDb, getClient, col, close, nextId, nowStamp, createIndexes };
