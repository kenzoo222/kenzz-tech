// Add a product.
import { json, fail, requireSession, sameOrigin, readJson, nowIso } from '../../../_lib/core.js';
import { validateProduct, listAll, isPhoto } from '../../../_lib/products.js';

function newId() {
  return 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return fail('forbidden', 403);
  if (!(await requireSession(request, env))) return fail('session', 401);
  const body = await readJson(request);
  const parsed = validateProduct(body);
  if (parsed.error) return fail(parsed.error);
  const p = parsed.value;
  try {
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM products').first();
    if (count && count.n >= 400) return fail('limit', 409);
    const max = await env.DB.prepare('SELECT COALESCE(MAX(position), 0) AS m FROM products').first();
    const id = newId();
    await env.DB.prepare(
      'INSERT INTO products (id, position, name, cpu, gen, ram, ssd, gpu, qty, price, old_price, icon, photo, photos, visible, updated) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(
      id, (max ? max.m : 0) + 1, p.name, p.cpu, p.gen, p.ram, p.ssd, p.gpu, p.qty, p.price,
      p.old_price, p.icon, p.photo,
      JSON.stringify(Array.isArray(body.photos) ? body.photos.filter(isPhoto) : []), p.visible, nowIso()
    ).run();
    return json({ ok: true, id, products: await listAll(env) });
  } catch (e) {
    return fail('unavailable', 503);
  }
}

export async function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
