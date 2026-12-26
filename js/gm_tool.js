// AoA Instant Render: product page + in-browser renderer. Loads the Alien House scene for a token in a same-origin
// iframe, shows the approved GM sunrise shot and renders the 10 s clip to MP4 on the device (WebCodecs H.264 + AAC via
// js/recorder.js; MediaRecorder fallback). No server renders anything; /api/quota only counts the daily free render.
import { CLIP, sceneReady, hideUi, setPose, makeShot } from './gm_clip.js?v=gm20261121';
import { createMp4Encoder, fixMp4Duration } from './recorder.js?v=cu202611201230';
import { pickAudioCodec } from './rec_audio.js?v=cu202611201230';
import { PRODUCT, SITE_URL } from './gm_product.js?v=ir20261122c';
import { access } from './gm_gate.js?v=ir20261122c';
import { Q } from './gm_quota.js?v=ir20261122c';

const $ = (id) => document.getElementById(id);
const CONTRACT = '0xf32af230cb32db30e81dcc8fc88b88dbe989cae6';
let SUPPLY = 3333;
const st = { id: null, w: null, shot: null, busy: false, playing: false, url: null, ready: false, loading: false, q: 'full' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const status = (t, p) => { $('status').textContent = t || ''; $('pct').textContent = p == null ? '' : Math.round(p * 100) + '%'; $('prog').style.width = p == null ? '0' : (p * 100).toFixed(1) + '%'; };
const veil = (t, p) => { const v = $('veil'); if (t == null) { v.classList.add('off'); return; } v.classList.remove('off'); $('veilTxt').textContent = t; $('bar').style.width = p == null ? '0' : Math.round(p * 100) + '%'; };

// progress steps: load -> render -> ready
const ORDER = ['load', 'render', 'ready'];
function step(k, opts = {}) {
  const i = ORDER.indexOf(k);
  document.querySelectorAll('#steps li').forEach((li, j) => {
    li.classList.toggle('ok', j < i || (k === 'ready' && j === 2) || (opts.doneUpTo != null && j <= opts.doneUpTo));
    li.classList.toggle('on', j === i && k !== 'ready' && !opts.idle);
  });
}

// daily quota chip + main button
let qT = 0;
function sync() {
  const el = $('quota'), go = $('go');
  if (st.busy) { el.dataset.s = 'busy'; $('quotaTxt').textContent = 'Rendering'; }
  else if (Q.used) { el.dataset.s = 'used'; $('quotaTxt').textContent = `Next free in ${Q.left()}`; }
  else { el.dataset.s = 'free'; $('quotaTxt').textContent = 'Free · Limited time'; }
  go.disabled = st.busy || st.loading;
  go.textContent = st.busy ? 'Rendering…' : st.loading ? 'Loading…' : Q.used ? 'Preview' : 'Render';
  $('play').disabled = !st.ready || st.busy;
  $('rec').hidden = !st.ready || st.busy || Q.used; $('rec').textContent = st.id ? `Render #${st.id}` : 'Render';
  document.querySelectorAll('.seg button').forEach((b) => { b.disabled = st.busy; b.setAttribute('aria-checked', String(b.dataset.q === st.q)); });
  clearTimeout(qT); qT = setTimeout(() => { if (Q.used && Date.now() >= Q.resetAt) Q.refresh().then(sync); else sync(); }, 30000);
}
Q.refresh().then(sync);

// live supply from ApeChain (totalSupply()), falls back to 3333
(async () => {
  try {
    const r = await fetch('https://rpc.apechain.com/http', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: CONTRACT, data: '0x18160ddd' }, 'latest'] }) });
    const j = await r.json(); const n = parseInt(j.result, 16); if (n > 0 && n < 100000) { SUPPLY = n; $('supply').textContent = n; }
  } catch {}
})();

const q = new URLSearchParams(location.search);
if (q.get('q') === 'fast') st.q = 'fast';

function previewSize() {
  const r = $('box').getBoundingClientRect(), k = Math.min(window.devicePixelRatio || 1, 1.5);
  let w = Math.round(r.width * k), h = Math.round(w * CLIP.H / CLIP.W);
  if (w > CLIP.W) { w = CLIP.W; h = CLIP.H; }
  return [Math.max(2, w & ~1), Math.max(2, h & ~1)];
}
function showStage(mode) {   // 'example' | 'scene' | 'result'
  $('ex').hidden = $('tag').hidden = mode !== 'example';
  if (mode === 'example') $('ex').play?.().catch(() => {}); else $('ex').pause?.();
  $('scene').hidden = mode === 'example';
  $('vid').hidden = mode !== 'result';
}

