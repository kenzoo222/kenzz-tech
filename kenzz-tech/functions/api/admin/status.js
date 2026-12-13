// Tells the admin page whether the owner account exists yet and whether this browser is signed in.
import { json, readSession } from '../../_lib/core.js';

export async function onRequestGet({ request, env }) {
  let setup = false;
  let owner = false;
  try {
    const used = await env.DB.prepare("SELECT value FROM settings WHERE key = 'activation_used_at'").first();
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
    owner = Boolean(count && count.n > 0);
    setup = !owner && !(used && used.value);
  } catch (e) {
    return json({ error: 'unavailable' }, 503);
  }
  const ready = Boolean(env.SESSION_SECRET);
  const signedIn = ready ? Boolean(await readSession(request, env.SESSION_SECRET)) : false;
  return json({ setup, ready, owner, signedIn });
}

export async function onRequest() {
  return json({ error: 'method_not_allowed' }, 405);
}
