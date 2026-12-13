// Public catalogue for the shop page.
import { json } from '../_lib/core.js';
import { toPublic } from '../_lib/products.js';

export async function onRequestGet({ env }) {
  try {
    const { results } = await env.DB.prepare(
      'SELECT id, name, cpu, gen, ram, ssd, gpu, qty, price, old_price, icon, photo, photos ' +
      'FROM products WHERE visible = 1 ORDER BY position ASC, id ASC'
    ).all();
    return json({ products: (results || []).map(toPublic) });
  } catch (e) {
    return json({ error: 'unavailable' }, 503);
  }
}

export async function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
