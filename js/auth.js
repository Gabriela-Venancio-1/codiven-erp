// js/auth.js
const API_URL = 'http://localhost:3000/api';

document.addEventListener('DOMContentLoaded', () => {
  try {
    const raw = localStorage.getItem('erp_active_user');
    const user = raw ? JSON.parse(raw) : null;
    if (user && user.id) {
      window.location.replace('admin.html');
      return;
    }
    if (raw) localStorage.removeItem('erp_active_user');
  } catch {
    localStorage.removeItem('erp_active_user');
  }

  const alertBox = document.getElementById('alert-box');
  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  const authSubtitle = document.getElementById('auth-subtitle');

  function showAlert(message, isError = true) {
    alertBox.textContent = message;
    alertBox.className = `mb-5 px-4 py-3 rounded-xl text-xs font-semibold border ${
      isError
        ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
    }`;
    alertBox.classList.remove('hidden');
  }

  document.getElementById('show-register').addEventListener('click', (e) => {
    e.preventDefault();
    alertBox.classList.add('hidden');
    loginForm.classList.add('hidden');
    registerForm.classList.remove('hidden');
    authSubtitle.textContent = 'Crea una cuenta nueva para el personal';
  });

  document.getElementById('show-login').addEventListener('click', (e) => {
    e.preventDefault();
    alertBox.classList.add('hidden');
    registerForm.classList.add('hidden');
    loginForm.classList.remove('hidden');
    authSubtitle.textContent = 'Inicia sesión en tu cuenta del sistema';
  });

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.classList.add('hidden');

    const name = document.getElementById('reg-name').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const pass = document.getElementById('reg-pass').value;

    try {
      const response = await fetch(`${API_URL}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, pass })
      });

      const data = await response.json();

      if (response.ok) {
        showAlert('¡Cuenta creada en SQL Server! Ahora puedes iniciar sesión.', false);
        registerForm.reset();
        setTimeout(() => document.getElementById('show-login').click(), 1200);
      } else {
        showAlert(data.error || 'No se pudo registrar el usuario.');
      }
    } catch (err) {
      console.error(err);
      showAlert('No se pudo conectar con el servidor. Verifica que "node js/server.js" esté corriendo.');
    }
  });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.classList.add('hidden');

    const email = document.getElementById('login-email').value.trim();
    const pass = document.getElementById('login-pass').value;

    try {
      const response = await fetch(`${API_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, pass })
      });

      const data = await response.json();

      if (response.ok && data.user) {
        const activeUser = {
          id: data.user.id,
          name: data.user.nombre,
          role: data.user.rol
        };
        localStorage.setItem('erp_active_user', JSON.stringify(activeUser));
        window.location.replace('admin.html');
      } else {
        showAlert(data.error || 'Correo o contraseña incorrectos.');
      }
    } catch (err) {
      console.error(err);
      showAlert('No se pudo conectar con el servidor. Verifica que "node js/server.js" esté corriendo.');
    }
  });
});