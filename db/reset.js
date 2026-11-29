require('dotenv').config({ quiet: true });
const mongo = require('./mongo');
const { resetAndSeed } = require('./seedMongo');

(async () => {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is missing in .env');
    process.exit(1);
  }
  await mongo.connect(process.env.MONGODB_URI, process.env.MONGODB_DB || 'novelty');
  await resetAndSeed();
  await mongo.close();
  console.log('All data was reset to the sample data.');
  console.log('Admin    -> admin@novelty.com    / admin123');
  console.log('Customer -> customer@novelty.com / customer123');
})().catch((err) => {
  console.error('Reset failed: ' + err.message);
  process.exit(1);
});
