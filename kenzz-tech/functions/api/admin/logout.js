import { json, fail, sameOrigin, clearedCookie } from '../../_lib/core.js';

export async function onRequestPost({ request }) {
  if (!sameOrigin(request)) return fail('forbidden', 403);
  return json({ ok: true }, 200, { 'Set-Cookie': clearedCookie() });
}

export async function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
