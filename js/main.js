function showLoggedOutNav() {
  document.querySelector('#nav-account-trigger')?.classList.remove('hidden');
  document.querySelector('#nav-account-logged-in')?.classList.add('hidden');
}

function showLoggedInNav(user) {
  document.querySelector('#nav-account-trigger')?.classList.add('hidden');
  document.querySelector('#nav-account-logged-in')?.classList.remove('hidden');

  const displayName = user.user_metadata?.full_name || user.email;
  const emailEl = document.querySelector('#nav-account-email');
  if (emailEl) emailEl.textContent = displayName;

  const avatarUrl = user.user_metadata?.avatar_url;
  const avatarEl = document.querySelector('#nav-account-avatar');
  if (avatarEl) {
    if (avatarUrl) {
      avatarEl.src = avatarUrl;
      avatarEl.alt = displayName;
      avatarEl.classList.remove('hidden');
    } else {
      avatarEl.classList.add('hidden');
      avatarEl.src = '';
    }
  }
}

async function refreshAccountNav() {
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (user) {
    showLoggedInNav(user);

    // Consumes the checkout gate's flag (set in js/cart.js). This runs
    // both right after an in-page login/signup succeeds AND on the page
    // load that follows a "Continue with Google" redirect, so it's the
    // one place that needs to know about the pending checkout intent.
    if (sessionStorage.getItem('pendingCheckout') === 'true') {
      sessionStorage.removeItem('pendingCheckout');
      proceedToCheckout();
    }
  } else {
    showLoggedOutNav();
  }
}

function setAuthMode(mode) {
  const form = document.querySelector('#auth-modal-form');
  if (!form) return;

  form.dataset.mode = mode;

  document.querySelectorAll('.auth-tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.mode === mode);
  });

  document.querySelector('#auth-modal-submit').textContent = mode === 'signup' ? 'Sign Up' : 'Log In';
  document.querySelector('#auth-modal-error')?.classList.add('hidden');
  document.querySelector('#auth-modal-notice')?.classList.add('hidden');
}

function openAuthModal(mode) {
  const overlay = document.querySelector('#auth-modal-overlay');
  if (!overlay) return;

  overlay.classList.remove('hidden');
  document.body.classList.add('modal-open');
  setAuthMode(mode || 'login');
  document.querySelector('#auth-email')?.focus();
}

function closeAuthModal() {
  const overlay = document.querySelector('#auth-modal-overlay');
  if (!overlay) return;

  overlay.classList.add('hidden');
  document.body.classList.remove('modal-open');
  document.querySelector('#auth-modal-form')?.reset();
  document.querySelector('#auth-modal-error')?.classList.add('hidden');
  document.querySelector('#auth-modal-notice')?.classList.add('hidden');
}

// Used only for the "user backed out without logging in" paths (X,
// backdrop, Escape) - clears any pending-checkout intent so a later,
// unrelated login (e.g. via the nav trigger) doesn't get redirected into
// checkout. The success path in the submit handler below calls
// closeAuthModal() directly instead, since it needs that flag to survive
// long enough for refreshAccountNav() to consume it.
function cancelAuthModal() {
  sessionStorage.removeItem('pendingCheckout');
  closeAuthModal();
}

