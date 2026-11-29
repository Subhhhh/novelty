const money = (n) => '₹' + n.toFixed(2);
const STATUS = {
  paid: ['Completed', 'pill-done'], pending: ['Pending', 'pill-pending'], failed: ['Payment failed', 'pill-cancel'],
  awaiting_payment: ['Awaiting payment', 'pill-wait'], cancelled: ['Cancelled', 'pill-cancel'],
  partially_returned: ['Partly returned', 'pill-proc'], returned: ['Returned', 'pill-cancel']
};
let orders = [];

async function act(o, action) {
  if (action === 'cancel' && !(await confirmDialog(`Cancel order #${o.order_id}? The books go back to stock.`, { title: 'Cancel order', okText: 'Cancel order', cancelText: 'Keep order', danger: true }))) return;
  showMessage('');
  try {
    const r = await api(`/api/orders/${o.order_id}/${action}`, 'POST');
    orders[orders.indexOf(o)] = r.order;
    render();
    showMessage(r.message, 'success');
    refreshAdminBadges();
  } catch (err) {
    showMessage(err.message, 'error');
  }
}

function render() {
  const q = document.getElementById('orderSearch').value.trim().toLowerCase();
  const status = document.getElementById('statusFilter').value;
  const tbody = document.querySelector('#ordersTable tbody');
  tbody.innerHTML = '';
  const shown = orders.filter((o) => {
    if (status && o.status !== status) return false;
    if (!q) return true;
    const hay = [o.receipt && o.receipt.receipt_no, '#' + o.order_id, o.order_id, o.customer_name, o.customer_email].join(' ').toLowerCase();
    return hay.includes(q);
  });
  if (!shown.length) {
    const tr = document.createElement('tr');
    const c = document.createElement('td');
    c.colSpan = 8; c.textContent = orders.length ? 'No orders match.' : 'No orders yet.';
    tr.appendChild(c); tbody.appendChild(tr);
    return;
  }
  shown.forEach((o) => {
    const tr = document.createElement('tr');
    const add = (v, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; if (v instanceof Node) c.appendChild(v); else c.textContent = v; tr.appendChild(c); };
    const two = (top, bottom) => { const d = el('div'); d.append(el('div', '', top), el('div', 'small muted', bottom)); return d; };
    add(two('#' + o.order_id, formatDate(o.order_date)), 'nowrap');
    add(two(o.customer_name, o.customer_email));
    add(o.items.map((i) => `${i.title} × ${i.quantity}`).join(', '), 'wrap');
    add(money(o.total_amount), 'num');
    add(o.payment ? two(o.payment.method, o.payment.transaction_id) : '—');
    const [label, cls] = STATUS[o.status] || [o.status, 'pill-pending'];
    const statusCell = el('div');
    statusCell.appendChild(el('span', 'pill ' + cls, label));
    if (o.return_pending) {
      const link = el('a', 'small', 'Return requested');
      link.href = 'returns.html';
      link.style.display = 'block';
      statusCell.appendChild(link);
    }
    add(statusCell);
    if (o.receipt) { const a = el('a', '', o.receipt.receipt_no); a.href = 'receipt.html?id=' + o.order_id; add(a, 'nowrap'); } else add('—');
    if (o.status === 'awaiting_payment') {
      const box = el('div', 'row-actions');
      const paid = el('button', 'btn', 'Mark paid');
      paid.type = 'button';
      paid.addEventListener('click', () => act(o, 'mark-paid'));
      const cancel = el('button', 'btn btn-grey', 'Cancel');
      cancel.type = 'button';
      cancel.addEventListener('click', () => act(o, 'cancel'));
      box.append(paid, cancel);
      add(box);
    } else add('—');
    tbody.appendChild(tr);
  });
}

(async () => {
  const user = await requireAuth('admin');
  if (!user) return;
  renderNavbar(user);
  document.getElementById('orderSearch').addEventListener('input', render);
  document.getElementById('statusFilter').addEventListener('change', render);
  try {
    orders = (await api('/api/orders/all')).orders;
    render();
  } catch (err) { showMessage(err.message, 'error'); }
})();
