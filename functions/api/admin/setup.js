// One-time activation: the owner's code plus an email and password create the account.
import {
  json, fail, sameOrigin, clientKey, throttle, noteFailure, clearFailures,
  codeMatches, hashPassword, createSession, sessionCookie, readJson, nowIso,
} from '../../_lib/core.js';

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return fail('forbidden', 403);
  if (!env.SESSION_SECRET) return fail('setup_unavailable', 503);
  const key = clientKey(request, 'setup');
  try {
    if (await throttle(env, key, 12, 900)) return fail('limited', 429);
  } catch (e) {
    return fail('unavailable', 503);
  }
  const body = await readJson(request);
  if (!body) return fail('invalid');
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const code = String(body.code || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) return fail('invalid');
  if (password.length < 12 || password.length > 200) return fail('password_short');
  if (code.replace(/[^A-Za-z0-9]/g, '').length < 8) return fail('invalid_code');

  const used = await env.DB.prepare("SELECT value FROM settings WHERE key = 'activation_used_at'").first();
  const users = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
  if ((used && used.value) || (users && users.n > 0)) return fail('setup_done', 409);

  const stored = await env.DB.prepare("SELECT value FROM settings WHERE key = 'activation_hash'").first();
  if (!stored || !stored.value) return fail('setup_unavailable', 503);
  if (!(await codeMatches(code, stored.value))) {
    await noteFailure(env, key, 900);
    return fail('invalid_code', 400);
  }

  // Claim the code before creating the account so a second attempt cannot reuse it.
  const claim = await env.DB.prepare(
    "UPDATE settings SET value = ? WHERE key = 'activation_used_at' AND value = ''"
  ).bind(nowIso()).run();
  if (!claim.meta || claim.meta.changes !== 1) return fail('setup_done', 409);

  let uid = null;
  try {
    const hash = await hashPassword(password);
    const created = await env.DB.prepare(
      'INSERT INTO users (email, password_hash, created_at) VALUES (?, ?, ?)'
    ).bind(email, hash, nowIso()).run();
    uid = created.meta && created.meta.last_row_id;
  } catch (e) {
    await env.DB.prepare("UPDATE settings SET value = '' WHERE key = 'activation_used_at'").run();
    return fail('setup_done', 409);
  }
  if (!uid) {
    const row = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    uid = row && row.id;
  }
  if (!uid) return fail('unavailable', 503);
  await clearFailures(env, key);
  const token = await createSession(uid, env.SESSION_SECRET);
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(token) });
}

export async function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
