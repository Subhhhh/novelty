async function api(url, method = 'GET', body) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  let data = {};
  try { data = await res.json(); } catch (e) { }
  if (!res.ok) {
    const err = new Error(data.error || 'Something went wrong.');
    err.status = res.status;
    throw err;
  }
  return data;
}

async function getCurrentUser() {
  try { return (await api('/api/auth/me')).user; } catch (e) { return null; }
}

function homePage(user) {
  return user && user.role === 'admin' ? 'dashboard.html' : 'books.html';
}

async function requireAuth(role) {
  const user = await getCurrentUser();
  if (!user) { window.location.href = 'login.html'; return null; }
  if (role && user.role !== role) { window.location.href = homePage(user); return null; }
  return user;
}

const AVATAR_COLORS = ['#B08D3C', '#3D5B57', '#C46A4A', '#5b6f8c', '#8a4a33', '#6F8F8A', '#7A5C7E', '#4F6B3E'];
function avatarColor(name) {
  let h = 0;
  for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

async function refreshAdminBadges() {
  try {
    const s = await api('/api/admin/summary');
    [['ordersBadge', s.awaiting_payment.count], ['returnsBadge', s.returns_waiting]].forEach(([id, n]) => {
      const b = document.getElementById(id);
      if (!b) return;
      b.textContent = n;
      b.style.display = n ? 'inline-block' : 'none';
    });
  } catch (e) { }
}

let navCleanup = null;
function renderNavbar(user) {
  const nav = document.getElementById('navbar');
  if (!nav) return;
  if (navCleanup) { navCleanup(); navCleanup = null; }
  nav.innerHTML = '';
  const brand = document.createElement('a');
  brand.href = user ? homePage(user) : 'login.html';
  brand.className = 'brand';
  brand.textContent = 'NOVELTY';
  nav.appendChild(brand);
  if (!user) return;

  const right = el('div', 'nav-right');
  const page = location.pathname.split('/').pop() || 'index.html';
  const link = (href, label, extraClass) => {
    const a = el('a', 'nav-link' + (extraClass ? ' ' + extraClass : ''));
    a.href = href;
    if (typeof label === 'string') a.textContent = label; else a.append(...label);
    if (page === href) { a.classList.add('active'); a.setAttribute('aria-current', 'page'); }
    return a;
  };

  if (user.role === 'customer') {
    right.appendChild(link('books.html', 'Browse'));
    right.appendChild(link('orders.html', 'My Orders'));
    right.appendChild(link('cart.html', ['Cart ', el('span', 'cart-count', '0')]));
    right.lastChild.querySelector('.cart-count').id = 'cartCount';
    refreshCartCount();
  } else {
    right.appendChild(link('dashboard.html', 'Dashboard'));
    right.appendChild(link('admin-books.html', 'Books'));
    right.appendChild(link('inventory.html', 'Inventory'));
    right.appendChild(link('admin-orders.html', ['Orders ', el('span', 'cart-count', '0')]));
    right.appendChild(link('returns.html', ['Returns ', el('span', 'cart-count', '0')]));
    right.appendChild(link('suppliers.html', 'Suppliers'));
    right.querySelector('a[href="admin-orders.html"] .cart-count').id = 'ordersBadge';
    right.querySelector('a[href="returns.html"] .cart-count').id = 'returnsBadge';
    refreshAdminBadges();
  }

  const wrap = el('div', 'profile');
  const circle = el('button', 'avatar', (user.name.trim()[0] || '?').toUpperCase());
  circle.type = 'button';
  circle.style.background = avatarColor(user.name);
  circle.title = user.name;
  circle.setAttribute('aria-label', 'Account menu for ' + user.name);
  circle.setAttribute('aria-haspopup', 'true');
  circle.setAttribute('aria-expanded', 'false');

  const menu = el('div', 'profile-menu');
  menu.hidden = true;
  const head = el('div', 'profile-head');
  head.append(el('strong', '', user.name), el('span', 'muted small', user.email));
  const account = el('a', 'profile-item', 'Account');
  account.href = 'account.html';
  const logout = el('button', 'profile-item', 'Logout');
  logout.type = 'button';
  logout.addEventListener('click', async () => {
    await api('/api/auth/logout', 'POST');
    window.location.href = 'login.html';
  });
  menu.append(head, account, logout);

  const setOpen = (open) => {
    menu.hidden = !open;
    circle.setAttribute('aria-expanded', String(open));
  };
  circle.addEventListener('click', (e) => { e.stopPropagation(); setOpen(menu.hidden); });
  const onDocClick = (e) => { if (!wrap.contains(e.target)) setOpen(false); };
  const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onKey);
  navCleanup = () => { document.removeEventListener('click', onDocClick); document.removeEventListener('keydown', onKey); };

  wrap.append(circle, menu);
  right.appendChild(wrap);
  nav.appendChild(right);
}

function confirmDialog(message, options = {}) {
  const { title = 'Please confirm', okText = 'Yes', cancelText = 'Cancel', danger = false } = options;
  return new Promise((resolve) => {
    const overlay = el('div', 'modal-overlay confirm-overlay');
    const panel = el('div', 'confirm-panel');
    panel.setAttribute('role', 'alertdialog');
    panel.setAttribute('aria-modal', 'true');
    const ok = el('button', danger ? 'btn btn-danger' : 'btn', okText);
    const cancel = el('button', 'btn btn-grey', cancelText);
    ok.type = cancel.type = 'button';
    const actions = el('div', 'confirm-buttons');
    actions.append(cancel, ok);
    panel.append(el('h3', '', title), el('p', '', message), actions);
    overlay.appendChild(panel);
    const done = (result) => {
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      resolve(result);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); done(false); }
      else if (e.key === 'Tab') {
        e.preventDefault();
        (document.activeElement === ok ? cancel : ok).focus();
      }
    };
    ok.addEventListener('click', () => done(true));
    cancel.addEventListener('click', () => done(false));
    overlay.addEventListener('click', (e) => { if (e.target === overlay) done(false); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
    cancel.focus();
  });
}

