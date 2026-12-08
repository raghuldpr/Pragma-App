/* PRAGMA Authentication Client Logic */
'use strict';

function showTab(name) {
  document.querySelectorAll('.tab-btn').forEach((btn, idx) => {
    const active = (idx === 0 && name === 'login') || (idx === 1 && name === 'register');
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.form-panel').forEach((p) => p.classList.remove('active'));
  document.getElementById('panel-' + name).classList.add('active');
}

function togglePw(id, btn) {
  const input = document.getElementById(id);
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  btn.querySelector('svg').innerHTML = show
    ? '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>'
    : '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
}

function showMsg(id, text, type) {
  const el = document.getElementById(id);
  el.textContent = text;
  el.className = 'msg-box ' + type;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

async function doLogin(event) {
  if (event) event.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const btn = document.getElementById('login-btn');

  if (!isValidEmail(email)) {
    showMsg('login-msg', 'Please enter a valid email address', 'error');
    return;
  }
  if (!password) {
    showMsg('login-msg', 'Password is required', 'error');
    return;
  }

  btn.disabled = true;
  btn.classList.add('loading');
  btn.textContent = 'Signing in...';

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const json = await res.json();
    if (res.ok && json.success) {
      showMsg('login-msg', 'Welcome back! Redirecting…', 'success');
      setTimeout(() => {
        window.location.href = '/dashboard.html';
      }, 450);
    } else {
      showMsg('login-msg', json.error || 'Login failed', 'error');
    }
  } catch {
    showMsg('login-msg', 'Connection error. Is the server running?', 'error');
  } finally {
    btn.disabled = false;
    btn.classList.remove('loading');
    btn.textContent = 'Sign In';
  }
}

async function doRegister(event) {
  if (event) event.preventDefault();
  const full_name = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;
  const btn = document.getElementById('reg-btn');

  if (full_name.length < 2) {
    showMsg('reg-msg', 'Full name must be at least 2 characters', 'error');
    return;
  }
  if (!isValidEmail(email)) {
    showMsg('reg-msg', 'Please enter a valid email address', 'error');
    return;
  }
  if (password.length < 8) {
    showMsg('reg-msg', 'Password must be at least 8 characters', 'error');
    return;
  }

  btn.disabled = true;
  btn.classList.add('loading');
  btn.textContent = 'Creating account...';

  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name, email, password }),
    });
    const json = await res.json();
    if (res.ok && json.success) {
      showMsg('reg-msg', 'Account created! Please sign in.', 'success');
      document.getElementById('login-email').value = email;
      document.getElementById('reg-password').value = '';
      setTimeout(() => showTab('login'), 900);
    } else {
      showMsg('reg-msg', json.error || 'Registration failed', 'error');
    }
  } catch {
    showMsg('reg-msg', 'Connection error. Is the server running?', 'error');
  } finally {
    btn.disabled = false;
    btn.classList.remove('loading');
    btn.textContent = 'Create Account';
  }
}

// Redirect to dashboard if an active session cookie already exists
(async function checkExistingSession() {
  try {
    const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
    if (res.ok) {
      window.location.href = '/dashboard.html';
    }
  } catch {
    // Ignore when offline
  }
})();
