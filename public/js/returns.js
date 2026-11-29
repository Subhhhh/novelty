const money = (n) => '₹' + n.toFixed(2);
const TABS = [
  { key: 'requested', label: 'Waiting', empty: 'No return requests are waiting.' },
  { key: 'approved', label: 'Approved', empty: 'No approved returns yet.' },
  { key: 'rejected', label: 'Rejected', empty: 'No rejected returns.' },
  { key: '', label: 'All', empty: 'No return requests yet.' }
];
const STATUS = {
  requested: ['Waiting', 'pill-wait'], approved: ['Approved', 'pill-done'],
  rejected: ['Rejected', 'pill-cancel'], cancelled: ['Cancelled by customer', 'pill-pending']
};
let activeTab = 'requested';
let waiting = 0;

function renderTabs() {
  const box = document.getElementById('tabs');
  box.innerHTML = '';
  TABS.forEach((t) => {
    const b = el('button', 'chip' + (t.key === activeTab ? ' active' : ''), t.label + (t.key === 'requested' ? ` (${waiting})` : ''));
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(t.key === activeTab));
    b.addEventListener('click', () => { activeTab = t.key; load(); });
    box.appendChild(b);
  });
}

function requestCard(r) {
  const card = el('article', 'card return-card');
  const head = el('div', 'order-head');
  const left = el('div');
  left.append(
    el('h3', '', `Request #${r.request_id}`),
    el('p', 'muted small', `Order #${r.order_id} · ${r.customer_name} (${r.customer_email}) · sent ${formatDate(r.requested_at)}`)
  );
  const [label, cls] = STATUS[r.status] || [r.status, 'pill-pending'];
  head.append(left, el('span', 'pill ' + cls, label));
  card.appendChild(head);

  const ul = el('ul', 'order-lines');
  r.items.forEach((i) => ul.appendChild(el('li', '', `${i.title} × ${i.quantity}  —  ${money(i.unit_price * i.quantity)}`)));
  card.appendChild(ul);

  const facts = el('div', 'small');
  facts.append(el('p', '', 'Customer reason: ' + (r.reason || 'none given')));
  if (r.status === 'rejected') facts.append(el('p', '', 'Rejected because: ' + (r.admin_note || '-')));
  if (r.decided_at && r.status !== 'requested') facts.append(el('p', 'muted', `Decided ${formatDate(r.decided_at)}`));
  card.appendChild(facts);

  const foot = el('div', 'order-foot');
  foot.appendChild(el('strong', '', 'Refund ' + money(r.refund_amount)));
  const actions = el('div', 'order-actions');
  foot.appendChild(actions);
  card.appendChild(foot);

  if (r.status === 'requested') {
    const approve = el('button', 'btn', 'Approve');
    approve.type = 'button';
    const reject = el('button', 'btn btn-grey', 'Reject');
    reject.type = 'button';
    actions.append(approve, reject);

    const panel = el('div', 'return-panel reject-panel');
    panel.hidden = true;
    const note = el('input');
    note.type = 'text';
    note.maxLength = 200;
    note.placeholder = 'Reason for rejecting (the customer will see this)';
    note.setAttribute('aria-label', 'Reason for rejecting');
    const msg = el('p', 'inline-msg bad');
    const confirmBtn = el('button', 'btn', 'Confirm rejection');
    confirmBtn.type = 'button';
    const back = el('button', 'btn btn-grey', 'Back');
    back.type = 'button';
    const row = el('div', 'form-actions');
    row.append(confirmBtn, back);
    panel.append(note, msg, row);
    card.appendChild(panel);

    note.addEventListener('input', () => { msg.textContent = ''; });
    const busy = (on) => [approve, reject, confirmBtn, back].forEach((b) => (b.disabled = on));
    const decide = async (path, body, errTarget) => {
      busy(true);
      try {
        const res = await api(`/api/returns/${r.request_id}/${path}`, 'POST', body);
        showMessage(res.message, 'success');
        await load(true);
        refreshAdminBadges();
      } catch (err) {
        errTarget(err.message);
        busy(false);
      }
    };
    approve.addEventListener('click', async () => {
      if (!(await confirmDialog(`${money(r.refund_amount)} will be refunded and the books go back into stock.`, { title: 'Approve this return?', okText: 'Approve', cancelText: 'Cancel' }))) return;
      showMessage('');
      decide('approve', {}, (m) => showMessage(m, 'error'));
    });
    reject.addEventListener('click', () => { panel.hidden = false; note.focus(); });
    back.addEventListener('click', () => { panel.hidden = true; msg.textContent = ''; });
    confirmBtn.addEventListener('click', () => {
      msg.textContent = '';
      if (!note.value.trim()) { msg.textContent = 'Please give a short reason for rejecting.'; note.focus(); return; }
      showMessage('');
      decide('reject', { note: note.value }, (m) => { msg.textContent = m; });
    });
  }
  return card;
}

async function load(keepMessage) {
  if (!keepMessage) showMessage('');
  const { requests, waiting: w } = await api('/api/returns' + (activeTab ? '?status=' + activeTab : ''));
  waiting = w;
  renderTabs();
  const box = document.getElementById('requests');
  box.innerHTML = '';
  requests.forEach((r) => box.appendChild(requestCard(r)));
  const empty = document.getElementById('empty');
  empty.textContent = (TABS.find((t) => t.key === activeTab) || TABS[0]).empty;
  empty.style.display = requests.length ? 'none' : 'block';
}

(async () => {
  const user = await requireAuth('admin');
  if (!user) return;
  renderNavbar(user);
  try { await load(); } catch (err) { showMessage(err.message, 'error'); }
})();
