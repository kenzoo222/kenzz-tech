// POST /api/admin/upload — one photo from the phone or computer, multipart/form-data.
import { json, fail, requireSession, sameOrigin } from '../../_lib/core.js';
import { saveImage, MAX_IMAGE_BYTES } from '../../_lib/images.js';

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return fail('forbidden', 403);
  if (!(await requireSession(request, env))) return fail('session', 401);
  if (!/^multipart\/form-data/i.test(request.headers.get('content-type') || '')) return fail('bad_type');
  if (Number(request.headers.get('content-length') || 0) > MAX_IMAGE_BYTES + 262144) return fail('too_large', 413);
  let form;
  try {
    form = await request.formData();
  } catch (e) {
    return fail('bad_body');
  }
  const file = form.get('file');
  if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') return fail('missing_file');
  if (file.size > MAX_IMAGE_BYTES) return fail('too_large', 413);
  try {
    const saved = await saveImage(env, file);
    return json({ ok: true, path: saved.path, size: saved.size });
  } catch (e) {
    if (e && e.code === 'bad_type') return fail('bad_type', 415);
    return fail('unavailable', 503);
  }
}

export async function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
