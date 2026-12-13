// Everything the dashboard needs after sign-in: all products, hidden ones included, plus the photo library.
import { json, fail, requireSession } from '../../_lib/core.js';
import { listAll, PHOTOS } from '../../_lib/products.js';

export async function onRequestGet({ request, env }) {
  if (!(await requireSession(request, env))) return fail('session', 401);
  try {
    return json({ products: await listAll(env), photos: PHOTOS });
  } catch (e) {
    return fail('unavailable', 503);
  }
}

export async function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
