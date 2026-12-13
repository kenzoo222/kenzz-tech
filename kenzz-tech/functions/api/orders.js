// Public order capture. The shop page posts the order here before it opens WhatsApp,
// so an order is on record even when the customer never sends the message.
import {
  json, fail, sameOrigin, clientKey, throttle, noteFailure, readJson, nowIso,
} from '../_lib/core.js';

const PAYMENTS = ['cash', 'instapay'];
const MAX_ITEMS = 12;

function text(value, max) {
  const s = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  return s && s.length <= max ? s : null;
}

function specs(row) {
  const cpu = row.cpu === 'Ryzen' ? 'Ryzen ' + row.gen : 'Core ' + row.cpu + ' الجيل ' + row.gen;
  return cpu + ' · ' + row.ram + 'GB RAM · SSD ' + row.ssd + 'GB · ' + row.gpu;
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return fail('forbidden', 403);
  const body = await readJson(request);
  if (!body) return fail('invalid');

  const name = text(body.name, 120);
  const phone = text(body.phone, 20);
  const address = text(body.address, 500);
  const email = text(body.email, 254);
  const payment = PAYMENTS.indexOf(String(body.payment)) > -1 ? String(body.payment) : null;
  if (!name || !phone || !address || !email || !payment) return fail('invalid');
  if (address.length < 10) return fail('invalid');
  if (!/^01[0125]\d{8}$/.test(phone)) return fail('invalid');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail('invalid');

  const wanted = Array.isArray(body.items) ? body.items.slice(0, MAX_ITEMS) : [];
  if (!wanted.length) return fail('invalid');

  const ip = request.headers.get('CF-Connecting-IP') || '';
  const key = clientKey(request, 'order');
  try {
    if (await throttle(env, key, 12, 900)) return fail('limited', 429);
  } catch (e) {
    // A counter table problem must never stop an order from being recorded below.
  }

  // Prices and specs come from the catalogue, never from the page.
  const items = [];
  let total = 0;
  try {
    for (const item of wanted) {
      const id = item && typeof item.id === 'string' ? item.id : '';
      const qty = Number(item && item.qty);
      if (!id || !Number.isInteger(qty) || qty < 1 || qty > 20) return fail('invalid');
      const row = await env.DB.prepare(
        'SELECT id, name, cpu, gen, ram, ssd, gpu, price FROM products WHERE id = ?'
      ).bind(id).first();
      if (!row) return fail('invalid');
      items.push({ id: row.id, name: row.name, specs: specs(row), price: row.price, qty: qty });
      total += row.price * qty;
    }
  } catch (e) {
    return fail('unavailable', 503);
  }
  if (!items.length || !(total > 0)) return fail('invalid');

  const summary = items.map((it) => it.name + ' ×' + it.qty).join(' · ');
  const stamp = nowIso();
  try {
    const created = await env.DB.prepare(
      'INSERT INTO orders (code, name, phone, address, email, payment, items, items_summary, total, status, ip, created_at, updated_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind('', name, phone, address, email, payment, JSON.stringify(items), summary, total, 'new', ip, stamp, stamp).run();
    const id = created.meta && created.meta.last_row_id;
    if (!id) return fail('unavailable', 503);
    const code = 'KT-' + String(id).padStart(5, '0');
    await env.DB.prepare('UPDATE orders SET code = ? WHERE id = ?').bind(code, id).run();
    await noteFailure(env, key, 900);
    return json({ ok: true, code: code }, 201);
  } catch (e) {
    return fail('unavailable', 503);
  }
}

export async function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
