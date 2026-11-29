# NOVELTY: Online Bookstore Management System

A full-stack web application for a bookstore. Customers can register, search and buy books (cart, simulated payment or pay at the counter, printable receipt, return requests). Admins manage books and suppliers, track inventory, approve or reject returns and request restocks from suppliers.

## Features

**Customer / Admin accounts**
- Register and log in (passwords hashed; sessions)
- The app opens on Sign up the first time; after login customers land on Browse and the admin lands on the dashboard
- Account page: change name, phone number and password (the password change asks for the current password)
- Profile circle in the top bar (first letter of the name) with Account and Logout

**Admin dashboard**
- Today at a glance: orders today, sales today (after refunds), orders awaiting payment, return requests waiting, low-stock books
- A "Needs attention" list: Mark paid / Cancel counter orders right from the dashboard and jump to waiting return requests
- Top bar links to Books, Inventory, Orders, Returns and Suppliers, with live badges for orders awaiting payment and returns waiting

**Book management (admin)**
- Add, update and remove books (ID, title, author, publisher, category, price, quantity, supplier, ISBN, rating, description, cover image link)
- Category is a dropdown of the existing categories, with a "New category..." option
- Supplier is a dropdown too, with "+ New supplier" to add one without leaving the form
- Validation with clear errors: invalid or duplicate book ID, missing fields, book not found, invalid price/quantity

**Suppliers (admin)**
- Suppliers page to add, edit and delete suppliers (name and contact). A supplier that still has books or restock requests cannot be deleted

**Book search and browsing (customer)**
- Search by title, author, book ID or category; filter by category (the result count only shows while searching)
- Cover images get a dark gradient at the top and bottom so the title, author and rating stay readable on any photo
- Book cards with star rating, stock status and a details popup
- Add to cart turns into a quantity control (− / +) with a Remove from cart button, on the cards and in the popup

**Purchase**
- Cart with quantity limits based on stock
- Checkout with simulated payment: Card, UPI or Pay at counter
- Pay at counter: the order is placed at once with a receipt number and the status "Awaiting payment"; the books are reserved. The customer pays at the counter and the admin marks the order paid (or cancels it, which puts the books back in stock)
- Digital receipt that can be printed or saved as PDF (before payment, Pay at counter orders show a "Pay at counter slip" with the same number)
- Order history with receipts
- Returns: the customer sends a return request; the button then shows "Awaiting return response" (greyed out) and the request can be cancelled. Stock and refund change only when the admin approves. If it is rejected, the customer sees the admin's reason and can send a new request

**Inventory**
- Stock updates automatically on sales, returns and supplier deliveries, with a log of every change
- Low-stock and out-of-stock alerts
- Supplier restock: request copies, then record the delivery with quantity and invoice number
- Return Requests page for the admin: tabs Waiting / Approved / Rejected / All, Approve, or Reject with a required reason
- Admin view of all orders, with search by receipt number and Mark paid / Cancel for Pay at counter orders

## Tech stack

| Part | Technology |
|---|---|
| Backend | Node.js, Express 5 |
| Database | MongoDB (MongoDB Atlas free cluster), official `mongodb` driver |
| Auth | express-session (sessions stored in MongoDB with connect-mongo), bcryptjs |
| Frontend | Plain HTML, CSS and JavaScript (no frameworks) |

## Requirements

