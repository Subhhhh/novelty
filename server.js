require('dotenv').config({ quiet: true });
const express = require('express');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const path = require('path');

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;
const mongo = require('./db/mongo');
const { seedIfEmpty } = require('./db/seedMongo');

async function start() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is missing. Create a .env file (copy .env.example) and paste your MongoDB connection string in it.');
    process.exit(1);
  }

  try {
    await mongo.connect(uri, process.env.MONGODB_DB || 'novelty');
  } catch (err) {
    console.error('Could not connect to MongoDB: ' + err.message);
    console.error('Check the connection string in .env, the database user and password, and Network Access in Atlas.');
    process.exit(1);
  }

  if (await seedIfEmpty()) console.log('Sample data loaded into MongoDB.');

  const secret = process.env.SESSION_SECRET;
  if (!secret) console.warn('SESSION_SECRET is not set in .env. Using a default, which is fine only on your own computer.');

  app.use(
    session({
      secret: secret || 'novelty-local-development-secret',
      resave: false,
      saveUninitialized: false,
      store: MongoStore.create({ client: mongo.getClient(), dbName: process.env.MONGODB_DB || 'novelty', collectionName: 'sessions', ttl: 60 * 60 * 2, autoRemove: 'interval', autoRemoveInterval: 10 }),
      cookie: { maxAge: 1000 * 60 * 60 * 2, sameSite: 'lax', secure: 'auto' }
    })
  );

  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', app: 'NOVELTY' });
  });

  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/books', require('./routes/books'));
  app.use('/api/cart', require('./routes/cart'));
  app.use('/api/orders', require('./routes/orders'));
  app.use('/api/inventory', require('./routes/inventory'));
  app.use('/api/suppliers', require('./routes/suppliers'));
  app.use('/api/returns', require('./routes/returns'));
  app.use('/api/admin', require('./routes/admin'));

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return next(err);
    res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
  });

  app.listen(PORT, () => {
    console.log(`NOVELTY running at http://localhost:${PORT}`);
  });
}

start();
