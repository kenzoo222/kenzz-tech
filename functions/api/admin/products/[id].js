// Update, hide/show or delete one product.
import { json, fail, requireSession, sameOrigin, readJson, nowIso } from '../../../_lib/core.js';
import { validateProduct, listAll, isPhoto, parsePhotos } from '../../../_lib/products.js';
import { dropImage } from '../../../_lib/images.js';

async function load(env, id) {
  return env.DB.prepare('SELECT id, updated FROM products WHERE id = ?').bind(id).first();
}

export async function onRequestPut({ request, env, params }) {
  if (!sameOrigin(request)) return fail('forbidden', 403);
  if (!(await requireSession(request, env))) return fail('session', 401);
  const body = await readJson(request);
  if (!body) return fail('invalid');
  const parsed = validateProduct(body);
  if (parsed.error) return fail(parsed.error);
  const p = parsed.value;
  try {
    const row = await load(env, params.id);
    if (!row) return fail('invalid', 404);
    if (body.updated && body.updated !== row.updated) return fail('stale', 409);
    const current = await env.DB.prepare('SELECT photo, photos FROM products WHERE id = ?').bind(params.id).first();
    const beforePhotos = current ? parsePhotos(current.photos) : [];
    const nextPhotos = Array.isArray(body.photos) ? body.photos.filter(isPhoto) : beforePhotos;
    const photos = JSON.stringify(nextPhotos);
    const before = current ? current.photo : '';
    await env.DB.prepare(
      'UPDATE products SET name = ?, cpu = ?, gen = ?, ram = ?, ssd = ?, gpu = ?, qty = ?, price = ?, ' +
      'old_price = ?, photo = ?, photos = ?, visible = ?, updated = ? WHERE id = ?'
    ).bind(
      p.name, p.cpu, p.gen, p.ram, p.ssd, p.gpu, p.qty, p.price, p.old_price, p.photo,
      photos, p.visible, nowIso(), params.id
    ).run();
    if (before && before !== p.photo) await dropImage(env, before);
    // an extra photo he removed goes too, once nothing else points at it
    for (const old of beforePhotos) {
      if (nextPhotos.indexOf(old) < 0 && old !== p.photo) await dropImage(env, old);
    }
    return json({ ok: true, products: await listAll(env) });
  } catch (e) {
    return fail('unavailable', 503);
  }
}

export async function onRequestPatch({ request, env, params }) {
  if (!sameOrigin(request)) return fail('forbidden', 403);
  if (!(await requireSession(request, env))) return fail('session', 401);
  const body = await readJson(request);
  if (!body || typeof body.visible !== 'boolean') return fail('invalid');
  try {
    const row = await load(env, params.id);
    if (!row) return fail('invalid', 404);
    if (body.updated && body.updated !== row.updated) return fail('stale', 409);
    await env.DB.prepare('UPDATE products SET visible = ?, updated = ? WHERE id = ?')
      .bind(body.visible ? 1 : 0, nowIso(), params.id).run();
    return json({ ok: true, products: await listAll(env) });
  } catch (e) {
    return fail('unavailable', 503);
  }
}

export async function onRequestDelete({ request, env, params }) {
  if (!sameOrigin(request)) return fail('forbidden', 403);
  if (!(await requireSession(request, env))) return fail('session', 401);
  let body = null;
  try {
    body = await readJson(request);
  } catch (e) {
    body = null;
  }
  try {
    const row = await load(env, params.id);
    if (!row) return fail('invalid', 404);
    if (body && body.updated && body.updated !== row.updated) return fail('stale', 409);
    const before = await env.DB.prepare('SELECT photo, photos FROM products WHERE id = ?').bind(params.id).first();
    await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(params.id).run();
    if (before) {
      await dropImage(env, before.photo);
      for (const old of parsePhotos(before.photos)) await dropImage(env, old);
    }
    return json({ ok: true, products: await listAll(env) });
  } catch (e) {
    return fail('unavailable', 503);
  }
}

export async function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
