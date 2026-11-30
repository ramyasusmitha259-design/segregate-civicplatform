import type { User } from 'firebase/auth';

interface FixtureSession {
  username: string;
  email: string;
  token: string;
}

const key = 'segregate-e2e-session';
const listeners = new Set<(user: User | null) => void>();
const readUser = (): User | null => {
  const saved = sessionStorage.getItem(key);
  if (!saved) return null;
  const { username, email, token }: FixtureSession = JSON.parse(saved);
  return { uid: username, email, displayName: username, getIdToken: async () => token } as User;
};

export function subscribeToAuthState(callback: (user: User | null) => void) {
  listeners.add(callback);
  callback(readUser());
  return () => { listeners.delete(callback); };
}

export async function logoutUser() {
  sessionStorage.removeItem(key);
  listeners.forEach((callback) => callback(null));
}

export async function loginWithGoogle(): Promise<User | null> {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'Local test sign-in');
  dialog.innerHTML = `
    <form style="display:grid;gap:12px;padding:16px">
      <label>Username <input name="username" required></label>
      <label>Password <input name="password" type="password" required></label>
      <button type="submit">Sign in to test account</button>
      <button type="button">Cancel test sign-in</button>
      <output role="alert"></output>
    </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form')!;
  const output = dialog.querySelector('output')!;
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(readUser());
    }, { once: true });
    dialog.querySelector('button[type="button"]')!.addEventListener('click', () => dialog.close());
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const response = await fetch('/__test/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      if (!response.ok) {
        output.textContent = 'Invalid test credentials';
        return;
      }
      sessionStorage.setItem(key, JSON.stringify(await response.json()));
      listeners.forEach((callback) => callback(readUser()));
      dialog.close();
    });
    dialog.showModal();
  });
}
