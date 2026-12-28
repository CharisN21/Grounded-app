// App lock: Face ID / Touch ID / Windows Hello through WebAuthn, with a PIN as a fallback.
// Everything stays on this device. There is no server: the passkey's signature is checked here,
// against the public key saved when the lock was set up.
//
// This is a privacy screen, not encryption. It stops someone who picks up an unlocked phone from
// reading entries; it does not protect the stored data from someone with the device and developer tools.

import { mode } from './db';

export interface LockConfig {
  v: 1;
  /** Passkey made with Face ID / Touch ID, or null when only the PIN is used. */
  credId: string | null; // base64url
  publicKey: string | null; // SPKI, base64url
  alg: number | null; // COSE: -7 ES256, -257 RS256
  pinSalt: string; // base64url
  pinHash: string; // base64url, PBKDF2-SHA256
  /** Lock again after the app has been in the background this many minutes. 0 = every time. */
  minutes: number;
}

const KEY = `grounded:${mode}:lock`;
const HIDDEN_AT = `grounded:${mode}:hidden-at`;
const FAILS = `grounded:${mode}:lock-fails`;
export const PIN_ITERATIONS = 150_000;
export const LOCK_DELAYS = [0, 1, 5, 15] as const;

// ───────────── storage ─────────────

export function readLock(): LockConfig | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as LockConfig;
    return c && c.v === 1 && typeof c.pinHash === 'string' ? c : null;
  } catch {
    return null;
  }
}

export function writeLock(c: LockConfig | null) {
  if (c) localStorage.setItem(KEY, JSON.stringify(c));
  else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event('grounded:lock-changed'));
}

/** Remember when the app went to the background, so it can lock on return. */
export function noteHidden(now = Date.now()) {
  sessionStorage.setItem(HIDDEN_AT, String(now));
}

export function shouldRelock(c: LockConfig, now = Date.now()): boolean {
  const at = Number(sessionStorage.getItem(HIDDEN_AT) || 0);
  if (!at) return false;
  return now - at >= c.minutes * 60_000;
}

export function clearHidden() {
  sessionStorage.removeItem(HIDDEN_AT);
}

// ───────────── encoding ─────────────

export const b64u = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export const unb64u = (s: string): Uint8Array<ArrayBuffer> => {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const random = (n: number) => crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n)));

// ───────────── PIN ─────────────

export const validPin = (pin: string) => /^\d{4,8}$/.test(pin);

export async function hashPin(pin: string, salt: Uint8Array<ArrayBuffer>, iterations = PIN_ITERATIONS): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return b64u(bits);
}

export async function makePin(pin: string): Promise<{ pinSalt: string; pinHash: string }> {
  const salt = random(16);
  return { pinSalt: b64u(salt), pinHash: await hashPin(pin, salt) };
}

export async function checkPin(c: LockConfig, pin: string): Promise<boolean> {
  const h = await hashPin(pin, unb64u(c.pinSalt));
  // constant-time compare
  if (h.length !== c.pinHash.length) return false;
  let d = 0;
  for (let i = 0; i < h.length; i++) d |= h.charCodeAt(i) ^ c.pinHash.charCodeAt(i);
  return d === 0;
}

/** After 5 wrong PINs, wait 30 s, then 60 s, … (at most 5 min). Returns ms left to wait. */
export function pinWait(now = Date.now()): number {
  const f = JSON.parse(localStorage.getItem(FAILS) || '{"n":0,"at":0}') as { n: number; at: number };
  if (f.n < 5) return 0;
  const wait = Math.min(300_000, 30_000 * 2 ** (f.n - 5));
  return Math.max(0, f.at + wait - now);
}
export function notePinFail(now = Date.now()) {
  const f = JSON.parse(localStorage.getItem(FAILS) || '{"n":0,"at":0}') as { n: number; at: number };
  localStorage.setItem(FAILS, JSON.stringify({ n: f.n + 1, at: now }));
}
export const clearPinFails = () => localStorage.removeItem(FAILS);

