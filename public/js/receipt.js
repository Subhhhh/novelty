const money = (n) => '₹' + n.toFixed(2);

(async () => {
  const user = await requireAuth();
  if (!user) return;
  renderNavbar(user);
  if (user.role === 'admin') {
    const back = document.getElementById('backLink');
    back.href = 'dashboard.html';
    back.textContent = '← Dashboard';
  }
  const id = new URLSearchParams(location.search).get('id');
  try {
    const { order } = await api('/api/orders/' + encodeURIComponent(id));
    if (order.status === 'cancelled') {
      showMessage('This order was cancelled, so there is no receipt for it.', 'error');
      return;
    }
    if (!order.receipt) {
      showMessage('No receipt for this order because the payment was not completed.', 'error');
      return;
    }
    const awaiting = order.status === 'awaiting_payment';
    document.getElementById('rNo').textContent = order.receipt.receipt_no;
    document.getElementById('rDate').textContent = formatDate(order.receipt.generated_at);
    const facts = document.getElementById('rFacts');
    const add = (k, v) => facts.append(el('dt', '', k), el('dd', '', v));
    add('Order no.', '#' + order.order_id);
    add('Customer', `${order.customer_name} (${order.customer_email})`);
    add('Transaction ID', order.payment.transaction_id);
    add('Payment method', order.payment.method);
    add('Payment status', awaiting ? 'Awaiting payment' : 'Successful');
    const tbody = document.getElementById('rLines');
    order.items.forEach((i) => {
      const tr = document.createElement('tr');
      [i.title, i.quantity, money(i.unit_price), money(i.line_total)].forEach((v) => tr.appendChild(el('td', '', String(v))));
      tbody.appendChild(tr);
    });
    document.getElementById('rTotal').textContent = money(order.total_amount);
    if (awaiting) {
      document.getElementById('rKind').textContent = 'Pay at counter slip';
      document.getElementById('rTotalLabel').textContent = 'Amount to pay';
      document.getElementById('rFoot').textContent = 'Your books are reserved. Show this receipt number at the counter and pay the amount above. This slip is not a payment receipt; the receipt is issued once the store marks the order as paid.';
    }
    document.getElementById('receipt').style.display = 'block';
    document.getElementById('actions').style.display = 'flex';
    document.title = (awaiting ? 'Slip ' : 'Receipt ') + order.receipt.receipt_no;
  } catch (err) {
    showMessage(err.message, 'error');
  }
})();

document.getElementById('printBtn').addEventListener('click', () => window.print());
