import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { api } from './client-api';

/** Asks for the passkey and returns its answer, for the server to check. */
export async function askPasskey() {
  const options = await api<Parameters<typeof startAuthentication>[0]['optionsJSON']>('/auth/login/options', { method: 'POST' });
  return startAuthentication({ optionsJSON: options });
}

export async function signIn(remember = true) {
  await api('/auth/login/verify', { method: 'POST', body: { response: await askPasskey(), remember } });
}

export async function makePasskey(who: { displayName?: string; key?: string; recover?: boolean } = {}) {
  const options = await api<Parameters<typeof startRegistration>[0]['optionsJSON']>('/auth/register/options', { method: 'POST', body: who });
  await api('/auth/register/verify', { method: 'POST', body: { ...who, response: await startRegistration({ optionsJSON: options }) } });
}
