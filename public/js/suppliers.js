const form = document.getElementById('supplierForm');
let editingId = null;

function resetForm() {
  editingId = null;
  form.reset();
  document.getElementById('formTitle').textContent = 'Add a Supplier';
  document.getElementById('saveBtn').textContent = 'Add Supplier';
  document.getElementById('cancelBtn').style.display = 'none';
}

function startEdit(s) {
  editingId = s.supplier_id;
  document.getElementById('name').value = s.name;
  document.getElementById('contact').value = s.contact || '';
  document.getElementById('formTitle').textContent = 'Update Supplier';
  document.getElementById('saveBtn').textContent = 'Save Changes';
  document.getElementById('cancelBtn').style.display = 'inline-block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
  document.getElementById('name').focus();
}

async function loadSuppliers() {
  const { suppliers } = await api('/api/suppliers');
  const tbody = document.querySelector('#suppliersTable tbody');
  tbody.innerHTML = '';
  if (!suppliers.length) {
    const tr = document.createElement('tr');
    const td = el('td', '', 'No suppliers yet.');
    td.colSpan = 5;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }
  suppliers.forEach((s) => {
    const tr = document.createElement('tr');
    [s.name, s.contact || '-', s.book_count, s.request_count].forEach((v) => tr.appendChild(el('td', '', String(v))));
    const actions = el('td');
    const edit = el('button', 'btn btn-small btn-blue', 'Edit');
    edit.type = 'button';
    edit.addEventListener('click', () => startEdit(s));
    const del = el('button', 'btn btn-small', 'Delete');
    del.type = 'button';
    del.addEventListener('click', async () => {
      if (!(await confirmDialog(`Delete supplier "${s.name}"?`, { title: 'Delete supplier', okText: 'Delete', cancelText: 'Cancel', danger: true }))) return;
      try {
        const r = await api('/api/suppliers/' + s.supplier_id, 'DELETE');
        showMessage(r.message, 'success');
        if (editingId === s.supplier_id) resetForm();
        loadSuppliers();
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
  const body = { name: document.getElementById('name').value, contact: document.getElementById('contact').value };
  try {
    const r = editingId
      ? await api('/api/suppliers/' + editingId, 'PUT', body)
      : await api('/api/suppliers', 'POST', body);
    showMessage(r.message, 'success');
    resetForm();
    loadSuppliers();
  } catch (err) { showMessage(err.message, 'error'); }
});
document.getElementById('cancelBtn').addEventListener('click', () => { resetForm(); showMessage(''); });

(async () => {
  const user = await requireAuth('admin');
  if (!user) return;
  renderNavbar(user);
  try { await loadSuppliers(); } catch (err) { showMessage(err.message, 'error'); }
})();
