// Uploaded product photos: kept in D1, served from /api/img/<sha256>.<ext>.
// The id is the content hash, so the bytes behind a URL never change and the
// response can be cached forever.
import { json } from './core.js';

export const UPLOAD_DIR = 'api/img/';
export const UPLOAD_ID = /^[0-9a-f]{64}\.(jpg|png|webp)$/;
export const MAX_IMAGE_BYTES = 1024 * 1024;

export function isUploaded(path) {
  return typeof path === 'string' && path.indexOf(UPLOAD_DIR) === 0 && UPLOAD_ID.test(path.slice(UPLOAD_DIR.length));
}

function imageExt(bytes) {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'png';
  if (bytes.length > 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'webp';
  return null;
}

export async function saveImage(env, file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = imageExt(bytes);
  if (!ext) {
    const err = new Error('bad_type');
    err.code = 'bad_type';
    throw err;
  }
  const hex = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
  const id = hex + '.' + ext;
  const mime = ext === 'jpg' ? 'image/jpeg' : 'image/' + ext;
  await env.DB.prepare(
    'INSERT OR IGNORE INTO images (id, mime, bytes, size, created_at) VALUES (?, ?, ?, ?, ?)'
  ).bind(id, mime, bytes, bytes.length, Math.floor(Date.now() / 1000)).run();
  await sweepImages(env);
  return { id, path: UPLOAD_DIR + id, size: bytes.length };
}

export async function serveImage(env, id, method) {
  if (!UPLOAD_ID.test(String(id || ''))) return json({ error: 'not_found' }, 404);
  const row = await env.DB.prepare('SELECT mime, bytes FROM images WHERE id = ?').bind(id).first();
  if (!row) return json({ error: 'not_found' }, 404);
  const bytes = row.bytes instanceof ArrayBuffer ? new Uint8Array(row.bytes) : new Uint8Array(row.bytes);
  return new Response(method === 'HEAD' ? null : bytes, {
    status: 200,
    headers: {
      'Content-Type': row.mime,
      'Content-Length': String(bytes.length),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

// Every photo path the catalogue still points at, from both columns.
async function inUse(env) {
  const { results } = await env.DB.prepare(
    "SELECT photo, photos FROM products WHERE photo LIKE 'api/img/%' OR photos LIKE '%api/img/%'"
  ).all();
  const used = new Set();
  for (const row of results || []) {
    if (row.photo) used.add(row.photo);
    try {
      for (const p of JSON.parse(row.photos || '[]')) used.add(p);
    } catch (e) { /* ignore a broken row */ }
  }
  return used;
}

export async function dropImage(env, ref) {
  if (!isUploaded(ref)) return;
  try {
    const used = await inUse(env);
    if (used.has(ref)) return;
    await env.DB.prepare('DELETE FROM images WHERE id = ?').bind(ref.slice(UPLOAD_DIR.length)).run();
  } catch (e) { /* housekeeping only */ }
}

// A photo nothing points at is dropped once it has been unused for a day.
export async function sweepImages(env) {
  try {
    const cutoff = Math.floor(Date.now() / 1000) - 86400;
    const { results } = await env.DB.prepare('SELECT id FROM images WHERE created_at < ? LIMIT 200').bind(cutoff).all();
    if (!results || !results.length) return;
    const used = await inUse(env);
    for (const row of results) {
      if (!used.has(UPLOAD_DIR + row.id)) {
        await env.DB.prepare('DELETE FROM images WHERE id = ?').bind(row.id).run();
      }
    }
  } catch (e) { /* housekeeping only */ }
}
