/**
 * /mockup-bg/ — standalone ideas mockup for the living green background.
 * Not linked from the Instant Render UI. noindex.
 */
import { mountGreenBg } from './gm_bg.js';

const canvas = document.getElementById('pageBgC');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let api = null;
if (canvas && !reduced) {
  try {
    api = mountGreenBg(canvas, { extras: true, allowShatter: true, ripple: false, trail: false, tilt: false });
    window.__bgQc = (mode, opts) => api.qc(mode, opts);
  } catch (e) {
    document.documentElement.classList.remove('bg-live');
    console.warn('background unavailable', e);
  }
}

function setPressed(id, on) {
  const b = document.getElementById(id);
  if (!b) return;
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
  b.classList.toggle('on', !!on);
}

const flags = { ripple: false, trail: false, tilt: false };

document.getElementById('tRipple')?.addEventListener('click', () => {
  flags.ripple = !flags.ripple;
  api?.setRipple(flags.ripple);
  setPressed('tRipple', flags.ripple);
});
document.getElementById('tTrail')?.addEventListener('click', () => {
  flags.trail = !flags.trail;
  api?.setTrail(flags.trail);
  setPressed('tTrail', flags.trail);
});
document.getElementById('tTilt')?.addEventListener('click', async () => {
  flags.tilt = !flags.tilt;
  if (flags.tilt) {
    const ok = await api?.requestTiltPermission();
    const note = document.getElementById('tiltNote');
    if (note) note.hidden = !!ok;
    // If iOS permission is denied (or desktop), mouse position still shifts the light.
  }
  api?.setTilt(flags.tilt);
  setPressed('tTilt', flags.tilt);
});
document.getElementById('tCelebrate')?.addEventListener('click', () => {
  api?.celebrate();
});

if (reduced) {
  const bar = document.getElementById('bar');
  if (bar) {
    const p = document.createElement('p');
    p.className = 'note';
    p.textContent = 'Reduced motion is on, so the background stays still.';
    bar.appendChild(p);
  }
}
