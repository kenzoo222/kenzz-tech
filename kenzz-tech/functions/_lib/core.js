// Shared helpers for the Kenzz Tech API: JSON responses, password hashing,
// signed session cookies, rate limiting and the auth guard.

const enc = new TextEncoder();
const dec = new TextDecoder();

export const SESSION_COOKIE = 'kenzz_admin';
const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
// Workers' WebCrypto rejects PBKDF2 iteration counts above 100000.
const PBKDF2_ITERATIONS = 100000;
const CODE_ITERATIONS = 60000;

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      ...headers,
    },
  });
}

export function fail(code, status = 400) {
  return json({ error: code }, status);
}

function bytesToB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function b64ToBytes(text) {
  let s = String(text).replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function b64url(bytes) {
  return bytesToB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlEncode(text) {
  return b64url(enc.encode(text));
}

function b64urlDecode(text) {
  return dec.decode(b64ToBytes(text));
}

function sameBytes(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function sameText(a, b) {
  const x = enc.encode(String(a));
  const y = enc.encode(String(b));
  return sameBytes(x, y);
}

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return 'pbkdf2$' + PBKDF2_ITERATIONS + '$' + bytesToB64(salt) + '$' + bytesToB64(hash);
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 1000) return false;
  let salt, expected;
  try {
    salt = b64ToBytes(parts[2]);
    expected = b64ToBytes(parts[3]);
  } catch (e) {
    return false;
  }
  const actual = await pbkdf2(password, salt, iterations);
  return sameBytes(actual, expected);
}

export function normalizeCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// The activation code is only ever stored as a hash, so the database copy cannot be used to sign in.
export async function hashCode(code) {
  const salt = enc.encode('kenzz-tech-activation-v1');
  const hash = await pbkdf2(normalizeCode(code), salt, CODE_ITERATIONS);
  return bytesToB64(hash);
}

export async function codeMatches(code, storedHash) {
  if (!storedHash) return false;
  const given = await hashCode(code);
  return sameText(given, storedHash);
}

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function createSession(uid, secret) {
  const payload = b64urlEncode(JSON.stringify({ u: uid, e: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE }));
  const key = await hmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(payload)));
  return payload + '.' + b64url(sig);
}

export async function readSession(request, secret) {
  if (!secret) return null;
  const raw = getCookie(request, SESSION_COOKIE);
  if (!raw) return null;
  const dot = raw.lastIndexOf('.');
  if (dot < 1) return null;
  const payload = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  let ok = false;
  try {
    const key = await hmacKey(secret);
    ok = await crypto.subtle.verify('HMAC', key, b64ToBytes(sig), enc.encode(payload));
  } catch (e) {
    return null;
  }
  if (!ok) return null;
  let data;
  try {
    data = JSON.parse(b64urlDecode(payload));
  } catch (e) {
    return null;
  }
  if (!data || !data.u || !data.e || data.e < Math.floor(Date.now() / 1000)) return null;
  return data;
}

export function getCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  const parts = header.split(';');
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

export function sessionCookie(token) {
  return SESSION_COOKIE + '=' + token + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + SESSION_MAX_AGE;
}

export function clearedCookie() {
  return SESSION_COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
}

// Writes are only accepted from this site's own pages.
export function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return request.method === 'GET' || request.method === 'HEAD';
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch (e) {
    return false;
  }
}

export function clientKey(request, prefix) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  return prefix + ':' + ip;
}

export async function throttle(env, key, limit, windowSec) {
  const row = await env.DB.prepare('SELECT count, first_at FROM auth_attempts WHERE key = ?').bind(key).first();
  if (!row) return false;
  const now = Math.floor(Date.now() / 1000);
  return now - row.first_at < windowSec && row.count >= limit;
}

export async function noteFailure(env, key, windowSec) {
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    'INSERT INTO auth_attempts (key, count, first_at) VALUES (?, 1, ?) ' +
    'ON CONFLICT(key) DO UPDATE SET ' +
    'count = CASE WHEN ? - first_at < ? THEN count + 1 ELSE 1 END, ' +
    'first_at = CASE WHEN ? - first_at < ? THEN first_at ELSE ? END'
  ).bind(key, now, now, windowSec, now, windowSec, now).run();
}

export async function clearFailures(env, key) {
  await env.DB.prepare('DELETE FROM auth_attempts WHERE key = ?').bind(key).run();
}

export async function requireSession(request, env) {
  if (!env.SESSION_SECRET) return null;
  return readSession(request, env.SESSION_SECRET);
}

export async function readJson(request) {
  const type = request.headers.get('Content-Type') || '';
  if (type.indexOf('application/json') < 0) return null;
  const text = await request.text();
  if (text.length > 20000) return null;
  try {
    const data = JSON.parse(text);
    return data && typeof data === 'object' ? data : null;
  } catch (e) {
    return null;
  }
}

export function nowIso() {
  return new Date().toISOString();
}