async function loadToken(id) {
  if (st.busy) return false;
  st.ready = false; st.shot = null; st.playing = false; st.id = id; st.loading = true;
  $('out').hidden = true; $('ctrl').hidden = true; sync();
  const ok = await access(id);
  if (!ok.ok) { st.loading = false; sync(); status(ok.msg); return false; }
  step('load'); showStage('scene');
  veil(`Loading your Alien #${id}`, 0.05);
  status('Fetching your Alien and the Alien House scene…', null);
  const f = $('scene');
  const src = `./scene.html?env=boneyard-alien-house&time=sunrise&id=${id}&pose=idle&sfx=0&loader=a`;
  await new Promise((res) => { f.onload = res; f.src = src; });
  const w = f.contentWindow; st.w = w;
  const t0 = performance.now();
  let p = 0.1;
  const fail = (t) => { st.loading = false; veil(t); status(t); sync(); return false; };
  while (!sceneReady(w)) {
    if (st.id !== id) return false;
    try { if (w.aoa?.state?.ready && w.aoa.state.env && w.aoa.state.env !== 'boneyard-alien-house') return fail('Alien House couldn’t open here. Reload the page and try again.'); } catch {}
    if (performance.now() - t0 > 240000) return fail(`Couldn’t load #${id}. Check your connection and try again.`);
    p = Math.min(0.9, p + 0.01); veil(`Loading your Alien #${id}`, p);
    await sleep(250);
  }
  hideUi(w);
  // belt and braces: hide any studio UI the scene adds later (e.g. the phone-layout reset-view button); only the canvas shows
  try { const css = w.document.createElement('style'); css.textContent = 'html.aoa-recording body *:not(canvas){visibility:hidden!important;pointer-events:none!important}html.aoa-recording canvas{visibility:visible!important}'; w.document.head.appendChild(css); } catch {}
  w.addEventListener('resize', redrawSoon);   // the scene's own resize handler clears the canvas; draw the still again
  veil(`Setting up the shot for #${id}`, 0.94);
  const pose = await setPose(w);
  if (!pose.mug) console.warn('[gm] mug not attached', pose);
  st.shot = makeShot(w, {});
  st.shot.resize(...previewSize());
  // let textures/shaders settle so the first frame is never black
  for (let i = 0; i < 6; i++) { st.shot.apply(0, { advance: false }); await frame(); }
  veil(null);
  st.ready = true; st.loading = false;
  step('render', { idle: true, doneUpTo: 0 });
  $('ctrl').hidden = false; sync();
  status(Q.used ? `#${id} is loaded. Preview is free; your next render unlocks at midnight Pacific.` : `#${id} is loaded and ready to render.`);
  window.__gm = { id, pose, ready: true };
  return true;
}

async function preview() {
  if (!st.ready || st.busy) return;
  if (st.playing) { st.playing = false; return; }
  showStage('scene');
  st.playing = true; $('play').textContent = '■ Stop';
  st.shot.resize(...previewSize());
  st.shot.begin();
  const N = CLIP.SECS * CLIP.FPS, start = performance.now();
  let i = 0;
  while (st.playing && i < N) {
    st.shot.apply(i / CLIP.FPS);
    await frame();
    const want = Math.floor((performance.now() - start) / (1000 / CLIP.FPS));
    i = Math.max(i + 1, Math.min(want, i + 1));   // never skip camera frames; slow devices just play slower
    while (performance.now() - start < i * (1000 / CLIP.FPS)) await frame();
  }
  st.playing = false; $('play').textContent = '▶ Preview';
}

// ocean bed exactly like the approved mix: ah_ocean.mp3 from 0 s, volume 0.18, 1.2 s fade-in, 10 s, 48 kHz stereo
async function oceanPcm(sr, seconds) {
  const buf = await (await fetch('./assets/sfx/ah_ocean.mp3')).arrayBuffer();
  const N = Math.round(sr * seconds), ctx = new OfflineAudioContext(2, N, sr);
  const src = ctx.createBufferSource(); src.buffer = await ctx.decodeAudioData(buf);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.18, 1.2);
  src.connect(g).connect(ctx.destination); src.start(0);
  const out = await ctx.startRendering();
  return { L: out.getChannelData(0), R: out.numberOfChannels > 1 ? out.getChannelData(1) : out.getChannelData(0) };
}

const luma = (g, W, H) => { const d = g.getImageData(0, 0, W, H).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 97) { s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n++; } return s / n; };


