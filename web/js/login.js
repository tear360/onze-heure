import { authApi } from './auth.js';

const form = document.getElementById('loginForm');
const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const totpInput = document.getElementById('totp');
const errorNode = document.getElementById('loginError');
const submitBtn = document.getElementById('submitBtn');
const stepCredentials = document.getElementById('stepCredentials');
const stepTotp = document.getElementById('stepTotp');
const backButton = document.getElementById('backToCredentials');
const togglePassword = document.getElementById('togglePassword');

const params = new URLSearchParams(location.search);
const nextUrl = (() => {
  const target = params.get('next');
  if (!target || !target.startsWith('/') || target.startsWith('//')) return '/';
  return target;
})();

let awaitingTotp = false;
let busy = false;

function showError(message) {
  errorNode.textContent = message;
  errorNode.hidden = false;
}

function clearError() {
  errorNode.hidden = true;
}

function setBusy(value, label) {
  busy = value;
  submitBtn.disabled = value;
  submitBtn.textContent = label;
}

togglePassword.addEventListener('click', () => {
  const visible = passwordInput.type === 'text';
  passwordInput.type = visible ? 'password' : 'text';
  togglePassword.textContent = visible ? 'Afficher' : 'Masquer';
});

backButton.addEventListener('click', () => {
  awaitingTotp = false;
  stepTotp.hidden = true;
  stepCredentials.hidden = false;
  submitBtn.textContent = 'Se connecter';
  totpInput.value = '';
  clearError();
  passwordInput.focus();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  clearError();

  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  if (!username || !password) {
    showError('Renseigne ton identifiant et ton mot de passe.');
    return;
  }

  if (awaitingTotp && !/^\d{6}$/.test(totpInput.value.replace(/\s+/g, ''))) {
    showError('Le code doit contenir 6 chiffres.');
    totpInput.focus();
    return;
  }

  setBusy(true, awaitingTotp ? 'Vérification…' : 'Connexion…');

  try {
    const payload = { username, password };
    if (awaitingTotp) payload.code = totpInput.value.replace(/\s+/g, '');

    const result = await authApi.login(payload);

    if (result.totpRequired) {
      awaitingTotp = true;
      stepCredentials.hidden = true;
      stepTotp.hidden = false;
      submitBtn.textContent = 'Vérifier';
      setBusy(false, 'Vérifier');
      totpInput.focus();
      return;
    }

    setBusy(true, 'Ouverture…');
    location.replace(nextUrl);
  } catch (error) {
    showError(error.message || 'Connexion impossible.');
    setBusy(false, awaitingTotp ? 'Vérifier' : 'Se connecter');
    if (awaitingTotp) totpInput.select();
    else passwordInput.select();
  }
});

totpInput.addEventListener('input', () => {
  totpInput.value = totpInput.value.replace(/[^\d ]/g, '').slice(0, 7);
});

/* Si une session est déjà ouverte, on ne reste pas sur la page de connexion. */
authApi.me()
  .then((me) => {
    if (me.authenticated) location.replace(nextUrl);
  })
  .catch(() => {});

usernameInput.focus();
