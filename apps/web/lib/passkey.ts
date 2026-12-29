import { startAuthentication } from '@simplewebauthn/browser';
import { api } from './client-api';

/** Asks for the passkey and returns its answer, for the server to check. */
export async function askPasskey() {
  const options = await api<Parameters<typeof startAuthentication>[0]['optionsJSON']>('/auth/login/options', { method: 'POST' });
  return startAuthentication({ optionsJSON: options });
}

export async function signIn() {
  await api('/auth/login/verify', { method: 'POST', body: { response: await askPasskey() } });
}
