renderNavbar(null);

document.getElementById('registerForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  showMessage('');
  try {
    const { user } = await api('/api/auth/register', 'POST', {
      name: document.getElementById('name').value,
      email: document.getElementById('email').value,
      phone: document.getElementById('phone').value,
      password: document.getElementById('password').value
    });
    window.location.href = homePage(user);
  } catch (err) {
    showMessage(err.message, 'error');
  }
});
