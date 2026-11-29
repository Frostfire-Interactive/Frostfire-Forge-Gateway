(() => {
  // The dashboard has no login of its own. It opens for an admin account
  // that is signed in on the website and holds server.gateway or
  // server.*; everyone else is pointed at the website login.
  interface Session {
    state?: string;
    username?: string;
    loginUrl?: string;
  }

  const statusText = document.getElementById('status-text') as HTMLElement;
  const errorMessage = document.getElementById('error-message') as HTMLElement;
  const accountRow = document.getElementById('account-row') as HTMLElement;
  const accountName = document.getElementById('account-name') as HTMLElement;
  const openButton = document.getElementById('open-button') as HTMLButtonElement;
  const loginLink = document.getElementById('login-link') as HTMLAnchorElement;
  const switchLink = document.getElementById('switch-link') as HTMLAnchorElement;

  // Set after "Logout" on the dashboard, so the page does not sign
  // straight back in.
  const signedOut = new URLSearchParams(location.search).has('signedout');

  function showError(message: string): void {
    errorMessage.textContent = message;
    errorMessage.classList.add('show');
  }

  function show(element: HTMLElement, visible: boolean): void {
    element.classList.toggle('hidden', !visible);
  }

  function render(session: Session): void {
    const signedIn = !!session.username;
    const allowed = session.state === 'allowed';

    loginLink.href = session.loginUrl || '/';
    switchLink.href = session.loginUrl || '/';
    const name = session.username || '';
    accountName.textContent = name.charAt(0).toUpperCase() + name.slice(1);

    show(accountRow, signedIn);
    show(openButton, allowed);
    show(loginLink, !signedIn);
    show(switchLink, signedIn);

    if (session.state === 'signed-out') {
      statusText.textContent = 'Log in with an admin account to open the dashboard.';
    } else if (session.state === 'forbidden') {
      statusText.textContent = 'This account cannot open the dashboard. It must be an admin with the server.gateway or server.* permission.';
    } else if (allowed) {
      statusText.textContent = signedOut ? 'You left the dashboard. Open it again whenever you are ready.' : 'Opening the dashboard...';
    } else {
      statusText.textContent = 'Your sign-in could not be checked.';
      showError('The gateway could not reach the account database. Try again in a moment.');
    }
  }

  async function openDashboard(): Promise<void> {
    openButton.disabled = true;
    errorMessage.classList.remove('show');
    try {
      const response = await fetch('/api/login', { method: 'POST' });
      if (response.ok) {
        window.location.href = '/dashboard';
        return;
      }
      const data: { error?: string } = await response.json().catch(() => ({}));
      showError(data.error || 'The dashboard could not be opened.');
    } catch {
      showError('Network error. Please try again.');
    }
    openButton.disabled = false;
    statusText.textContent = 'The dashboard did not open.';
  }

  async function init(): Promise<void> {
    let session: Session;
    try {
      const response = await fetch('/api/session', { cache: 'no-store' });
      session = await response.json();
    } catch {
      session = { state: 'error' };
    }
    render(session);
    if (session.state === 'allowed' && !signedOut) openDashboard();
  }

  openButton.addEventListener('click', openDashboard);
  init();
})();
