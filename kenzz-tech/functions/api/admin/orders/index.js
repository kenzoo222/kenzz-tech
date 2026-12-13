// Orders list for the dashboard: newest first, searchable by name or phone, filterable by status and date.
import { json, fail, requireSession } from '../../../_lib/core.js';

export const STATUSES = ['new', 'confirmed', 'delivered', 'cancelled'];
const COLUMNS =
  'id, code, name, phone, address, email, payment, items, items_summary, total, status, created_at, updated_at';

function parseItems(raw) {
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

export function rowOut(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    phone: row.phone,
    address: row.address,
    email: row.email,
    payment: row.payment,
    items: parseItems(row.items),
    items_summary: row.items_summary,
    total: row.total,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// Shared by the list and the CSV export so both always match the same filters.
export function buildQuery(url) {
  const where = [];
  const binds = [];
  const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
  const status = url.searchParams.get('status') || '';
  const from = url.searchParams.get('from') || '';
  const to = url.searchParams.get('to') || '';
  if (q) {
    where.push('(name LIKE ? OR phone LIKE ?)');
    binds.push('%' + q + '%', '%' + q + '%');
  }
  if (STATUSES.indexOf(status) > -1) {
    where.push('status = ?');
    binds.push(status);
  }
  if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(from)) {
    where.push('created_at >= ?');
    binds.push(from);
  }
  if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(to)) {
    where.push('created_at < ?');
    binds.push(to);
  }
  return { sql: where.length ? ' WHERE ' + where.join(' AND ') : '', binds };
}

export async function onRequestGet({ request, env }) {
  if (!(await requireSession(request, env))) return fail('session', 401);
  const { sql, binds } = buildQuery(new URL(request.url));
  try {
    const statement = env.DB.prepare(
      'SELECT ' + COLUMNS + ' FROM orders' + sql + ' ORDER BY created_at DESC, id DESC LIMIT 500'
    );
    const { results } = await (binds.length ? statement.bind(...binds) : statement).all();
    const rows = (results || []).map(rowOut);
    const totals = await env.DB.prepare('SELECT COUNT(*) AS n FROM orders').first();
    return json({ orders: rows, total: totals ? totals.n : rows.length });
  } catch (e) {
    return fail('unavailable', 503);
  }
}

export async function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
