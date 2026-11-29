# Database Schema

The app uses **MongoDB** (a free MongoDB Atlas cluster in the cloud, or any MongoDB you run yourself). The connection string and database name come from the `.env` file. The first time the app starts it creates the collections and indexes and loads the sample data (`db/seedMongo.js`). `npm run reset-data` wipes the database and loads the sample data again.

MongoDB stores **documents** in **collections** instead of rows in tables. Each document is tagged with whose it is (for example `customer_id` on an order), so every customer's data lives in the same collection and the API only returns the logged-in customer's own documents. The `_id` that MongoDB adds to every document is never sent to the pages.

Numbers such as `user_id`, `order_id` or the receipt number are handed out in order by the `counters` collection, so the pages show the same numbers as before (order 1, 2, 3 and receipts RCT-00001, RCT-00002).

## How the collections map to the project document's data dictionary

| Data dictionary entry | Fields in the document | Implemented as | Notes |
|---|---|---|---|
| **Customer/Admin Master** | User_ID, Name, Role, Password, Contact_Info | `users` | Contact_Info is split into `email` and `phone`. Passwords are stored as bcrypt hashes, never as plain text. |
| **Book Master** | Book_ID, Title, Author, Price, Stock_Count (+ Supplier_ID) | `books` | Also stores publisher, category, ISBN, description, rating and cover image. |
| **Purchase Master** | Transaction_ID, Customer_ID, Book_ID, Date, Total_Amount | `orders` | One order document holds the books bought (`items`), the transaction (`payment.transaction_id`) and the receipt (`receipt`). |
| Bill details / receipt generated | Receipt_ID, Date, Items, Total, Payment_Status | `orders.receipt` (+ `items`, `payment`) | The receipt page shows these together. |
| Book supply request | Book_ID, Requested_Quantity | `restock_requests` (status `requested`) | |
| Book provided | Book_ID, Delivered_Quantity, Invoice_No | `restock_requests` (status `delivered`) | Delivery fills `delivered_qty`, `invoice_no`, `delivered_at`. |
| Inventory update (sold / returned / restocked) | Book ID, quantity | `inventory_log` + `books.stock_count` + `returns` | Every stock change is logged with a reason, and sales and returns carry the order and receipt number. |

Collections not in the original dictionary, added for the extra features: `suppliers`, `cart_items` (cart), `return_requests` (customer return requests waiting for admin approval), `returns` (the ledger of approved returns), `counters` (numbering) and `sessions` (logins, managed by the session library).

## Collections

### users
| Field | Type | Notes |
|---|---|---|
| user_id | number | Unique, from the counter |
| name | string | Required |
| email | string | Required, unique, stored in lower case |
| phone | string | Required (10 digits, checked by the API) |
| password_hash | string | Required (bcrypt) |
| role | string | `customer` or `admin` |
| created_at | string | UTC time |

### suppliers
| Field | Type | Notes |
|---|---|---|
| supplier_id | number | Unique |
| name | string | Required, max 80 characters |
| name_lower | string | Lower-case copy of the name; a unique index on it keeps names unique ignoring upper/lower case |
| contact | string or null | Optional (phone or email, max 120 characters) |

A supplier cannot be deleted while books or restock requests still use it.

### books
| Field | Type | Notes |
|---|---|---|
| book_id | string | Unique, entered by the admin, e.g. `B001` |
| title, author, publisher, category | string | Required |
| price | number | Required, >= 0 |
| stock_count | number | Required, whole number >= 0 |
| supplier_id | number or null | The supplier's `supplier_id`; the API checks that it exists |
| isbn | string or null | Optional |
| description | string or null | Optional (max 2000 characters, checked by the API) |
| rating | number or null | Optional, 0 to 5 |
| cover_url | string or null | A web link or `/covers/<file>`; empty means a generated cover |

### cart_items
| Field | Type | Notes |
|---|---|---|
| user_id | number | The customer who owns the line |
| book_id | string | The book; removed when the book is deleted |
| quantity | number | Whole number >= 1 |

A unique index on `user_id` + `book_id` gives each customer one line per book.

### orders
One document per order. It is never deleted, so it is the sales history.

