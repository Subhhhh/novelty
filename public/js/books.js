let activeCategory = '';
let currentUser = null;
function stockBadge(stock) {
  if (stock === 0) return el('span', 'badge badge-low', 'Out of stock');
  if (stock <= 5) return el('span', 'badge badge-low', `Low stock · ${stock} left`);
  return el('span', 'badge badge-ok', `In stock · ${stock}`);
}

function starRating(rating) {
  const box = el('span', 'rating');
  if (rating === null || rating === undefined) {
    box.appendChild(el('span', 'rating-none', 'No ratings yet'));
    return box;
  }
  const stars = el('span', 'stars', '★★★★★');
  stars.style.setProperty('--pct', (rating / 5) * 100 + '%');
  stars.setAttribute('aria-label', `${rating} out of 5 stars`);
  box.append(stars, el('span', 'rating-num', rating.toFixed(1)));
  return box;
}

function coverSources(b) {
  return b.cover_url ? [b.cover_url] : [];
}

function buildCover(b, extraClass) {
  const cover = el('div', 'book-cover' + (extraClass ? ' ' + extraClass : ''));
  cover.style.background = coverColor(b.category + b.title);
  cover.append(el('span', 'cover-title', b.title), el('span', 'cover-author', b.author));

  const sources = coverSources(b);
  const tryNext = () => {
    const src = sources.shift();
    if (!src) return;
    const img = new Image();
    img.className = 'cover-img';
    img.alt = 'Cover of ' + b.title;
    img.onload = () => {
      if (img.naturalWidth <= 1) return tryNext();
      cover.insertBefore(img, cover.firstChild);
      cover.classList.add('has-image');
    };
    img.onerror = tryNext;
    img.src = src;
  };
  tryNext();

  const bar = el('div', 'cover-rating');
  bar.appendChild(starRating(b.rating));
  cover.appendChild(bar);
  return cover;
}

let cartQty = {};
const cartPainters = {};

function applyCart(cart) {
  cartQty = {};
  cart.items.forEach((i) => { cartQty[i.book_id] = i.quantity; });
  setCartCount(cart.count);
  Object.values(cartPainters).forEach((set) => set.forEach((paint) => paint()));
}

function cartControl(b) {
  const box = el('div', 'cart-control');
  const msg = el('p', 'inline-msg bad');
  let busy = false;
  box.addEventListener('click', (e) => e.stopPropagation());
  box.addEventListener('keydown', (e) => e.stopPropagation());

  const run = async (call) => {
    if (busy) return;
    busy = true;
    box.classList.add('busy');
    msg.textContent = '';
    try {
      applyCart(await call());
    } catch (err) {
      msg.textContent = err.message;
      paint();
    } finally {
      busy = false;
      box.classList.remove('busy');
    }
  };

  function paint() {
    const n = cartQty[b.book_id] || 0;
    box.innerHTML = '';
    if (n === 0) {
      const add = el('button', 'btn btn-card', b.stock_count === 0 ? 'Out of stock' : 'Add to cart');
      add.type = 'button';
      add.disabled = b.stock_count === 0;
      add.addEventListener('click', () => run(() => api('/api/cart', 'POST', { book_id: b.book_id, quantity: 1 })));
      box.appendChild(add);
    } else {
      const qty = quantitySelector({
        value: n, min: 1, max: Math.max(b.stock_count, n),
        onChange: (v) => run(() => api('/api/cart/' + encodeURIComponent(b.book_id), 'PUT', { quantity: v }))
      });
      const remove = el('button', 'btn btn-grey btn-remove', 'Remove from cart');
      remove.type = 'button';
      remove.addEventListener('click', () => run(() => api('/api/cart/' + encodeURIComponent(b.book_id), 'DELETE')));
      box.append(qty.node, remove);
    }
    box.appendChild(msg);
  }

  (cartPainters[b.book_id] = cartPainters[b.book_id] || new Set()).add(paint);
  paint();
  return { node: box, detach: () => cartPainters[b.book_id].delete(paint) };
}

