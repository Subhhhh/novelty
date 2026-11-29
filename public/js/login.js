renderNavbar(null);
getCurrentUser().then((u) => { if (u) window.location.href = homePage(u); });

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  showMessage('');
  try {
    const { user } = await api('/api/auth/login', 'POST', {
      email: document.getElementById('email').value,
      password: document.getElementById('password').value
    });
    window.location.href = homePage(user);
  } catch (err) {
    showMessage(err.message, 'error');
  }
});