function showMessage(text, type = 'error') {
  const el = document.getElementById('message');
  if (!el) return;
  el.textContent = text;
  el.className = 'message ' + type;
  el.style.display = text ? 'block' : 'none';
}

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

const COVER_COLORS = ['#26354A', '#3D5B57', '#8a4a33', '#4A5568', '#5b6f8c', '#6F8F8A'];
function coverColor(text) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COVER_COLORS[h % COVER_COLORS.length];
}

function setCartCount(count) {
  const badge = document.getElementById('cartCount');
  if (!badge) return;
  badge.textContent = count;
  badge.style.display = count ? 'inline-block' : 'none';
}
async function refreshCartCount() {
  try { setCartCount((await api('/api/cart')).count); } catch (e) { }
}

function quantitySelector({ value = 1, min = 1, max = 99, onChange } = {}) {
  let n = value;
  const node = el('div', 'qty');
  const minus = el('button', 'qty-btn', '−');
  const plus = el('button', 'qty-btn', '+');
  const num = el('span', 'qty-num', String(n));
  minus.type = plus.type = 'button';
  minus.setAttribute('aria-label', 'Decrease quantity');
  plus.setAttribute('aria-label', 'Increase quantity');
  const paint = () => {
    num.textContent = n;
    minus.disabled = n <= min;
    plus.disabled = n >= max;
  };
  const change = (d) => {
    const next = Math.min(max, Math.max(min, n + d));
    if (next === n) return;
    n = next;
    paint();
    if (onChange) onChange(n);
  };
  minus.addEventListener('click', () => change(-1));
  plus.addEventListener('click', () => change(1));
  node.append(minus, num, plus);
  paint();
  return { node, get: () => n, set: (v) => { n = v; paint(); } };
}

function formatDate(s) {
  if (!s) return '';
  const d = new Date(String(s).replace(' ', 'T') + 'Z');
  return isNaN(d) ? s : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const EYE_OPEN = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.9 17.9A10.1 10.1 0 0 1 12 19c-6.4 0-10-7-10-7a18 18 0 0 1 4.1-5.1M9.9 5.2A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a18 18 0 0 1-2.2 3.2"/><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';

function addPasswordToggles() {
  document.querySelectorAll('input[type="password"]:not([inputmode="numeric"])').forEach((input) => {
    if (input.parentElement.classList.contains('password-wrap')) return;
    const wrap = el('div', 'password-wrap');
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    const button = el('button', 'eye-btn');
    button.type = 'button';
    button.setAttribute('aria-label', 'Show password');
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = EYE_OPEN;
    button.addEventListener('mousedown', (e) => e.preventDefault());
    button.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.innerHTML = show ? EYE_OFF : EYE_OPEN;
      button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      button.setAttribute('aria-pressed', String(show));
      input.focus();
    });
    wrap.appendChild(button);
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addPasswordToggles);
else addPasswordToggles();

(function () {
  var KEY = 'novelty-theme';
  var root = document.documentElement;
  // the receipt always stays light (add data-theme-lock to <body> on any other page you want locked)
  var LOCKED = document.body.hasAttribute('data-theme-lock');
  if (LOCKED) { root.setAttribute('data-theme', 'light'); return; }

  function read() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function write(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }

  var SUN = '<svg class="theme-ico icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';
  var MOON = '<svg class="theme-ico icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'theme-toggle';
  btn.setAttribute('role', 'switch');
  btn.innerHTML = SUN + MOON + '<span class="theme-knob"></span>';

  function apply(theme) {
    root.setAttribute('data-theme', theme);
    var dark = theme === 'dark';
    btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    btn.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    btn.setAttribute('aria-checked', dark ? 'true' : 'false');
  }

    // switch themes with a quick circular reveal that grows out of the button
  btn.addEventListener('click', function () {
    var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    write(next);
    var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!document.startViewTransition || calm) { apply(next); return; }
    var r = btn.getBoundingClientRect();
    var x = r.left + r.width / 2, y = r.top + r.height / 2;
    var radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    var vt = document.startViewTransition(function () { apply(next); });
    vt.ready.then(function () {
      root.animate(
        { clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + radius + 'px at ' + x + 'px ' + y + 'px)'] },
        { duration: 5, easing: 'ease-in', pseudoElement: '::view-transition-new(root)' }
      );
    }).catch(function () {});
  });

  // keep other open tabs in sync
  window.addEventListener('storage', function (e) {
    if (e.key === KEY) apply(e.newValue === 'dark' ? 'dark' : 'light');
  });

  // the navbar is filled in by this script, so (re)attach the button whenever it changes
  function mount() {
    var host = document.body.classList.contains('auth-page')
      ? document.body
      : (document.getElementById('navbar') || document.querySelector('.navbar'));
    var extra = document.querySelectorAll('.theme-toggle');
    for (var i = 0; i < extra.length; i++) if (extra[i] !== btn) extra[i].parentNode.removeChild(extra[i]);
    if (host && btn.parentNode !== host) host.insertBefore(btn, host.firstChild);
  }

  apply(read() === 'dark' ? 'dark' : 'light');
  mount();
  var nav = document.getElementById('navbar');
  if (nav && window.MutationObserver) new MutationObserver(mount).observe(nav, { childList: true });
})();