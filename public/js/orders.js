const money = (n) => '₹' + n.toFixed(2);

const STATUS = {
  paid: ['Completed', 'pill-done'],
  pending: ['Pending', 'pill-pending'],
  awaiting_payment: ['Awaiting payment', 'pill-wait'],
  cancelled: ['Cancelled', 'pill-cancel'],
  failed: ['Payment failed', 'pill-cancel'],
  partially_returned: ['Partly returned', 'pill-proc'],
  returned: ['Returned', 'pill-cancel']
};

function returnNote(o) {
  const r = o.return_request;
  if (!r) return null;
  const what = r.items.map((i) => `${i.quantity} × ${i.title}`).join(', ');
  const box = el('div', 'return-note return-' + r.status);
  if (r.status === 'requested') {
    box.append(el('strong', '', 'Return requested'), el('span', '', `  ${what}. Refund of ${money(r.refund_amount)} once the store approves it.`));
  } else if (r.status === 'approved') {
    box.append(el('strong', '', 'Return approved'), el('span', '', `  ${what}. Refund of ${money(r.refund_amount)} issued.`));
  } else if (r.status === 'rejected') {
    box.append(el('strong', '', 'Return request rejected'), el('span', '', `  ${what}.`), el('p', 'small', 'Reason: ' + (r.admin_note || 'No reason given') + (/[.!?]$/.test(r.admin_note || '') ? '' : '.') + ' You can send a new request.'));
  }
  return box;
}

function orderCard(o) {
  const card = el('article', 'card order-card');
  const head = el('div', 'order-head');
  const left = el('div');
  left.append(el('h3', '', 'Order #' + o.order_id), el('p', 'muted small', formatDate(o.order_date)));
  const [label, cls] = STATUS[o.status] || [o.status, 'pill-pending'];
  head.append(left, el('span', 'pill ' + cls, label));
  card.appendChild(head);

  const ul = el('ul', 'order-lines');
  o.items.forEach((i) => {
    const li = el('li', '', `${i.title} × ${i.quantity}  —  ${money(i.line_total)}`);
    if (i.returned_qty > 0) li.appendChild(el('span', 'returned-tag', `${i.returned_qty} returned`));
    ul.appendChild(li);
  });
  card.appendChild(ul);
  const note = returnNote(o);
  if (note) card.appendChild(note);

  const foot = el('div', 'order-foot');
  const info = el('div');
  info.append(el('strong', '', 'Total ' + money(o.total_amount)));
  if (o.payment) info.append(el('span', 'small muted', `  ·  ${o.payment.method}  ·  ${o.payment.transaction_id}`));
  if (o.status === 'awaiting_payment' && o.receipt) {
    info.append(el('p', 'small order-note', `Pay ${money(o.total_amount)} at the counter. Receipt no. ${o.receipt.receipt_no}`));
  }
  foot.appendChild(info);
  const actions = el('div', 'order-actions');
  foot.appendChild(actions);
  if (o.receipt && o.status !== 'cancelled') {
    const awaiting = o.status === 'awaiting_payment';
    const a = el('a', 'btn btn-link btn-small-link', awaiting ? 'View pay-at-counter slip' : 'View receipt');
    a.href = 'receipt.html?id=' + o.order_id;
    actions.appendChild(a);
  }
  const canReturn = ['paid', 'partially_returned'].includes(o.status) && o.items.some((i) => i.returnable_qty > 0);
  card.appendChild(foot);
  if (o.return_pending) {
    const wait = el('button', 'btn btn-waiting btn-small-link', 'Awaiting return response');
    wait.type = 'button';
    wait.disabled = true;
    const cancel = el('button', 'btn btn-grey btn-small-link', 'Cancel request');
    cancel.type = 'button';
    cancel.addEventListener('click', async () => {
      cancel.disabled = true;
      showMessage('');
      try {
        const r = await api('/api/orders/' + o.order_id + '/return/cancel', 'POST');
        card.replaceWith(orderCard(r.order));
      } catch (err) {
        showMessage(err.message, 'error');
        cancel.disabled = false;
      }
    });
    actions.append(wait, cancel);
  } else if (canReturn) {
    const btn = el('button', 'btn btn-grey btn-small-link', 'Return items');
    btn.type = 'button';
    actions.appendChild(btn);
    const panel = returnPanel(o, card);
    panel.style.display = 'none';
    card.appendChild(panel);
    btn.addEventListener('click', () => {
      panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    });
  }
  return card;
}

function returnPanel(o, card) {
  const panel = el('div', 'return-panel');
  panel.appendChild(el('h4', '', 'Select items to return'));
  panel.appendChild(el('p', 'small muted', 'The store reviews your request. The refund is issued once it is approved.'));
  const pickers = [];
  o.items.filter((i) => i.returnable_qty > 0).forEach((i) => {
    const row = el('div', 'return-row');
    row.appendChild(el('span', '', `${i.title}  (can return up to ${i.returnable_qty})`));
    const q = quantitySelector({ value: 0, min: 0, max: i.returnable_qty });
    pickers.push({ book_id: i.book_id, q });
    row.appendChild(q.node);
    panel.appendChild(row);
  });
  const reason = el('input');
  reason.type = 'text';
  reason.maxLength = 200;
  reason.placeholder = 'Reason (optional) e.g. damaged, wrong book';
  panel.appendChild(reason);
  const msg = el('p', 'inline-msg');
  const submit = el('button', 'btn', 'Send return request');
  submit.type = 'button';
  submit.addEventListener('click', async () => {
    showMessage('');
    msg.textContent = '';
    submit.disabled = true;
    try {
      const r = await api('/api/orders/' + o.order_id + '/return', 'POST', {
        items: pickers.map((p) => ({ book_id: p.book_id, quantity: p.q.get() })),
        reason: reason.value
      });
      card.replaceWith(orderCard(r.order));
    } catch (err) {
      msg.textContent = err.message;
      msg.className = 'inline-msg bad';
      submit.disabled = false;
    }
  });
  panel.append(submit, msg);
  return panel;
}

(async () => {
  const user = await requireAuth('customer');
  if (!user) return;
  renderNavbar(user);
  try {
    const { orders } = await api('/api/orders');
    document.getElementById('empty').style.display = orders.length ? 'none' : 'block';
    const box = document.getElementById('orders');
    orders.forEach((o) => box.appendChild(orderCard(o)));
  } catch (err) {
    showMessage(err.message, 'error');
  }
})();
