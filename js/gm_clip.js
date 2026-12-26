// GM sunrise clip — the approved Alien House "GM cup" shot (Nov 20 2026, #258), as a reusable in-browser renderer.
// Camera path, lighting, fill light, pose (gm-sip held at t=0), CAM_ZOOM, time-of-day (sunrise, AH cycle 0.29) and
// timing are copied 1:1 from ah_clip_2026-11-20/record_sunrise_v3.mjs (the pipeline of the delivered
// ah_sunrise_mughold_final_1998x1080.mp4 / v3 approval cut: approved v2 easeInOut camera + 1x world clock). Only the token id changes.
// `w` = the scene iframe's window (same origin), already loaded with ?env=boneyard-alien-house&time=sunrise&id=N&pose=idle.
export const CLIP = { W: 1998, H: 1080, SECS: 10, FPS: 30 };

export function sceneReady(w) {
  try {
    if (!(w.__byReady === 'boneyard-alien-house' && w.aoa?.state?.ready && w.aoa?.state?.body)) return false;
    const S = w.aoa?.armory?.three?.scene;
    return !!(S && S.getObjectByName('ah_turtle') && S.getObjectByName('alienhouse_sign_ALIEN') && S.getObjectByName('ah_ocean') && S.getObjectByName('ah_gull'));
  } catch { return false; }
}

// hide every bit of studio UI inside the scene page (same list as the recording script)
export function hideUi(w) {
  const d = w.document;
  d.querySelector('#byTime button[data-t="sunrise"]')?.click();
  w.aoa.setAhCycle?.(0.29);
  const hide = (el) => { if (el) el.style.cssText += ';display:none!important;visibility:hidden!important;pointer-events:none;'; };
  for (const id of ['toast', 'stageUi', 'byBar', 'loading', 'lkFail', 'rec']) hide(d.getElementById(id));
  for (const sel of ['#lk .lk-lslot', '#lk .lk-rslot', '#lk .lk-top', '#lk .lk-bot', '#lk header', '#lk aside', '#lk nav', '.lk-chrome']) d.querySelectorAll(sel).forEach(hide);
  const lk = d.getElementById('lk'), stageEl = d.getElementById('lkStage'), canvas = d.querySelector('canvas');
  if (lk) for (const el of [...lk.children]) if (el !== stageEl && el !== canvas && !el.contains(canvas)) hide(el);
  if (stageEl) for (const el of [...stageEl.children]) if (el.tagName !== 'CANVAS') hide(el);
  d.documentElement.classList.add('aoa-recording');
  d.body.classList.add('noui', 'aoa-recording');
  if (canvas) canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:1;';
  w.aoa.setPedestal?.(false);
  w.dispatchEvent(new w.Event('resize'));
}

export async function setPose(w) {
  await w.aoa.setPose('gm-sip');
  await new Promise((r) => setTimeout(r, 800));
  w.aoa.setYaw(0);
  w.aoa.evalAt?.(0);
  w.aoa.setTime(0);
  let mug = null;
  w.aoa.armory.three.scene.traverse((o) => { if (!mug && o.name === 'gm-mug') mug = o; });
  return { mug: !!(mug && mug.parent), hand: mug?.parent?.name || null, id: w.aoa.state.id };
}