const shareText = (id) => `GM from Alien #${id} 👽 ${PRODUCT} by @AlienOnApe ${SITE_URL}`;
async function shareOnX(file, id) {
  const text = shareText(id);
  const canFiles = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
  if (canFiles) {
    try { await navigator.share({ files: [file], title: `${PRODUCT} #${id}`, text }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { $('dl').click(); } catch {}
  window.open(`https://x.com/intent/post?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
}

async function record() {
  if (!st.ready || st.busy) return;
  st.playing = false; await frame();
  const claim = await Q.claim();
  if (!claim.ok) { sync(); status('Today’s free render is used. Come back after midnight Pacific.'); return; }
  st.busy = true; $('out').hidden = true; showStage('scene'); step('render'); sync();
  let made = false;
  const [W, H] = st.q === 'fast' ? [1000, 540] : [CLIP.W, CLIP.H];
  const FPS = CLIP.FPS, N = CLIP.SECS * FPS, id = st.id;
  const t0 = performance.now();
  try {
    status('Warming up the renderer…', 0);
    const audio = await pickAudioCodec(48000, 2);
    const c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
    const g = c2.getContext('2d', { willReadFrequently: true });
    st.shot.resize(W, H);
    const canvas = st.shot.canvas;
    let enc = await createMp4Encoder({ width: W, height: H, fps: FPS, bitrate: W > 1200 ? 12e6 : 5e6, audio });
    let mr = null, chunks = [], mime = 'video/mp4', track = null;
    if (enc) enc.setAudio(() => oceanPcm(audio?.config?.sampleRate || 48000, CLIP.SECS));
    else {
      // fallback: MediaRecorder (real time). MP4 when the browser can, else WebM.
      mime = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((m) => window.MediaRecorder?.isTypeSupported?.(m));
      if (!mime) throw new Error('This browser cannot make videos. Try Chrome');
      const stream = c2.captureStream(0); track = stream.getVideoTracks()[0];
      mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8e6 });
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data); mr.start();
    }
    st.shot.begin();
    // frame 0 must never be black: re-render until the scene shows real pixels
    for (let k = 0; k < 20; k++) { st.shot.apply(0, { advance: false }); g.drawImage(canvas, 0, 0, W, H); if (luma(g, W, H) > 12) break; await sleep(150); }
    for (let i = 0; i < N; i++) {
      st.shot.apply(i / FPS);
      g.drawImage(canvas, 0, 0, W, H);
      if (enc) {
        enc.add(c2, (i * 1e6) / FPS, 1e6 / FPS);
        while (enc.backlog > 4) await sleep(4);
      } else { track.requestFrame(); await sleep(1000 / FPS); }
      if (i % 3 === 0) {
        const el = (performance.now() - t0) / 1000, eta = (el / (i + 1)) * (N - i - 1);
        status(`Rendering Alien #${id} · about ${Math.ceil(eta)} s left`, (i + 1) / N);
        await sleep(0);
      }
    }
    status('Packing your MP4…', 1);
    let blob;
    if (enc) blob = await enc.finish('video/mp4');
    else {
      await new Promise((r) => { mr.onstop = r; mr.stop(); });
      blob = new Blob(chunks, { type: mime.split(';')[0] });
      if (blob.type === 'video/mp4') blob = new Blob([fixMp4Duration(await blob.arrayBuffer())], { type: 'video/mp4' });
    }
    const ext = blob.type === 'video/mp4' ? 'mp4' : 'webm';
    if (st.url) URL.revokeObjectURL(st.url);
    st.url = URL.createObjectURL(blob);
    const name = `AoA_${PRODUCT.replace(/ /g, '')}_${id}_${W}x${H}.${ext}`;
    $('vid').src = st.url; $('dl').href = st.url; $('dl').download = name;
    const file = new File([blob], name, { type: blob.type });
    st.file = file;
    $('share').onclick = () => shareOnX(file, id);
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    made = true; step('ready'); showStage('result'); $('out').hidden = false;
    try { window.__bgCelebrate && window.__bgCelebrate(); } catch {}
    status(`Your ${PRODUCT} is ready · ${(blob.size / 1048576).toFixed(1)} MB. Save it before you leave.`, 1);
    window.__gmResult = { id, W, H, secs: +secs, size: blob.size, type: blob.type, codec: enc?.codec || mime, audio: !!audio, url: st.url };
  } catch (e) {
    console.error(e); status('Something went wrong: ' + (e?.message || e) + '. Your free render was given back.'); step('render', { idle: true, doneUpTo: 0 }); window.__gmResult = { error: String(e?.message || e) };
  } finally {
    if (!made) await Q.release(claim.rid);
    st.busy = false; if (!made) redraw(); sync();
  }
}

async function go(n) {
  if (st.busy || st.loading) return;
  if (!(st.ready && st.id === n)) { if (!(await loadToken(n))) return; }
  await Q.refresh(); sync();
  if (Q.used) preview(); else record();
}
$('pick').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('tok').value.trim().replace(/^#/, ''), n = Number(v);
  if (!/^\d+$/.test(v) || n < 1 || n > SUPPLY) { $('hint').textContent = `Enter a number from 1 to ${SUPPLY}`; $('hint').classList.add('err'); $('tok').focus(); return; }
  $('hint').classList.remove('err'); $('hint').innerHTML = `Any Alien from 1 to <span id="supply">${SUPPLY}</span>`;
  history.replaceState(null, '', `?id=${n}`);
  $('tok').blur();
  if (matchMedia('(max-width:999px)').matches) $('stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
  go(n);
});
$('play').onclick = preview;
$('rec').onclick = () => record();
document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => { if (!st.busy) { st.q = b.dataset.q; sync(); } }));
const redraw = () => { if (st.ready && st.shot && !st.busy && !st.playing) { st.shot.resize(...previewSize()); st.shot.apply(0, { advance: false }); } };
let rdT = 0; const redrawSoon = () => { clearTimeout(rdT); rdT = setTimeout(redraw, 80); };
window.addEventListener('resize', redrawSoon);
window.gmTool = { loadToken, record, preview, state: st, quota: Q, step, sync };
// ?id=N preloads that Alien (no render until the button is pressed)
const qid = Number(q.get('id'));
if (qid >= 1 && qid <= 3333) { $('tok').value = qid; loadToken(qid); }
