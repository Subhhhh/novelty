const say = (id, text, ok) => {
  const m = document.getElementById(id);
  m.textContent = text;
  m.className = 'inline-msg ' + (ok ? 'ok' : 'bad');
};

(async () => {
  const user = await requireAuth();
  if (!user) return;
  renderNavbar(user);

  const nameInput = document.getElementById('name');
  const phoneInput = document.getElementById('phone');
  document.getElementById('email').value = user.email;
  nameInput.value = user.name;
  phoneInput.value = user.phone || '';

  document.getElementById('profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    say('profileMsg', '');
    const name = nameInput.value.trim();
    const phone = phoneInput.value.trim();
    if (!name) return say('profileMsg', 'Name cannot be empty.');
    if (!/^\d{10}$/.test(phone)) return say('profileMsg', 'Phone number must be 10 digits.');
    try {
      const r = await api('/api/auth/profile', 'PUT', { name, phone });
      nameInput.value = r.user.name;
      phoneInput.value = r.user.phone;
      renderNavbar(r.user);
      say('profileMsg', r.message, true);
    } catch (err) {
      say('profileMsg', err.message);
    }
  });

  document.getElementById('passwordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    say('passwordMsg', '');
    const current = document.getElementById('currentPassword').value;
    const next = document.getElementById('newPassword').value;
    const confirm = document.getElementById('confirmPassword').value;
    if (!current || !next) return say('passwordMsg', 'Enter your current and new password.');
    if (next.length < 6) return say('passwordMsg', 'New password must be at least 6 characters.');
    if (next !== confirm) return say('passwordMsg', 'New password and confirmation do not match.');
    try {
      const r = await api('/api/auth/password', 'PUT', { current_password: current, new_password: next });
      e.target.reset();
      say('passwordMsg', r.message, true);
    } catch (err) {
      say('passwordMsg', err.message);
    }
  });
})();
