// Move one product up or down in the shelf order.
import { json, fail, requireSession, sameOrigin, readJson, nowIso } from '../../_lib/core.js';
import { listAll } from '../../_lib/products.js';

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return fail('forbidden', 403);
  if (!(await requireSession(request, env))) return fail('session', 401);
  const body = await readJson(request);
  if (!body || typeof body.id !== 'string' || (body.dir !== 'up' && body.dir !== 'down')) return fail('invalid');
  try {
    const row = await env.DB.prepare('SELECT id, updated FROM products WHERE id = ?').bind(body.id).first();
    if (!row) return fail('invalid', 404);
    if (body.updated && body.updated !== row.updated) return fail('stale', 409);
    const { results } = await env.DB.prepare('SELECT id FROM products ORDER BY position ASC, id ASC').all();
    const ids = (results || []).map((r) => r.id);
    const from = ids.indexOf(body.id);
    if (from < 0) return fail('invalid', 404);
    const to = body.dir === 'up' ? from - 1 : from + 1;
    if (to < 0 || to >= ids.length) return json({ ok: true, products: await listAll(env) });
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    const stamp = nowIso();
    await env.DB.batch(ids.map((id, index) =>
      env.DB.prepare('UPDATE products SET position = ?, updated = ? WHERE id = ?').bind(index + 1, stamp, id)
    ));
    return json({ ok: true, products: await listAll(env) });
  } catch (e) {
    return fail('unavailable', 503);
  }
}

export async function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
