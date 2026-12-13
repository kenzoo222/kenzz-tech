// Email + password sign-in for the owner.
import {
  json, fail, sameOrigin, clientKey, throttle, noteFailure, clearFailures,
  verifyPassword, createSession, sessionCookie, readJson,
} from '../../_lib/core.js';

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return fail('forbidden', 403);
  if (!env.SESSION_SECRET) return fail('setup_unavailable', 503);
  const body = await readJson(request);
  if (!body) return fail('invalid');
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!email || !password || password.length > 200) return fail('credentials', 401);
  const ipKey = clientKey(request, 'login');
  const accountKey = clientKey(request, 'login:' + email.slice(0, 120));
  try {
    if (await throttle(env, ipKey, 15, 900) || await throttle(env, accountKey, 8, 900)) return fail('limited', 429);
  } catch (e) {
    return fail('unavailable', 503);
  }
  let user = null;
  try {
    user = await env.DB.prepare('SELECT id, password_hash FROM users WHERE email = ?').bind(email).first();
  } catch (e) {
    return fail('unavailable', 503);
  }
  const ok = user ? await verifyPassword(password, user.password_hash) : false;
  if (!ok) {
    await noteFailure(env, ipKey, 900);
    await noteFailure(env, accountKey, 900);
    return fail('credentials', 401);
  }
  await clearFailures(env, ipKey);
  await clearFailures(env, accountKey);
  const token = await createSession(user.id, env.SESSION_SECRET);
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(token) });
}

export async function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
