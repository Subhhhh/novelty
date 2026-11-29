getCurrentUser().then((u) => { window.location.href = u ? homePage(u) : 'register.html'; });
