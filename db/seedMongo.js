const bcrypt = require('bcryptjs');
const { col, nextId, nowStamp, createIndexes, getDb } = require('./mongo');

const suppliers = [
  ['Prime Book Distributors', 'prime@suppliers.com'],
  ["Reader's Wholesale", 'orders@readerswholesale.com'],
  ['Campus Publications Supply', 'sales@campuspub.com']
];

const books = [
  ['B001', 'Clean Code', 'Robert C. Martin', 'Prentice Hall', 'Programming', 2499, 15, 1],
  ['B002', 'The Pragmatic Programmer', 'Andrew Hunt', 'Addison-Wesley', 'Programming', 2799, 10, 1],
  ['B003', 'Introduction to Algorithms', 'Thomas H. Cormen', 'MIT Press', 'Computer Science', 3999, 8, 2],
  ['B004', 'Database System Concepts', 'Abraham Silberschatz', 'McGraw Hill', 'Computer Science', 1899, 12, 2],
  ['B005', 'Operating System Concepts', 'Abraham Silberschatz', 'Wiley', 'Computer Science', 1799, 9, 3],
  ['B006', 'Let Us C', 'Yashavant Kanetkar', 'BPB Publications', 'Programming', 399, 40, 3],
  ['B007', 'Wings of Fire', 'A.P.J. Abdul Kalam', 'Universities Press', 'Biography', 350, 30, 1],
  ['B008', 'The Alchemist', 'Paulo Coelho', 'HarperCollins', 'Fiction', 299, 25, 1],
  ['B009', 'Atomic Habits', 'James Clear', 'Penguin', 'Self-Help', 499, 20, 2],
  ['B010', 'Rich Dad Poor Dad', 'Robert Kiyosaki', 'Plata Publishing', 'Finance', 399, 18, 2],
  ['B011', 'The Guide', 'R.K. Narayan', 'Indian Thought', 'Fiction', 275, 14, 3],
  ['B012', 'A Brief History of Time', 'Stephen Hawking', 'Bantam', 'Science', 450, 3, 3],
  ['B013', 'Engineering Mathematics', 'B.S. Grewal', 'Khanna Publishers', 'Education', 650, 22, 3],
  ['B014', 'Python Crash Course', 'Eric Matthes', 'No Starch Press', 'Programming', 1599, 11, 1],
  ['B015', 'Discrete Mathematics', 'Kenneth Rosen', 'McGraw Hill', 'Education', 1250, 0, 2]
];

const details = {
  B001: ['9780132350884', 4.4, 'A handbook of agile software craftsmanship. Robert C. Martin shows how to write readable, maintainable code, with practical advice on naming, functions, comments, formatting and refactoring, backed by case studies.'],
  B002: ['9780135957059', 4.3, 'Practical, career-spanning advice for software developers on writing flexible, adaptable code. Covers taking responsibility, avoiding duplication, testing, debugging and building a pragmatic mindset.'],
  B003: ['9780262046305', 4.3, 'The standard university textbook on algorithms. Presents a broad range of algorithms and data structures, including sorting, graphs, dynamic programming and greedy methods, with rigorous analysis and pseudocode.'],
  B004: ['9780078022159', 4.0, 'A widely used textbook on the fundamentals of databases: the relational model, SQL, database design, transactions, storage and query processing, and concurrency control.'],
  B005: [null, 4.1, "Known as the 'dinosaur book', it explains how operating systems work: processes, threads, CPU scheduling, synchronization, memory management, file systems and security."],
  B006: [null, 4.2, 'A beginner-friendly introduction to the C programming language and a long-time favourite among students in India, covering fundamentals, pointers, functions, arrays and file handling.'],
  B007: [null, 4.6, "The autobiography of A.P.J. Abdul Kalam, tracing his journey from Rameswaram to becoming one of India's foremost scientists and a leader of its space and missile programmes."],
  B008: ['9780062315007', 4.0, 'A fable about Santiago, an Andalusian shepherd boy who travels from Spain to the Egyptian pyramids in search of treasure, learning to follow his dreams along the way.'],
  B009: ['9780735211292', 4.7, 'A practical guide to building good habits and breaking bad ones through small changes that compound over time, with a simple framework of cue, craving, response and reward.'],
  B010: ['9781612680194', 4.2, "Robert Kiyosaki contrasts the money lessons of his two 'dads', and argues for financial education, building assets and making money work for you."],
  B011: [null, 4.1, 'R.K. Narayan\'s novel about Raju, a tourist guide in the fictional town of Malgudi who, after leaving prison, is mistaken for a holy man.'],
  B012: ['9780553380163', 4.4, 'Stephen Hawking explains cosmology for general readers: the Big Bang, black holes, the nature of space and time, and the search for a unified theory of physics.'],
  B013: [null, 4.0, 'A standard text for engineering students covering calculus, differential equations, linear algebra, Fourier series, complex analysis and numerical methods.'],
  B014: ['9781718502703', 4.5, 'A hands-on introduction to Python. Teaches the fundamentals, then guides you through three projects: a 2D game, a data visualization and a simple web app.'],
  B015: [null, 4.1, 'A standard text on discrete mathematics and its applications to computer science: logic, proofs, sets, graph theory, combinatorics and algorithms.']
};

async function seedIfEmpty() {
  await createIndexes();
  if (await col('users').countDocuments() > 0) return false;

  const hash = (p) => bcrypt.hashSync(p, 10);
  const created = nowStamp();

  for (const [name, email, phone, password, role] of [
    ['Store Admin', 'admin@novelty.com', '9000000001', 'admin123', 'admin'],
    ['Demo Customer', 'customer@novelty.com', '9000000002', 'customer123', 'customer']
  ]) {
    await col('users').insertOne({
      user_id: await nextId('users'), name, email, phone, password_hash: hash(password), role, created_at: created
    });
  }

  const supplierIds = [];
  for (const [name, contact] of suppliers) {
    const supplier_id = await nextId('suppliers');
    supplierIds.push(supplier_id);
    await col('suppliers').insertOne({ supplier_id, name, name_lower: name.toLowerCase(), contact });
  }

  for (const [book_id, title, author, publisher, category, price, stock_count, supplierNo] of books) {
    const [isbn, rating, description] = details[book_id] || [null, null, null];
    await col('books').insertOne({
      book_id, title, author, publisher, category, price, stock_count,
      supplier_id: supplierIds[supplierNo - 1], isbn, description, rating, cover_url: null
    });
    if (stock_count > 0) {
      await col('inventory_log').insertOne({
        log_id: await nextId('inventory_log'), book_id, change_qty: stock_count, reason: 'initial', logged_at: created
      });
    }
  }
  return true;
}

async function resetAndSeed() {
  const db = getDb();
  for (const c of await db.listCollections().toArray()) await db.collection(c.name).drop();
  return seedIfEmpty();
}

module.exports = { seedIfEmpty, resetAndSeed };