// ───────────── Face ID / Touch ID (WebAuthn platform authenticator) ─────────────

export async function biometricAvailable(): Promise<boolean> {
  try {
    return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

/** The name people know the device's own check by. */
export function biometricName(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'Face ID';
  if (/Macintosh/.test(ua)) return 'Touch ID';
  if (/Windows/.test(ua)) return 'Windows Hello';
  return 'your device lock';
}

export async function registerBiometric(): Promise<Pick<LockConfig, 'credId' | 'publicKey' | 'alg'>> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      rp: { name: 'Grounded' },
      user: { id: random(16), name: 'Grounded', displayName: 'Grounded' },
      challenge: random(32),
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      attestation: 'none',
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error('No passkey was made.');
  const r = cred.response as AuthenticatorAttestationResponse;
  const spki = typeof r.getPublicKey === 'function' ? r.getPublicKey() : null;
  const alg = typeof r.getPublicKeyAlgorithm === 'function' ? r.getPublicKeyAlgorithm() : null;
  return { credId: b64u(cred.rawId), publicKey: spki ? b64u(spki) : null, alg };
}

/** Asks for Face ID / Touch ID and checks the answer here, on the device. */
export async function verifyBiometric(c: LockConfig, signal?: AbortSignal): Promise<boolean> {
  if (!c.credId) return false;
  const challenge = random(32);
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [{ type: 'public-key', id: unb64u(c.credId), transports: ['internal'] }],
      userVerification: 'required',
      timeout: 60_000,
    },
    signal,
  })) as PublicKeyCredential | null;
  if (!cred || b64u(cred.rawId) !== c.credId) return false;
  const r = cred.response as AuthenticatorAssertionResponse;
  return checkAssertion(c, challenge, new Uint8Array(r.clientDataJSON), new Uint8Array(r.authenticatorData), new Uint8Array(r.signature), location.origin);
}

export async function checkAssertion(
  c: Pick<LockConfig, 'publicKey' | 'alg'>,
  challenge: Uint8Array,
  clientDataJSON: Uint8Array<ArrayBuffer>,
  authData: Uint8Array<ArrayBuffer>,
  signature: Uint8Array<ArrayBuffer>,
  origin: string,
): Promise<boolean> {
  const client = JSON.parse(new TextDecoder().decode(clientDataJSON)) as { type: string; challenge: string; origin: string };
  if (client.type !== 'webauthn.get' || client.challenge !== b64u(challenge) || client.origin !== origin) return false;
  // flags: bit 0 user present, bit 2 user verified (Face ID / passcode)
  const flags = authData[32];
  if (!(flags & 0x01) || !(flags & 0x04)) return false;
  if (!c.publicKey || c.alg == null) return true; // browser gave no key at setup: the platform's own check stands
  const clientHash = new Uint8Array(await crypto.subtle.digest('SHA-256', clientDataJSON));
  const signed = new Uint8Array(new ArrayBuffer(authData.length + clientHash.length));
  signed.set(authData);
  signed.set(clientHash, authData.length);
  if (c.alg === -7) {
    const key = await crypto.subtle.importKey('spki', unb64u(c.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToRaw(signature), signed);
  }
  if (c.alg === -257) {
    const key = await crypto.subtle.importKey('spki', unb64u(c.publicKey), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signed);
  }
  return false;
}

/** WebAuthn ECDSA signatures are DER; WebCrypto wants r‖s, 32 bytes each. */
export function derToRaw(der: Uint8Array): Uint8Array<ArrayBuffer> {
  if (der[0] !== 0x30) throw new Error('Not a DER signature');
  let i = 2;
  const read = () => {
    if (der[i] !== 0x02) throw new Error('Bad DER');
    const len = der[i + 1];
    let v = der.slice(i + 2, i + 2 + len);
    i += 2 + len;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    const out = new Uint8Array(32);
    out.set(v, 32 - v.length);
    return out;
  };
  const r = read();
  const s = read();
  const raw = new Uint8Array(new ArrayBuffer(64));
  raw.set(r);
  raw.set(s, 32);
  return raw;
}
