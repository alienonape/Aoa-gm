// AoA Instant Render: one free render a day, reset at midnight Pacific. No wallet (tool is open to everyone).
// Server first: /api/quota counts one render per IP per Pacific day in Redis (Upstash / Vercel KV REST env vars).
// [LOCAL FALLBACK] If the API has no storage configured (mode "local") or can't be reached, the limit is kept on this
// device only (localStorage + cookie), which a user CAN clear. The device record is always kept as well.
const TZ = 'America/Los_Angeles', KEY = 'aoa.sr.day';
const ptDay = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
export function nextMidnightPT(now = Date.now()) {
  const [y, m, d] = ptDay(now).split('-').map(Number);
  for (const h of [7, 8]) { const t = Date.UTC(y, m - 1, d + 1, h); if (ptDay(t) !== ptDay(t - 1)) return t; }
  return Date.UTC(y, m - 1, d + 1, 8);
}
const MOCK = (() => {   // test screenshots only; never on a custom domain
  const m = new URLSearchParams(location.search).get('mock');
  return m && /(\.vercel\.app|^localhost|^127\.0\.0\.1)$/.test(location.hostname) ? m : null;
})();
function readLocal() {
  let v = null; try { v = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
  if (!v) { const c = document.cookie.match(/(?:^|; )aoa_sr_day=([^;]+)/); if (c) v = { day: decodeURIComponent(c[1]) }; }
  return v && v.day === ptDay() ? v : null;
}
function writeLocal(v) {
  try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch {}
  const exp = v ? new Date(nextMidnightPT()).toUTCString() : 'Thu, 01 Jan 1970 00:00:00 GMT';
  document.cookie = `aoa_sr_day=${v ? encodeURIComponent(v.day) : ''}; expires=${exp}; path=/; SameSite=Lax; Secure`;
}
async function api(method, body) {
  const r = await fetch('/api/quota', { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok && r.status !== 429) throw new Error(j.error || `quota ${r.status}`);
  return j;
}

export const Q = {
  mode: 'local', used: false, resetAt: nextMidnightPT(), mock: MOCK,
  async refresh() {
    if (MOCK) { this.used = MOCK === 'used' || MOCK === 'done'; this.resetAt = nextMidnightPT(); return this; }
    const local = readLocal();
    try { const j = await api('GET'); this.mode = j.mode || 'local'; this.resetAt = j.resetAt || nextMidnightPT(); this.used = !!j.used || !!local; }
    catch { this.mode = 'local'; this.resetAt = nextMidnightPT(); this.used = !!local; }
    return this;
  },
  // -> { ok, rid } ; ok:false when today's render is already used
  async claim() {
    if (MOCK) return { ok: true, rid: 'mock' };
    await this.refresh();
    if (this.used) return { ok: false };
    let rid = 'local-' + Math.random().toString(36).slice(2);
    try { const j = await api('POST', { action: 'claim' }); if (j.ok === false) { this.used = true; this.resetAt = j.resetAt || this.resetAt; return { ok: false }; } if (j.rid) rid = j.rid; this.mode = j.mode || this.mode; } catch {}
    writeLocal({ day: ptDay(), rid }); this.used = true;
    return { ok: true, rid };
  },
  // render failed before a video was made: give today's render back
  async release(rid) {
    if (MOCK) return;
    writeLocal(null); this.used = false;
    try { await api('POST', { action: 'release', rid }); } catch {}
  },
  left() { const s = Math.max(0, this.resetAt - Date.now()) / 1000, h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}h ${m}m` : `${Math.max(1, m)}m`; },
};
