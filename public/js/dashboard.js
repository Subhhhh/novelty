const money = (n) => '₹' + n.toFixed(2);

const LINKS = [
  { title: 'Manage Books', desc: 'Add, update or remove books.', href: 'admin-books.html' },
  { title: 'Inventory', desc: 'Stock levels and supplier restock.', href: 'inventory.html' },
  { title: 'All Orders', desc: 'Every purchase, receipts and payments.', href: 'admin-orders.html' },
  { title: 'Return Requests', desc: 'Approve or reject customer returns.', href: 'returns.html' },
  { title: 'Suppliers', desc: 'The suppliers you restock from.', href: 'suppliers.html' }
];

function statCard(label, value, sub, href, alert) {
  const a = el('a', 'stat-card stat-link' + (alert ? ' alert' : ''));
  a.href = href;
  a.append(el('span', 'stat-label', label), el('span', 'stat-value', String(value)), el('span', 'small muted', sub));
  return a;
}

function renderStats(s) {
  const box = document.getElementById('stats');
  box.innerHTML = '';
  box.append(
    statCard('Orders today', s.orders_today, 'placed since midnight', 'admin-orders.html'),
    statCard('Sales today', money(s.sales_today), 'paid orders, after refunds', 'admin-orders.html'),
    statCard('Awaiting payment', s.awaiting_payment.count, s.awaiting_payment.count ? money(s.awaiting_payment.amount) + ' to collect' : 'nothing pending', 'admin-orders.html', s.awaiting_payment.count > 0),
    statCard('Return requests', s.returns_waiting, s.returns_waiting ? 'waiting for you' : 'none waiting', 'returns.html', s.returns_waiting > 0),
    statCard('Low stock', s.low_stock + s.out_of_stock, `${s.out_of_stock} out of stock`, 'inventory.html', s.low_stock + s.out_of_stock > 0)
  );
}

function sectionTitle(text, count) {
  const h = el('h4', 'attn-title');
  h.append(text + ' ', el('span', 'attn-count', String(count)));
  return h;
}

function renderAttention(s, reload) {
  const box = document.getElementById('attention');
  box.innerHTML = '';
  if (!s.awaiting_orders.length && !s.waiting_returns.length) {
    box.appendChild(el('p', 'muted', 'All clear. No unpaid counter orders and no return requests waiting.'));
    return;
  }

  if (s.awaiting_orders.length) {
    box.appendChild(sectionTitle('Awaiting payment at the counter', s.awaiting_payment.count));
    s.awaiting_orders.forEach((o) => {
      const row = el('div', 'attn-row');
      const text = el('div');
      text.append(el('strong', '', o.receipt_no || '#' + o.order_id), el('span', 'small muted', `  ${o.customer_name} · order #${o.order_id}`), el('div', 'small', money(o.total_amount) + ' to collect'));
      const actions = el('div', 'row-actions');
      const paid = el('button', 'btn', 'Mark paid');
      paid.type = 'button';
      const cancel = el('button', 'btn btn-grey', 'Cancel');
      cancel.type = 'button';
      const run = async (action, confirmText) => {
        if (confirmText && !(await confirmDialog(confirmText, { title: 'Cancel order', okText: 'Cancel order', cancelText: 'Keep order', danger: true }))) return;
        paid.disabled = cancel.disabled = true;
        try {
          const r = await api(`/api/orders/${o.order_id}/${action}`, 'POST');
          showMessage(r.message, 'success');
          reload();
        } catch (err) {
          showMessage(err.message, 'error');
          paid.disabled = cancel.disabled = false;
        }
      };
      paid.addEventListener('click', () => run('mark-paid'));
      cancel.addEventListener('click', () => run('cancel', `Cancel order #${o.order_id}? The books go back to stock.`));
      actions.append(paid, cancel);
      row.append(text, actions);
      box.appendChild(row);
    });
    if (s.awaiting_payment.count > s.awaiting_orders.length) {
      const more = el('a', 'small', `See all ${s.awaiting_payment.count} in All Orders`);
      more.href = 'admin-orders.html';
      box.appendChild(more);
    }
  }

  if (s.waiting_returns.length) {
    box.appendChild(sectionTitle('Return requests', s.returns_waiting));
    s.waiting_returns.forEach((r) => {
      const row = el('div', 'attn-row');
      const text = el('div');
      text.append(
        el('strong', '', `Order #${r.order_id}`), el('span', 'small muted', `  ${r.customer_name}`),
        el('div', 'small', r.items.map((i) => `${i.quantity} × ${i.title}`).join(', ') + ' · refund ' + money(r.refund_amount))
      );
      const review = el('a', 'btn btn-grey btn-link', 'Review');
      review.href = 'returns.html';
      row.append(text, review);
      box.appendChild(row);
    });
  }
}

function renderLowStock(s) {
  const box = document.getElementById('lowStock');
  box.innerHTML = '';
  if (!s.low_books.length) {
    box.appendChild(el('p', 'muted', 'Every book has enough stock.'));
    return;
  }
  s.low_books.forEach((b) => {
    const row = el('div', 'attn-row');
    const text = el('div');
    text.append(el('strong', '', b.title), el('div', 'small muted', b.supplier_name ? 'Supplier: ' + b.supplier_name : 'No supplier assigned'));
    const right = el('div', 'low-right');
    right.appendChild(el('span', 'pill ' + (b.stock_count === 0 ? 'pill-cancel' : 'pill-low'), b.stock_count === 0 ? 'Out of stock' : b.stock_count + ' left'));
    if (b.pending_requests) right.appendChild(el('span', 'small muted', 'Restock requested'));
    row.append(text, right);
    box.appendChild(row);
  });
  const all = el('a', 'small', s.low_stock + s.out_of_stock > s.low_books.length ? `See all ${s.low_stock + s.out_of_stock} in Inventory` : 'Open Inventory to request a restock');
  all.href = 'inventory.html';
  box.appendChild(all);
}

async function load() {
  const s = await api('/api/admin/summary');
  renderStats(s);
  renderAttention(s, load);
  renderLowStock(s);
  refreshAdminBadges();
}

(async () => {
  const user = await requireAuth();
  if (!user) return;
  if (user.role !== 'admin') { window.location.href = homePage(user); return; }
  renderNavbar(user);
  document.getElementById('welcome').textContent = `Welcome back, ${user.name}`;
  document.getElementById('today').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const links = document.getElementById('links');
  LINKS.forEach((l) => {
    const a = el('a', 'quick-link');
    a.href = l.href;
    a.append(el('strong', '', l.title), el('span', 'small muted', l.desc));
    links.appendChild(a);
  });
  try { await load(); } catch (err) { showMessage(err.message, 'error'); }
})();
