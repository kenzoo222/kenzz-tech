// Change the status of one order.
import { json, fail, requireSession, sameOrigin, readJson, nowIso } from '../../../_lib/core.js';
import { STATUSES, rowOut } from './index.js';

export async function onRequestPatch({ request, env, params }) {
  if (!sameOrigin(request)) return fail('forbidden', 403);
  if (!(await requireSession(request, env))) return fail('session', 401);
  const body = await readJson(request);
  if (!body || STATUSES.indexOf(String(body.status)) < 0) return fail('invalid');
  const id = Number(params.id);
  if (!Number.isInteger(id) || id < 1) return fail('invalid', 404);
  try {
    const updated = await env.DB.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?')
      .bind(String(body.status), nowIso(), id).run();
    if (!updated.meta || updated.meta.changes !== 1) return fail('invalid', 404);
    const row = await env.DB.prepare(
      'SELECT id, code, name, phone, address, email, payment, items, items_summary, total, status, created_at, updated_at ' +
      'FROM orders WHERE id = ?'
    ).bind(id).first();
    return json({ ok: true, order: rowOut(row) });
  } catch (e) {
    return fail('unavailable', 503);
  }
}

export async function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
