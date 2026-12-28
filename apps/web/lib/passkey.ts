import { startAuthentication } from '@simplewebauthn/browser';
import { api } from './client-api';

export async function signIn() {
  const options = await api<Parameters<typeof startAuthentication>[0]['optionsJSON']>('/auth/login/options', { method: 'POST' });
  const response = await startAuthentication({ optionsJSON: options });
  await api('/auth/login/verify', { method: 'POST', body: { response } });
}
