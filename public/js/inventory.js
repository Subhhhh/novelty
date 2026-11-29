const LEVELS = { ok: ['In stock', 'pill-done'], low: ['Low stock', 'pill-low'], out: ['Out of stock', 'pill-low'] };
const REASONS = { sold: 'Sold', restocked: 'Supplier delivery', returned: 'Customer return', cancelled: 'Order cancelled', admin_update: 'Admin edit', initial: 'Opening stock' };

function td(tr, content, cls) {
  const c = document.createElement('td');
  if (cls) c.className = cls;
  if (content instanceof Node) c.appendChild(content); else c.textContent = content;
  tr.appendChild(c);
  return c;
}
const pill = (text, cls) => el('span', 'pill ' + cls, text);
function emptyRow(tbody, cols, text) {
  const tr = document.createElement('tr');
  td(tr, text).colSpan = cols;
  tbody.appendChild(tr);
}
function stat(label, value, alert) {
  const c = el('div', 'stat-card' + (alert ? ' alert' : ''));
  c.append(el('div', 'stat-value', String(value)), el('div', 'label-sm', label));
  return c;
}

async function loadStock() {
  const { books, summary } = await api('/api/inventory');
  const stats = document.getElementById('stats');
  stats.innerHTML = '';
  stats.append(stat('Book titles', summary.total_books), stat('Units in stock', summary.total_units), stat('Low stock', summary.low, summary.low > 0), stat('Out of stock', summary.out, summary.out > 0));

  const tbody = document.querySelector('#stockTable tbody');
  tbody.innerHTML = '';
  books.forEach((b) => {
    const tr = document.createElement('tr');
    td(tr, b.book_id); td(tr, b.title); td(tr, b.supplier_name || '— none —');
    td(tr, b.stock_count, 'num');
    td(tr, pill(...LEVELS[b.level]));
    if (!b.supplier_id) {
      td(tr, 'Assign a supplier first', 'muted-cell');
    } else if (b.pending_requests) {
      td(tr, pill('Request pending', 'pill-proc'));
    } else {
      const wrap = el('div', 'restock-form');
      const qty = el('input');
      qty.type = 'number'; qty.min = 1; qty.step = 1; qty.placeholder = 'Qty'; qty.setAttribute('aria-label', 'Restock quantity for ' + b.title);
      const btn = el('button', 'btn btn-small btn-blue', 'Request');
      btn.type = 'button';
      btn.addEventListener('click', async () => {
        showMessage('');
        try {
          const r = await api('/api/inventory/restock', 'POST', { book_id: b.book_id, quantity: qty.value });
          showMessage(r.message, 'success');
          loadAll();
        } catch (err) { showMessage(err.message, 'error'); }
      });
      wrap.append(qty, btn);
      td(tr, wrap);
    }
    tbody.appendChild(tr);
  });
}

async function loadRequests() {
  const { requests } = await api('/api/inventory/restock');
  const tbody = document.querySelector('#reqTable tbody');
  tbody.innerHTML = '';
  if (!requests.length) return emptyRow(tbody, 7, 'No restock requests yet.');
  requests.forEach((r) => {
    const tr = document.createElement('tr');
    td(tr, r.request_id); td(tr, `${r.title} (${r.book_id})`); td(tr, r.supplier_name);
    td(tr, r.requested_qty, 'num'); td(tr, formatDate(r.requested_at));
    if (r.status === 'requested') {
      td(tr, pill('Awaiting delivery', 'pill-pending'));
      const wrap = el('div', 'restock-form');
      const qty = el('input'); qty.type = 'number'; qty.min = 1; qty.step = 1; qty.value = r.requested_qty; qty.setAttribute('aria-label', 'Delivered quantity');
      const inv = el('input'); inv.type = 'text'; inv.placeholder = 'Invoice no.'; inv.maxLength = 40; inv.setAttribute('aria-label', 'Invoice number');
      const btn = el('button', 'btn btn-small btn-blue', 'Mark delivered');
      btn.type = 'button';
      btn.addEventListener('click', async () => {
        showMessage('');
        try {
          const res = await api(`/api/inventory/restock/${r.request_id}/deliver`, 'POST', { delivered_qty: qty.value, invoice_no: inv.value });
          showMessage(res.message, 'success');
          loadAll();
        } catch (err) { showMessage(err.message, 'error'); }
      });
      wrap.append(qty, inv, btn);
      td(tr, wrap);
    } else {
      td(tr, pill('Delivered', 'pill-done'));
      td(tr, `${r.delivered_qty} received · ${r.invoice_no} · ${formatDate(r.delivered_at)}`);
    }
    tbody.appendChild(tr);
  });
}

async function loadLog() {
  const { log } = await api('/api/inventory/log');
  const tbody = document.querySelector('#logTable tbody');
  tbody.innerHTML = '';
  if (!log.length) return emptyRow(tbody, 5, 'No stock changes yet.');
  log.forEach((l) => {
    const tr = document.createElement('tr');
    td(tr, formatDate(l.logged_at));
    td(tr, l.title ? `${l.title} (${l.book_id})` : `${l.book_id} (removed)`);
    td(tr, (l.change_qty > 0 ? '+' : '') + l.change_qty, 'num ' + (l.change_qty > 0 ? 'plus' : 'minus'));
    td(tr, REASONS[l.reason] || l.reason);
    td(tr, l.receipt_no || '-');
    tbody.appendChild(tr);
  });
}

function loadAll() {
  return Promise.all([loadStock(), loadRequests(), loadLog()]).catch((err) => showMessage(err.message, 'error'));
}

(async () => {
  const user = await requireAuth('admin');
  if (!user) return;
  renderNavbar(user);
  loadAll();
})();
