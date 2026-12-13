// GET /api/img/<sha256>.<ext> — the uploaded photo itself, cached forever.
import { serveImage } from '../../_lib/images.js';

export async function onRequestGet({ env, params }) {
  return await serveImage(env, params.id, 'GET');
}

export async function onRequestHead({ env, params }) {
  return await serveImage(env, params.id, 'HEAD');
}
