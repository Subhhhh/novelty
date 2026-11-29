const money = (n) => '₹' + n.toFixed(2);
let total = 0;

function selectedMethod() {
  return document.querySelector('input[name=payment_method]:checked').value;
}

function updateMethod() {
  const m = selectedMethod();
  document.getElementById('cardFields').style.display = m === 'Card' ? 'block' : 'none';
  document.getElementById('upiFields').style.display = m === 'UPI' ? 'block' : 'none';
  document.getElementById('counterNote').style.display = m === 'Pay at counter' ? 'block' : 'none';
  document.getElementById('payBtn').textContent = m === 'Pay at counter' ? `Place order · ${money(total)}` : `Pay ${money(total)}`;
  document.querySelectorAll('.pay-option').forEach((o) => o.classList.toggle('active', o.querySelector('input').checked));
}

document.getElementById('card_number').addEventListener('input', (e) => {
  e.target.value = e.target.value.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');
});
document.getElementById('expiry').addEventListener('input', (e) => {
  let v = e.target.value.replace(/\D/g, '').slice(0, 4);
  if (v.length > 2) v = v.slice(0, 2) + '/' + v.slice(2);
  e.target.value = v;
});
document.getElementById('cvv').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 3); });
document.querySelectorAll('input[name=payment_method]').forEach((r) => r.addEventListener('change', () => { showMessage(''); updateMethod(); }));

document.getElementById('payForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  showMessage('');
  const btn = document.getElementById('payBtn');
  btn.disabled = true;
  const body = {
    payment_method: selectedMethod(),
    card_number: document.getElementById('card_number').value,
    expiry: document.getElementById('expiry').value,
    cvv: document.getElementById('cvv').value,
    upi_id: document.getElementById('upi_id').value
  };
  try {
    const r = await api('/api/orders/checkout', 'POST', body);
    window.location.href = 'order-confirmation.html?id=' + r.order.order_id;
  } catch (err) {
    showMessage(err.status === 402 ? err.message + ' Your cart is unchanged.' : err.message, 'error');
    btn.disabled = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
});

(async () => {
  const user = await requireAuth('customer');
  if (!user) return;
  renderNavbar(user);
  let cart;
  try { cart = await api('/api/cart'); } catch (err) { showMessage(err.message); return; }
  if (!cart.items.length) { window.location.href = 'cart.html'; return; }
  if (cart.has_problem) { window.location.href = 'cart.html'; return; }
  total = cart.total;
  const box = document.getElementById('sumItems');
  cart.items.forEach((i) => {
    const row = el('div', 'sum-row');
    row.append(el('span', '', `${i.title} × ${i.quantity}`), el('span', 'sum-amt', money(i.line_total)));
    box.appendChild(row);
  });
  document.getElementById('sumTotal').textContent = money(cart.total);
  document.getElementById('checkoutBox').style.display = 'grid';
  updateMethod();
})();
