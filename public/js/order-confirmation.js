const money = (n) => '₹' + n.toFixed(2);

(async () => {
  const user = await requireAuth('customer');
  if (!user) return;
  renderNavbar(user);
  const id = new URLSearchParams(location.search).get('id');
  try {
    const { order } = await api('/api/orders/' + encodeURIComponent(id));
    const awaiting = order.status === 'awaiting_payment';
    const paid = order.status === 'paid';
    const badge = document.getElementById('statusBadge');
    badge.textContent = awaiting ? 'Awaiting payment' : paid ? 'Order placed' : 'Payment failed';
    badge.className = 'badge ' + (paid ? 'badge-ok' : 'badge-low');
    document.getElementById('title').textContent = awaiting ? 'Order placed. Pay at the counter.' : paid ? 'Thank you for your order!' : 'This order was not completed';
    document.getElementById('subtitle').textContent = `Order #${order.order_id} · ${formatDate(order.order_date)}`;
    if (awaiting && order.receipt) {
      document.getElementById('slipNo').textContent = order.receipt.receipt_no;
      document.getElementById('slipAmount').textContent = money(order.total_amount);
      document.getElementById('slipBox').style.display = 'flex';
      document.getElementById('totalLabel').textContent = 'Total to pay';
    }
    const tbody = document.getElementById('lines');
    order.items.forEach((i) => {
      const tr = document.createElement('tr');
      [i.title, i.quantity, money(i.unit_price), money(i.line_total)].forEach((v) => tr.appendChild(el('td', '', String(v))));
      tbody.appendChild(tr);
    });
    document.getElementById('total').textContent = money(order.total_amount);
    const facts = document.getElementById('facts');
    const add = (k, v) => { facts.append(el('dt', '', k), el('dd', '', v)); };
    add('Transaction ID', order.payment.transaction_id);
    add('Payment method', order.payment.method);
    add('Payment status', { success: 'Successful', pending: 'Awaiting payment', failed: 'Failed', cancelled: 'Cancelled' }[order.payment.status] || order.payment.status);
    add('Customer', `${order.customer_name} (${order.customer_email})`);
    if (order.receipt) {
      const a = el('a', 'btn btn-link', awaiting ? 'View pay-at-counter slip' : 'View receipt');
      a.href = 'receipt.html?id=' + order.order_id;
      document.querySelector('.confirm-actions').prepend(a);
    }
    document.getElementById('orderCard').style.display = 'block';
  } catch (err) {
    showMessage(err.message, 'error');
  }
})();
