const form = document.getElementById('bookForm');
const NEW = '__new__';
const FIELDS = ['book_id', 'title', 'author', 'publisher', 'category', 'price', 'stock_count', 'supplier_id', 'isbn', 'rating', 'cover_url', 'description'];
let editingId = null;

const catSel = document.getElementById('category');
const supSel = document.getElementById('supplier_id');
let categories = [];

function fillCategories(selected) {
  catSel.innerHTML = '';
  const ph = new Option('Select a category', '', true, !selected);
  ph.disabled = true;
  catSel.add(ph);
  categories.forEach((c) => catSel.add(new Option(c, c)));
  catSel.add(new Option('New category...', NEW));
  if (selected) catSel.value = selected;
}
function showNewBoxes() {
  document.getElementById('newCategoryBox').hidden = catSel.value !== NEW;
  document.getElementById('new_category').required = catSel.value === NEW;
  document.getElementById('newSupplierBox').hidden = supSel.value !== NEW;
}
catSel.addEventListener('change', () => { showNewBoxes(); if (catSel.value === NEW) document.getElementById('new_category').focus(); });
supSel.addEventListener('change', () => { showNewBoxes(); if (supSel.value === NEW) document.getElementById('new_supplier_name').focus(); });

async function loadCategories(selected) {
  categories = (await api('/api/books/categories')).categories;
  fillCategories(selected);
  showNewBoxes();
}

function resetForm() {
  editingId = null;
  form.reset();
  fillCategories('');
  document.getElementById('new_category').value = '';
  document.getElementById('supplierMsg').textContent = '';
  showNewBoxes();
  document.getElementById('book_id').disabled = false;
  document.getElementById('formTitle').textContent = 'Add a Book';
  document.getElementById('saveBtn').textContent = 'Add Book';
  document.getElementById('cancelBtn').style.display = 'none';
}

function startEdit(book) {
  editingId = book.book_id;
  FIELDS.forEach((f) => (document.getElementById(f).value = book[f] ?? ''));
  fillCategories(book.category);
  showNewBoxes();
  document.getElementById('book_id').disabled = true;
  document.getElementById('formTitle').textContent = 'Update Book ' + book.book_id;
  document.getElementById('saveBtn').textContent = 'Save Changes';
  document.getElementById('cancelBtn').style.display = 'inline-block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function cell(tr, text) {
  const td = document.createElement('td');
  td.textContent = text;
  tr.appendChild(td);
  return td;
}

async function loadBooks() {
  const { books } = await api('/api/books');
  const tbody = document.querySelector('#booksTable tbody');
  tbody.innerHTML = '';
  if (!books.length) {
    const tr = document.createElement('tr');
    const td = cell(tr, 'No books yet.');
    td.colSpan = 9;
    tbody.appendChild(tr);
  }
  books.forEach((b) => {
    const tr = document.createElement('tr');
    [b.book_id, b.title, b.author, b.publisher, b.category, '₹' + b.price.toFixed(2), b.stock_count, b.supplier_name || '-'].forEach((v) => cell(tr, v));
    const stockTd = tr.children[6];
    if (b.stock_count === 0) stockTd.className = 'out';
    else if (b.stock_count <= 5) stockTd.className = 'low';

    const actions = document.createElement('td');
    const edit = document.createElement('button');
    edit.textContent = 'Edit';
    edit.className = 'btn btn-small btn-blue';
    edit.addEventListener('click', () => startEdit(b));
    const del = document.createElement('button');
    del.textContent = 'Delete';
    del.className = 'btn btn-small';
    del.addEventListener('click', async () => {
      if (!(await confirmDialog(`Remove "${b.title}" (${b.book_id}) from the store?`, { title: 'Remove book', okText: 'Remove', cancelText: 'Keep it', danger: true }))) return;
      try {
        const r = await api('/api/books/' + encodeURIComponent(b.book_id), 'DELETE');
        showMessage(r.message, 'success');
        if (editingId === b.book_id) resetForm();
        loadBooks();
      } catch (err) { showMessage(err.message, 'error'); }
    });
    actions.append(edit, ' ', del);
    tr.appendChild(actions);
    tbody.appendChild(tr);
  });
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  showMessage('');
  const body = {};
  FIELDS.forEach((f) => (body[f] = document.getElementById(f).value));
  if (body.supplier_id === NEW) return showMessage('Save the new supplier first, or choose another supplier.', 'error');
  if (catSel.value === NEW) {
    const typed = document.getElementById('new_category').value.trim();
    if (!typed) return showMessage('Enter the new category name.', 'error');
    body.category = categories.find((c) => c.toLowerCase() === typed.toLowerCase()) || typed;
  }
  try {
    const r = editingId
      ? await api('/api/books/' + encodeURIComponent(editingId), 'PUT', body)
      : await api('/api/books', 'POST', body);
    showMessage(r.message, 'success');
    await loadCategories('');
    resetForm();
    loadBooks();
  } catch (err) { showMessage(err.message, 'error'); }
});

document.getElementById('cancelBtn').addEventListener('click', () => { resetForm(); showMessage(''); });

function addSupplierOption(sup) {
  const o = new Option(sup.name, sup.supplier_id);
  supSel.add(o, supSel.options[supSel.options.length - 1]);
}

document.getElementById('saveSupplierBtn').addEventListener('click', async () => {
  const msg = document.getElementById('supplierMsg');
  msg.textContent = '';
  try {
    const r = await api('/api/suppliers', 'POST', {
      name: document.getElementById('new_supplier_name').value,
      contact: document.getElementById('new_supplier_contact').value
    });
    addSupplierOption(r.supplier);
    supSel.value = r.supplier.supplier_id;
    document.getElementById('new_supplier_name').value = '';
    document.getElementById('new_supplier_contact').value = '';
    showNewBoxes();
    showMessage(r.message, 'success');
  } catch (err) {
    msg.textContent = err.message;
    msg.className = 'inline-msg bad';
  }
});
document.getElementById('cancelSupplierBtn').addEventListener('click', () => {
  supSel.value = '';
  document.getElementById('supplierMsg').textContent = '';
  showNewBoxes();
});

(async () => {
  const user = await requireAuth('admin');
  if (!user) return;
  renderNavbar(user);
  await loadCategories('');
  const { suppliers } = await api('/api/suppliers');
  supSel.add(new Option('+ New supplier', NEW));
  suppliers.forEach(addSupplierOption);
  loadBooks();
})();