function wireAuthModal() {
  const overlay = document.querySelector('#auth-modal-overlay');
  const form = document.querySelector('#auth-modal-form');
  if (!overlay || !form) return;

  document.querySelector('#nav-account-trigger')?.addEventListener('click', () => {
    sessionStorage.removeItem('pendingCheckout');
    openAuthModal('login');
  });
  document.querySelector('#auth-modal-close')?.addEventListener('click', cancelAuthModal);
  document.querySelector('#nav-logout-btn')?.addEventListener('click', async () => {
    await supabaseClient.auth.signOut();
    showLoggedOutNav();
  });

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) cancelAuthModal();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !overlay.classList.contains('hidden')) cancelAuthModal();
  });

  document.querySelectorAll('.auth-tab').forEach((tab) => {
    tab.addEventListener('click', () => setAuthMode(tab.dataset.mode));
  });

  document.querySelector('#google-signin-btn')?.addEventListener('click', async () => {
    const errorEl = document.querySelector('#auth-modal-error');
    errorEl?.classList.add('hidden');

    // signInWithOAuth() redirects the whole page to Google, then Google
    // redirects back to redirectTo - it does not open a popup. If the user
    // backs out on Google's side, they just return via browser navigation
    // to a page that still works normally; the only failure this can
    // report directly is one that happens before the redirect even starts
    // (e.g. misconfiguration, network error).
    const { error } = await supabaseClient.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.href },
    });

    if (error) {
      console.error('Google sign-in failed:', error);
      if (errorEl) {
        errorEl.textContent = error.message;
        errorEl.classList.remove('hidden');
      }
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const mode = form.dataset.mode || 'login';
    const email = document.querySelector('#auth-email').value;
    const password = document.querySelector('#auth-password').value;
    const errorEl = document.querySelector('#auth-modal-error');
    const noticeEl = document.querySelector('#auth-modal-notice');
    errorEl.classList.add('hidden');
    noticeEl.classList.add('hidden');

    const submitBtn = document.querySelector('#auth-modal-submit');
    submitBtn.disabled = true;
    submitBtn.textContent = mode === 'signup' ? 'Signing Up...' : 'Logging In...';

    const { data, error } = mode === 'signup'
      ? await supabaseClient.auth.signUp({ email, password })
      : await supabaseClient.auth.signInWithPassword({ email, password });

    submitBtn.disabled = false;
    submitBtn.textContent = mode === 'signup' ? 'Sign Up' : 'Log In';

    if (error) {
      errorEl.textContent = error.message;
      errorEl.classList.remove('hidden');
      return;
    }

    // If the Supabase project requires email confirmation, signUp() succeeds
    // but returns no session yet - there's nothing to log in to until the
    // user clicks the confirmation link in their inbox.
    if (mode === 'signup' && !data.session) {
      noticeEl.textContent = 'Check your email to confirm your account, then log in.';
      noticeEl.classList.remove('hidden');
      return;
    }

    closeAuthModal();
    refreshAccountNav();
  });
}

function wireContactForm() {
  const form = document.querySelector('#contact-form');
  if (!form) return;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const name = document.querySelector('#contact-name').value;
    const email = document.querySelector('#contact-email').value;
    const message = document.querySelector('#contact-message').value;

    const errorEl = document.querySelector('#contact-form-error');
    const successEl = document.querySelector('#contact-form-success');
    errorEl.classList.add('hidden');
    successEl.classList.add('hidden');

    const submitBtn = document.querySelector('#contact-form-submit');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending...';

    try {
      await sendNotificationEmail('contact', { name, email, message });
      successEl.textContent = 'Thanks, your message has been sent!';
      successEl.classList.remove('hidden');
      form.reset();
    } catch (err) {
      console.error('Failed to send contact message:', err);
      errorEl.textContent = "Sorry, we couldn't send your message. Please try again or email us directly.";
      errorEl.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send Message';
    }
  });
}

function updateNavClock() {
  const dateEl = document.querySelector('.nav-clock-date');
  const timeEl = document.querySelector('.nav-clock-time');
  if (!dateEl || !timeEl) return;

  const now = new Date();
  dateEl.textContent = now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  timeEl.textContent = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true });
}

function wireNavClock() {
  if (!document.querySelector('#nav-clock')) return;

  updateNavClock();
  setInterval(updateNavClock, 1000);
}

function updateFooterYear() {
  const yearEl = document.querySelector('#footer-year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();
}

document.addEventListener('DOMContentLoaded', () => {
  wireAuthModal();
  refreshAccountNav();
  wireContactForm();
  wireNavClock();
  updateFooterYear();
});