| Field | Type | Notes |
|---|---|---|
| order_id | number | Unique, from the counter |
| customer_id | number | The customer's `user_id` |
| order_date | string | UTC time |
| total_amount | number | Required |
| status | string | `awaiting_payment` (Pay at counter, not paid yet), `paid`, `failed`, `cancelled` (Pay at counter order cancelled by the admin), `partially_returned` or `returned` |
| items | array | Each: `book_id`, `title`, `quantity`, `unit_price`. Title and price are copied from the book at purchase time |
| payment | object | `transaction_id` (format `TXN-YYYYMMDD-NNNN`), `method` (`Card`, `UPI` or `Pay at counter`), `amount`, `status` (`success`, `failed`, `pending` or `cancelled`), `paid_at` |
| receipt | object or null | `receipt_id` (shown as `RCT-00001`) and `generated_at`. For Pay at counter it is created when the order is placed, so the customer has the number before paying. Failed orders have none |

### return_requests
A customer's request to return items from one order. Nothing changes in stock or money until the admin approves it.

| Field | Type | Notes |
|---|---|---|
| request_id | number | Unique |
| order_id | number | The order |
| status | string | `requested` (waiting for the admin), `approved`, `rejected` or `cancelled` (withdrawn by the customer) |
| reason | string or null | Customer's reason, optional |
| admin_note | string or null | The admin's reason when rejecting (required for a rejection, max 200 characters) |
| requested_at, decided_at | string | UTC times |
| refund_amount | number | Worked out when the request is made, recorded when approved |
| items | array | Each: `book_id`, `quantity` |

The API allows only one waiting (`requested`) request per order. After a rejection or cancellation the customer can send a new one.

### returns
Ledger of returns that were **approved**. One document per book per approved request.

| Field | Type | Notes |
|---|---|---|
| return_id | number | Unique |
| order_id | number | The order |
| book_id | string | The book |
| quantity | number | Whole number >= 1 |
| reason | string or null | Optional |
| returned_at | string | UTC time |

### restock_requests
| Field | Type | Notes |
|---|---|---|
| request_id | number | Unique |
| book_id | string | The book; removed when the book is deleted |
| supplier_id | number | The supplier |
| requested_qty | number | Whole number >= 1 |
| status | string | `requested` or `delivered` |
| delivered_qty, invoice_no | number, string | Filled when delivered |
| requested_at, delivered_at | string | UTC times |

### inventory_log
| Field | Type | Notes |
|---|---|---|
| log_id | number | Unique |
| book_id | string | The book (kept even if the book is later deleted) |
| change_qty | number | Negative = stock went down, positive = stock went up |
| reason | string | `initial`, `sold`, `returned`, `cancelled` (stock given back when an unpaid Pay at counter order is cancelled), `restocked` or `admin_update` |
| order_id, receipt_no | number, string or null | Filled for sales, returns and cancellations so the log reads "sold 2, RCT-00001" |
| logged_at | string | UTC time |

### counters
One document per sequence (`users`, `suppliers`, `orders`, `receipts`, `return_requests`, `returns`, `restock_requests`, `inventory_log`, and one per day for transaction numbers). The `seq` field is increased by one each time a new number is needed.

## Design notes

- **Returns need approval.** The customer creates a `return_requests` document (status `requested`). When the admin approves it, the request is marked approved first (so a double click cannot approve it twice), then rows are written to `returns`, stock goes back up (logged as `returned`) and the order becomes `partially_returned` or `returned`. A rejection stores the admin's reason and changes nothing else.
- **Orders hold everything about a purchase in one document.** Items, payment and receipt are saved together in a single insert, so an order can never exist half-written.
- **Order items copy the title and price.** If the admin later changes a price or deletes a book, old orders and receipts still show what the customer actually bought and paid.
- **Stock is changed with conditional updates.** Checkout reduces each book's stock only if enough copies are left; if any book fails, the stock already taken is put back and the order is not created. This stops two customers buying the last copy.
- **Admin actions "claim" the record first.** Mark paid, Cancel order, Approve/Reject return and Record delivery only act on a record that is still in its waiting status, so repeating a click does nothing twice.
- **Pay at counter reserves stock immediately.** The books are deducted when the order is placed (logged as `sold`); cancelling the order adds them back (logged as `cancelled`).
- **Card details are never stored.** Only the payment method, amount, status and transaction ID are kept.
- **Sessions are stored in MongoDB**, so a restart of the server does not log everyone out.
- **All times are stored in UTC** and shown in the viewer's local time by the pages.