- **Node.js 20 or newer** (the LTS version from https://nodejs.org is recommended). Check with `node -v`.
- **A MongoDB database.** The easiest is a free MongoDB Atlas cluster (steps below).
- Internet is needed to install the packages and to reach Atlas.


## How to run

```bash
# 1. open a terminal in the project folder, then install the packages (first time only)
npm install

# 2. create your settings file: copy .env.example to a new file named .env
#    then open .env and fill in the three lines (see below)

# 3. start the app
npm start

# 4. open in your browser
http://localhost:3000
```

The collections, indexes and sample data are created automatically the first time you start the app.

To reset all data back to the sample data: `npm run reset-data` (stop the server first).

You can also create new customer accounts from the Sign up page.

## Demo payment rules

No real payment is made and card details are never stored.

- **Card:** any 16-digit number, a future expiry (MM/YY) and a 3-digit CVV are accepted. A card number **ending in 0000 is declined** (to demonstrate a failed payment).
- **UPI:** any ID like `name@bank` is accepted. An ID **starting with `fail`** is declined.
- **Pay at counter:** no details needed. The order is saved as "Awaiting payment" with a receipt number (RCT-xxxxx) and the books are reserved. Log in as admin, open **All Orders**, search the receipt number and click **Mark paid** (or **Cancel**).
- A failed payment is recorded as a failed order, stock is not reduced and the cart is kept.

## Sample data

15 books across several categories, 3 suppliers, and the two demo accounts above. Book B015 has no stock and B012 has low stock so you can see those alerts. Ratings and prices are sample values; the admin can edit any book detail from **Manage Books**.

## Changing a book's cover

On **Manage Books**, add or edit a book and fill the **Cover image** field with either a web link to an image (https://...) or `/covers/yourfile.jpg` after copying the file into the `public/covers/` folder. Leave it empty for the generated cover.

## Project structure

```
server.js              App entry point (Express setup and routes)
package.json
.env                   .env file
db/
  mongo.js             MongoDB connection, numbering counters, indexes, stock log helper
  seedMongo.js         Sample data loaded on first start
  reset.js             `npm run reset-data`: wipe and reload the sample data
  orderHelpers.js      Loads an order with its items, payment and return request
middleware/auth.js     Login and admin checks
routes/
  auth.js              Register, login, logout, change profile and password
  books.js             Search, add, update, delete books
  cart.js              Cart
  orders.js            Checkout, payment, orders, return requests (customer side)
  inventory.js         Stock, restock requests, stock log
  suppliers.js         Suppliers (admin)
  returns.js           Return requests: list, approve, reject (admin)
  admin.js             Dashboard summary numbers (admin)
public/                Frontend pages
  css/style.css        All styling
  js/                  One script per page + common.js (shared helpers)
  fonts/               Bundled fonts
  covers/              Optional local cover images
docs/
  schema.md            Collections, fields and mapping to the data dictionary
```

## API overview

All responses are JSON. Errors look like `{ "error": "message" }`.

| Method and path | Who | Purpose |
|---|---|---|
| POST `/api/auth/register`, `/login`, `/logout` · GET `/api/auth/me` | Everyone | Accounts |
| PUT `/api/auth/profile` (name, phone) · PUT `/api/auth/password` | Logged in | Account settings |
| GET `/api/books?q=&category=` · GET `/api/books/categories` | Logged in | Browse and search |
| POST `/api/books` · PUT/DELETE `/api/books/:id` · GET `/api/books/suppliers` | Admin | Manage books |
| GET `/api/cart` · POST `/api/cart` · PUT/DELETE `/api/cart/:book_id` · DELETE `/api/cart` | Customer | Cart |
| POST `/api/orders/checkout` | Customer | Place order and pay |
| GET `/api/orders` · GET `/api/orders/:id` | Customer (own) | Order history, receipt data |
| POST `/api/orders/:id/return` · POST `/api/orders/:id/return/cancel` | Customer | Send a return request, or cancel a waiting one |
| GET `/api/orders/all` | Admin | All orders |
| POST `/api/orders/:id/mark-paid` · POST `/api/orders/:id/cancel` | Admin | Settle or cancel a Pay at counter order |
| GET `/api/suppliers` · POST · PUT/DELETE `/api/suppliers/:id` | Admin | Suppliers |
| GET `/api/returns?status=` · POST `/api/returns/:id/approve` · POST `/api/returns/:id/reject` (note required) | Admin | Review return requests |
| GET `/api/admin/summary` | Admin | Dashboard numbers and lists |
| GET `/api/inventory` · `/log` · `/restock` | Admin | Stock overview, log, restock requests |
| POST `/api/inventory/restock` · POST `/api/inventory/restock/:id/deliver` | Admin | Request and receive stock |

## Troubleshooting

- **"MONGODB_URI is missing":** you have not created the `.env` file, or it is not in the project folder next to `package.json`.
- **"Could not connect to MongoDB":** check the username and password in the connection string, that special characters in the password are URL-encoded, and that Atlas Network Access has `0.0.0.0/0`. It can take a minute after you add it.
- **Port 3000 is already in use:** start on another port. macOS/Linux: `PORT=4000 npm start`. Windows PowerShell: `$env:PORT=4000; npm start`. Windows cmd: `set PORT=4000 && npm start`.
- **Want a clean start:** stop the server and run `npm run reset-data`.
- **Logged out unexpectedly:** sessions last 2 hours of inactivity. They are stored in MongoDB, so restarting the server does not log you out.

## Deploying

The data lives in Atlas, not on the computer or host that runs the app, so it is safe when the app restarts or moves to another computer.

1. Push the project to GitHub (without `node_modules` and `.env`).
2. On a host such as Render or Railway, create a **Web Service** from the repository. Build command: `npm install`. Start command: `npm start`.
3. In the host's **Environment variables** settings add `MONGODB_URI`, `MONGODB_DB` and `SESSION_SECRET` with the same values as your `.env`. Do not set `PORT`; the host sets it.
4. Make sure Atlas Network Access allows `0.0.0.0/0`.