function bookCard(b) {
  const card = el('article', 'book-card');
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-label', 'View details of ' + b.title);
  card.appendChild(buildCover(b));

  const body = el('div', 'book-body');
  body.append(el('h3', '', b.title), el('p', 'book-author', b.author));
  body.appendChild(el('p', 'book-meta', `${b.publisher} · ${b.category}`));
  if (b.description) body.appendChild(el('p', 'book-desc', b.description));
  const row = el('div', 'book-row');
  row.append(el('span', 'book-price', '₹' + b.price.toFixed(2)), stockBadge(b.stock_count));
  body.appendChild(row);
  body.appendChild(el('p', 'book-sku', 'ID ' + b.book_id));
  if (currentUser && currentUser.role === 'customer') body.appendChild(cartControl(b).node);
  card.appendChild(body);

  card.addEventListener('click', () => openDetails(b));
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter') openDetails(b); });
  return card;
}

let detachModalControl = null;
function closeDetails() {
  if (detachModalControl) { detachModalControl(); detachModalControl = null; }
  const m = document.getElementById('modal');
  if (m) m.remove();
  document.removeEventListener('keydown', escClose);
}
function escClose(e) { if (e.key === 'Escape') closeDetails(); }

function openDetails(b) {
  closeDetails();
  const overlay = el('div', 'modal-overlay');
  overlay.id = 'modal';
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeDetails(); });

  const panel = el('div', 'modal-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  const close = el('button', 'modal-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  close.addEventListener('click', closeDetails);

  const info = el('div', 'modal-info');
  info.append(el('h3', '', b.title), el('p', 'book-author', 'by ' + b.author));
  info.appendChild(el('p', 'book-meta', `${b.publisher} · ${b.category}`));
  const ratingRow = el('div', 'modal-rating');
  ratingRow.appendChild(starRating(b.rating));
  info.appendChild(ratingRow);
  info.appendChild(el('p', 'modal-desc', b.description || 'No description available yet.'));
  const row = el('div', 'book-row');
  row.append(el('span', 'book-price', '₹' + b.price.toFixed(2)), stockBadge(b.stock_count));
  info.appendChild(row);
  info.appendChild(el('p', 'book-sku', 'ID ' + b.book_id + (b.isbn ? '  ·  ISBN ' + b.isbn : '')));
  const actions = el('div', 'modal-actions');
  if (currentUser && currentUser.role === 'customer') {
    const control = cartControl(b);
    detachModalControl = control.detach;
    actions.appendChild(control.node);
  }
  info.appendChild(actions);

  panel.append(close, buildCover(b, 'modal-cover'), info);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);
  document.addEventListener('keydown', escClose);
  close.focus();
}

async function loadBooks() {
  showMessage('');
  const q = document.getElementById('q').value;
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  if (activeCategory) params.set('category', activeCategory);
  const grid = document.getElementById('bookGrid');
  try {
    const data = await api('/api/books?' + params.toString());
    grid.innerHTML = '';
    Object.keys(cartPainters).forEach((k) => delete cartPainters[k]);
    data.books.forEach((b) => grid.appendChild(bookCard(b)));
    const filtering = q.trim() || activeCategory;
    document.getElementById('resultInfo').textContent = filtering && data.books.length
      ? `${data.books.length} book${data.books.length === 1 ? '' : 's'} found`
      : '';
    if (!data.books.length) showMessage(data.message || 'No book found.', 'error');
  } catch (err) {
    grid.innerHTML = '';
    showMessage(err.message, 'error');
  }
}

function renderChips(categories) {
  const box = document.getElementById('chips');
  box.innerHTML = '';
  ['', ...categories].forEach((c) => {
    const chip = el('button', 'chip' + (c === activeCategory ? ' active' : ''), c || 'All');
    chip.type = 'button';
    chip.addEventListener('click', () => {
      activeCategory = c;
      renderChips(categories);
      loadBooks();
    });
    box.appendChild(chip);
  });
}

document.getElementById('searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  loadBooks();
});

(async () => {
  const user = await requireAuth();
  if (!user) return;
  currentUser = user;
  renderNavbar(user);
  if (user.role === 'customer') { try { applyCart(await api('/api/cart')); } catch (e) { } }
  const { categories } = await api('/api/books/categories');
  renderChips(categories);
  loadBooks();
})();
