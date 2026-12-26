// AoA Instant Render daily quota: one render per IP per Pacific day. Storage = Upstash Redis REST (also what Vercel KV
// exposes). Env (server only, never sent to the browser): UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN, or
// KV_REST_API_URL + KV_REST_API_TOKEN; optional QUOTA_SALT. Without them it answers mode "local" and the page keeps the
// limit on the device only. Later (holder gate on) the subject can be a signature-verified wallet instead of the IP.
import { createHash, randomUUID } from 'node:crypto';

const TZ = 'America/Los_Angeles';
const ptDay = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
function nextMidnightPT(now = Date.now()) {
  const [y, m, d] = ptDay(now).split('-').map(Number);
  for (const h of [7, 8]) { const t = Date.UTC(y, m - 1, d + 1, h); if (ptDay(t) !== ptDay(t - 1)) return t; }
  return Date.UTC(y, m - 1, d + 1, 8);
}
const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
const SALT = process.env.QUOTA_SALT || 'aoa-instant-render';
async function redis(cmd) {
  const r = await fetch(URL_, { method: 'POST', headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(cmd) });
  if (!r.ok) throw new Error('store ' + r.status);
  return (await r.json()).result;
}
function subject(req) {
  const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  return createHash('sha256').update(SALT + '|' + ip).digest('hex').slice(0, 32);
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let s = ''; for await (const c of req) s += c; try { return JSON.parse(s || '{}'); } catch { return {}; }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const resetAt = nextMidnightPT();
  const send = (code, j) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ resetAt, ...j })); };
  if (!URL_ || !TOKEN) return send(200, { mode: 'local', used: false, ok: true });
  const key = `sr:${ptDay()}:ip:${subject(req)}`;
  try {
    if (req.method === 'GET') return send(200, { mode: 'server', used: !!(await redis(['GET', key])) });
    if (req.method !== 'POST') return send(405, { error: 'method' });
    const b = await readBody(req);
    if (b.action === 'claim') {
      const rid = randomUUID();
      const ok = await redis(['SET', key, rid, 'NX', 'PXAT', String(resetAt)]);
      return ok === 'OK' ? send(200, { mode: 'server', ok: true, rid }) : send(429, { mode: 'server', ok: false, used: true });
    }
    if (b.action === 'release' && typeof b.rid === 'string') {
      // a failed render gives the day back ONCE (so a scripted release can win at most one extra render a day)
      if ((await redis(['GET', key])) === b.rid && (await redis(['SET', key + ':rel', '1', 'NX', 'PXAT', String(resetAt)])) === 'OK') await redis(['DEL', key]);
      return send(200, { mode: 'server', ok: true });
    }
    return send(400, { error: 'action' });
  } catch (e) {
    return send(503, { error: 'store unavailable' });
  }
}
