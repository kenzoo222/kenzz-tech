// Product field rules shared by the public list and the admin endpoints.

import { isUploaded } from './images.js';

export const CPUS = ['i3', 'i5', 'i7', 'i9', 'Ryzen'];

// Photos that ship with the site. The picker offers exactly these.
export const PHOTOS = [
  'photos/l1.jpg',
  'photos/l10.jpg',
  'photos/l11.jpg',
  'photos/l12.jpg',
  'photos/l13.jpg',
  'photos/l14.jpg',
  'photos/l15.jpg',
  'photos/l17.jpg',
  'photos/l19.jpg',
  'photos/l2.jpg',
  'photos/l20.jpg',
  'photos/l21.jpg',
  'photos/l21b.jpg',
  'photos/l3.jpg',
  'photos/l5.jpg',
  'photos/l6.jpg',
  'photos/l7.jpg',
  'photos/l8.jpg',
  'photos/l9.jpg',
];

export const PHOTO_TITLES = {
  'photos/l1.jpg': 'l1.jpg',
  'photos/l10.jpg': 'l10.jpg',
  'photos/l11.jpg': 'l11.jpg',
  'photos/l12.jpg': 'l12.jpg',
  'photos/l13.jpg': 'l13.jpg',
  'photos/l14.jpg': 'l14.jpg',
  'photos/l15.jpg': 'l15.jpg',
  'photos/l17.jpg': 'l17.jpg',
  'photos/l19.jpg': 'l19.jpg',
  'photos/l2.jpg': 'l2.jpg',
  'photos/l20.jpg': 'l20.jpg',
  'photos/l21.jpg': 'l21.jpg',
  'photos/l21b.jpg': 'l21b.jpg',
  'photos/l3.jpg': 'l3.jpg',
  'photos/l5.jpg': 'l5.jpg',
  'photos/l6.jpg': 'l6.jpg',
  'photos/l7.jpg': 'l7.jpg',
  'photos/l8.jpg': 'l8.jpg',
  'photos/l9.jpg': 'l9.jpg',
};

export function isPhoto(path) {
  return typeof path === 'string' && (PHOTOS.indexOf(path) > -1 || isUploaded(path));
}

export function parsePhotos(raw) {
  if (Array.isArray(raw)) return raw.filter(isPhoto);
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter(isPhoto) : [];
  } catch (e) {
    return [];
  }
}

function text(value, max) {
  const s = typeof value === 'string' ? value.trim() : '';
  return s && s.length <= max ? s : null;
}

function whole(value, min, max) {
  const n = typeof value === 'number' ? value : Number(String(value == null ? '' : value).trim());
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

export function iconFor(name) {
  return /2-in-1|x360|2 in 1/i.test(name) ? 'convertible' : 'laptop';
}

// Returns { error } or { value }. Everything the site renders comes through here.
export function validateProduct(body) {
  if (!body || typeof body !== 'object') return { error: 'invalid' };
  const name = text(body.name, 120);
  if (!name) return { error: 'invalid' };
  const cpu = CPUS.indexOf(String(body.cpu || '')) > -1 ? String(body.cpu) : null;
  if (!cpu) return { error: 'invalid' };
  const gen = whole(body.gen, 1, 99);
  const ram = whole(body.ram, 1, 256);
  const ssd = whole(body.ssd, 8, 8192);
  const qty = whole(body.qty, 0, 9999);
  const price = whole(body.price, 1, 10000000);
  if (gen === null || ram === null || ssd === null || qty === null || price === null) return { error: 'invalid' };
  const gpu = text(body.gpu, 24);
  if (!gpu) return { error: 'invalid' };
  let oldPrice = null;
  const rawOld = body.old_price;
  if (rawOld !== null && rawOld !== undefined && String(rawOld).trim() !== '') {
    oldPrice = whole(rawOld, 1, 10000000);
    if (oldPrice === null) return { error: 'invalid' };
    if (oldPrice <= price) return { error: 'old_price' };
  }
  const photo = body.photo ? (isPhoto(body.photo) ? body.photo : null) : null;
  if (body.photo && !photo) return { error: 'invalid_photo' };
  return {
    value: {
      name: name,
      cpu: cpu,
      gen: gen,
      ram: ram,
      ssd: ssd,
      gpu: gpu,
      qty: qty,
      price: price,
      old_price: oldPrice,
      photo: photo,
      icon: iconFor(name),
      visible: body.visible === false ? 0 : 1,
    },
  };
}

export function toPublic(row) {
  return {
    id: row.id,
    name: row.name,
    cpu: row.cpu,
    gen: row.gen,
    ram: row.ram,
    ssd: row.ssd,
    gpu: row.gpu,
    qty: row.qty,
    price: row.price,
    old_price: row.old_price == null ? null : row.old_price,
    icon: row.icon || 'laptop',
    photo: row.photo || '',
    photos: parsePhotos(row.photos),
  };
}

const ROW_COLUMNS =
  'id, name, cpu, gen, ram, ssd, gpu, qty, price, old_price, icon, photo, photos, visible, position, updated';

export async function listAll(env) {
  const { results } = await env.DB.prepare(
    'SELECT ' + ROW_COLUMNS + ' FROM products ORDER BY position ASC, id ASC'
  ).all();
  return (results || []).map((row) => ({
    id: row.id,
    name: row.name,
    cpu: row.cpu,
    gen: row.gen,
    ram: row.ram,
    ssd: row.ssd,
    gpu: row.gpu,
    qty: row.qty,
    price: row.price,
    old_price: row.old_price == null ? null : row.old_price,
    icon: row.icon || 'laptop',
    photo: row.photo || '',
    photos: parsePhotos(row.photos),
    visible: Boolean(row.visible),
    position: row.position,
    updated: row.updated,
  }));
}
