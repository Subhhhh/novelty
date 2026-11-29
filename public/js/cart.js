const money = (n) => '₹' + n.toFixed(2);

function renderCart(cart) {
  const empty = !cart.items.length;
  document.getElementById('cartEmpty').style.display = empty ? 'block' : 'none';
  document.getElementById('cartBox').style.display = empty ? 'none' : 'grid';
  refreshCartCount();
  if (empty) return;

  const list = document.getElementById('cartItems');
  list.innerHTML = '';
  cart.items.forEach((i) => {
    const row = el('div', 'cart-item' + (i.problem ? ' has-problem' : ''));

    const thumb = el('div', 'cart-thumb');
    thumb.style.background = coverColor(i.category + i.title);
    if (i.cover_url) {
      const img = new Image();
      img.alt = '';
      img.onload = () => thumb.appendChild(img);
      img.src = i.cover_url;
    }
    row.appendChild(thumb);

    const info = el('div', 'cart-info');
    info.append(el('h3', '', i.title), el('p', 'book-author', i.author), el('p', 'book-sku', 'ID ' + i.book_id));
    info.appendChild(el('p', 'book-meta', money(i.price) + ' each'));
    if (i.problem) info.appendChild(el('p', 'cart-problem', i.problem + ' - please reduce the quantity or remove this book.'));
    row.appendChild(info);

    const side = el('div', 'cart-side');
    const qty = quantitySelector({
      value: Math.min(i.quantity, Math.max(i.stock_count, 1)),
      min: 1,
      max: Math.max(i.stock_count, 1),
      onChange: async (n) => {
        showMessage('');
        try { renderCart(await api('/api/cart/' + encodeURIComponent(i.book_id), 'PUT', { quantity: n })); }
        catch (err) { showMessage(err.message, 'error'); loadCart(); }
      }
    });
    side.appendChild(qty.node);
    side.appendChild(el('p', 'cart-line', money(i.line_total)));
    const rm = el('button', 'btn btn-small', 'Remove');
    rm.type = 'button';
    rm.addEventListener('click', async () => {
      showMessage('');
      try { renderCart(await api('/api/cart/' + encodeURIComponent(i.book_id), 'DELETE')); }
      catch (err) { showMessage(err.message, 'error'); }
    });
    side.appendChild(rm);
    row.appendChild(side);
    list.appendChild(row);
  });

  document.getElementById('sumCount').textContent = cart.count;
  document.getElementById('sumTotal').textContent = money(cart.total);
  const checkout = document.getElementById('checkoutBtn');
  const note = document.getElementById('checkoutNote');
  if (cart.has_problem) {
    checkout.classList.add('disabled');
    checkout.removeAttribute('href');
    note.textContent = 'Fix the highlighted items to continue.';
  } else {
    checkout.classList.remove('disabled');
    checkout.setAttribute('href', 'checkout.html');
    note.textContent = '';
  }
}

async function loadCart() {
  try { renderCart(await api('/api/cart')); }
  catch (err) { showMessage(err.message, 'error'); }
}

document.getElementById('clearBtn').addEventListener('click', async () => {
  if (!(await confirmDialog('Remove all books from your cart?', { title: 'Clear cart', okText: 'Clear cart', cancelText: 'Keep books', danger: true }))) return;
  try { renderCart(await api('/api/cart', 'DELETE')); } catch (err) { showMessage(err.message, 'error'); }
});

(async () => {
  const user = await requireAuth('customer');
  if (!user) return;
  renderNavbar(user);
  loadCart();
})();
