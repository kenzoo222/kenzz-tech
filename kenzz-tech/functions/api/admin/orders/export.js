// CSV download of every order matching the current filters. One row per order,
// with the items summarised in one readable column. UTF-8 BOM so Excel shows Arabic.
import { fail, requireSession } from '../../../_lib/core.js';
import { buildQuery, rowOut } from './index.js';

const STATUS_LABELS = { new: 'جديد', confirmed: 'تم التأكيد', delivered: 'تم التسليم', cancelled: 'ملغي' };
const PAY_LABELS = { cash: 'كاش', instapay: 'إنستا باي' };
const HEADERS = [
  'رقم الطلب', 'التاريخ', 'الحالة', 'اسم العميل', 'الموبايل', 'العنوان', 'الإيميل',
  'طريقة الدفع', 'الأصناف', 'الإجمالي (ج.م)',
];

// Shop time, not UTC: the owner reads these dates in Cairo.
function stamp(iso) {
  const date = new Date(iso);
  if (isNaN(date.getTime())) return String(iso || '');
  const parts = {};
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(date).forEach((part) => { parts[part.type] = part.value; });
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return parts.year + '-' + parts.month + '-' + parts.day + ' ' + hour + ':' + parts.minute;
}

function cell(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export async function onRequestGet({ request, env }) {
  if (!(await requireSession(request, env))) return fail('session', 401);
  const { sql, binds } = buildQuery(new URL(request.url));
  let rows;
  try {
    const statement = env.DB.prepare(
      'SELECT id, code, name, phone, address, email, payment, items, items_summary, total, status, created_at, updated_at ' +
      'FROM orders' + sql + ' ORDER BY created_at DESC, id DESC LIMIT 5000'
    );
    const result = await (binds.length ? statement.bind(...binds) : statement).all();
    rows = (result.results || []).map(rowOut);
  } catch (e) {
    return fail('unavailable', 503);
  }
  const lines = [HEADERS.map(cell).join(',')];
  for (const order of rows) {
    lines.push([
      order.code,
      stamp(order.created_at),
      STATUS_LABELS[order.status] || order.status,
      order.name,
      order.phone,
      order.address,
      order.email,
      PAY_LABELS[order.payment] || order.payment,
      order.items_summary,
      order.total,
    ].map(cell).join(','));
  }
  const body = '\uFEFF' + lines.join('\r\n') + '\r\n';
  const day = stamp(new Date().toISOString()).slice(0, 10);
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="kenzz-orders-' + day + '.csv"',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function onRequest() {
  return fail('invalid', 405);
}