// Builds the shot. Returns { apply(t), resize(W,H), info }. apply() advances the world one 1/FPS step and renders frame t.
export function makeShot(w, { W = CLIP.W, H = CLIP.H, SECS = CLIP.SECS, FPS = CLIP.FPS } = {}) {
  const { THREE, scene, camera, controls, renderer, stage } = w.aoa.armory.three;
  const arm = w.aoa.armory;
  const CAM_ZOOM = 0.3;
  arm.manual(true);
  controls.enableRotate = false;
  if (renderer.shadowMap) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
  let cw = W, ch = H;
  const size = (nw, nh) => {
    cw = nw; ch = nh;
    renderer.setPixelRatio(1); renderer.setSize(cw, ch, false);
    camera.clearViewOffset?.(); camera.zoom = CAM_ZOOM; camera.aspect = CLIP.W / CLIP.H; camera.updateProjectionMatrix();
  };
  size(W, H); w.dispatchEvent(new w.Event('resize')); size(W, H);

  w.aoa.setYaw(0); w.aoa.evalAt?.(0); w.aoa.setTime(0); w.aoa.setAhCycle?.(0.29); w.aoa.setSpeed?.(1);
  const ped = scene.getObjectByName('pedestal'); if (ped) ped.visible = false;
  w.aoa.setPedestal?.(false);

  const box = new THREE.Box3().setFromObject(stage);
  const chest = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y + (box.max.y - box.min.y) * 0.62, (box.min.z + box.max.z) / 2);
  const sign = scene.getObjectByName('alienhouse_sign_ALIEN');
  sign.updateMatrixWorld(true);
  const front = new THREE.Vector3(0, 0, 1).transformDirection(sign.matrixWorld); front.y = 0; front.normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(up, front).normalize();

  let fillL = scene.getObjectByName('clipFill');
  if (!fillL) {
    fillL = new THREE.DirectionalLight(0xffe4c4, 0.65); fillL.name = 'clipFill'; fillL.target = new THREE.Object3D();
    scene.add(fillL, fillL.target); fillL.layers.enable(0); fillL.layers.enable(1);
  }
  const easeInOut = (x) => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  const uOfT = (t) => easeInOut(Math.max(0, Math.min(1, t / SECS)));
  const R0 = 0.95, R1 = 10.6, H0 = 1.06, H1 = 4.55, LOOK0 = 1.48, LOOK1 = 1.16, FOV0 = 32, FOV1 = 42, SHIFT0 = 0.28;
  const at = (t) => {
    const u = uOfT(t), theta = u * Math.PI;
    const R = R0 + (R1 - R0) * Math.pow(u, 0.85);
    const Hgt = H0 + (H1 - H0) * (u * u * (3 - 2 * u)) + 0.45 * Math.sin(u * Math.PI);
    const sideClear = u < 0.52 ? 0 : 7.6 * Math.pow((u - 0.52) / 0.48, 1.05);
    const startShift = SHIFT0 * Math.pow(1 - u, 2);
    const dir = front.clone().multiplyScalar(Math.cos(theta)).addScaledVector(right, -Math.sin(theta));
    const pos = new THREE.Vector3(chest.x, Hgt, chest.z).addScaledVector(dir, R).addScaledVector(right, -sideClear + startShift);
    const lookChest = chest.clone(); lookChest.y = LOOK0 * (1 - u) + LOOK1 * u;
    const lookSun = chest.clone().addScaledVector(front, 24); lookSun.y = 1.55;
    const tgt = lookChest.clone().lerp(lookSun, Math.pow(u, 1.28) * 0.74);
    return { pos, tgt, fov: FOV0 + (FOV1 - FOV0) * u, u, theta };
  };
  const placeCam = (p) => {
    camera.clearViewOffset?.(); camera.zoom = CAM_ZOOM; camera.fov = p.fov; camera.aspect = CLIP.W / CLIP.H; camera.updateProjectionMatrix();
    camera.position.copy(p.pos); controls.target.copy(p.tgt); camera.lookAt(p.tgt);
  };
  // 1x world clock (waves, gulls): performance.now() reads the clip time while a frame is simulated
  const P = w.Performance.prototype, realNow = P.now;
  let origin = realNow.call(w.performance);
  let simAt = null;
  if (!P.__gmPatched) { P.__gmPatched = true; P.now = function () { return w.__gmSimAt != null ? w.__gmSimAt : realNow.call(this); }; }
  const setSim = (v) => { simAt = v; w.__gmSimAt = v; };
  const apply = (t, { advance = true } = {}) => {
    if (renderer.domElement.width !== cw || renderer.domElement.height !== ch) size(cw, ch);
    w.aoa.setTime(0); w.aoa.setAhCycle?.(0.29); if (ped) ped.visible = false;
    const p = at(t);
    placeCam(p);
    const toCam = camera.position.clone().sub(chest).normalize();
    fillL.position.copy(chest).addScaledVector(toCam, 5.2).add(new THREE.Vector3(0, 1.5, 0));
    fillL.target.position.copy(chest); fillL.target.updateMatrixWorld();
    fillL.intensity = 0.65 * (1 - 0.35 * p.u); fillL.color.setHex(0xffe4c4); fillL.visible = true;
    setSim(origin + t * 1000);
    if (advance) arm.step(1 / FPS, false);
    w.aoa.setTime(0); if (ped) ped.visible = false;
    placeCam(p);
    renderer.render(scene, camera);
    setSim(null);
    return p;
  };
  // shader warmup at t=0 without advancing the sim clock (as in the recording)
  const warm = () => { setSim(origin); placeCam(at(0)); renderer.render(scene, camera); renderer.render(scene, camera); setSim(null); };
  warm();
  // start a run (export or preview): fresh monotonic sim clock, warm the shaders at t=0
  const begin = () => { origin = realNow.call(w.performance); warm(); };
  return { apply, warm, begin, resize: size, canvas: renderer.domElement, get size() { return [cw, ch]; }, at, chest, release() { arm.manual(false); } };
}
