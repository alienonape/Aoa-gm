/**
 * Instant Render page background: seamless CSS green that gently breathes,
 * with cubes that appear only around the pointer / finger, then settle back.
 * Product page enables ripple, trail, tilt, a one-shot celebrate shatter
 * when a GM clip finishes, and UI shields: cubes collide with and bounce off
 * DOM panels (never drawn through content). Only the touched element lights
 * up: a soft teal edge glow eases in, follows the finger, breathes while
 * held, and eases out. Cube hits add a subtle smoothed swell, never a strobe.
 * Canvas is pointer-events: none; listeners are on window (passive).
 */
import * as THREE from 'three';

const PERIOD = 5.5;
const MAX_CUBES = 360;
const FOV = 42;
const ACT_EPS = 0.02;
const LIFE = 0.36;
const SHATTER_OUT = 1.0;
const SHATTER_HOLD = 0.55;
const SHATTER_BACK = 1.0;
const FLASH_LIFE = 0.44;
const MAX_FLASH = 10;
const TOUCH_IN = 0.15;
const TOUCH_OUT = 0.5;
const HOLD_A = 0.46;
const BREATH_A = 0.055;
const BREATH_HZ = 0.32;
const SWELL_GAP = 0.25;
const SWELL_ADD = 0.16;
const SWELL_DECAY = 0.55;
const EDGE_FOLLOW = 9;
const RAD_HOLD = 90;
const SHIELD_SEL = '.field, .stage, .cards li, .honest, #go, #rec, .steps li';

const DEEP = [0x0b, 0x1f, 0x1e];
const INK = [0x06, 0x12, 0x11];
const TEAL = [0x00, 0x60, 0x5d];
const GLOW_H = 720;
const GRAD_H = 900;

const rng = (a, b) => a + Math.random() * (b - a);

export function mountGreenBg(canvas, opts = {}) {
  const extras = !!opts.extras; // mockup may enable ripple / trail / tilt / celebrate
  const allowShatter = !!opts.allowShatter;
  const state = {
    ripple: !!opts.ripple,
    trail: !!opts.trail,
    tilt: !!opts.tilt,
  };

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
    depth: true,
  });
  renderer.setClearColor(0x061211, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x061211);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);

  const planeU = {
    uTime: { value: 0 },
    uCssW: { value: 1 },
    uCssH: { value: 1 },
    uViewW: { value: 1 },
    uViewH: { value: 1 },
    uGone: { value: null },
    uCols: { value: 1 },
    uRows: { value: 1 },
    uLightX: { value: 0 },
    uLightY: { value: 0 },
  };
  const planeMat = new THREE.ShaderMaterial({
    uniforms: planeU,
    depthWrite: true,
    depthTest: true,
    vertexShader: /* glsl */ `
      varying vec2 vW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xy;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uCssW, uCssH, uViewW, uViewH, uCols, uRows, uLightX, uLightY;
      uniform sampler2D uGone;
      varying vec2 vW;
      vec3 cssColor(float px, float py, float t) {
        vec3 deep = vec3(0.043137, 0.121569, 0.117647);
        vec3 ink  = vec3(0.023529, 0.070588, 0.066667);
        vec3 teal = vec3(0.0, 0.376471, 0.364706);
        float u = clamp(py / 900.0, 0.0, 1.0);
        vec3 col = mix(deep, ink, u);
        float ph = 6.28318530718 * t / 5.5;
        float breath = 0.5 + 0.5 * sin(ph);
        float a1 = 0.55 * (0.92 + 0.08 * breath);
        float a2 = 0.28 * (0.90 + 0.10 * breath);
        float cx1 = (0.70 + 0.10 * uLightX) * uCssW;
        float cy1 = (0.18 - 0.08 * uLightY) * 720.0;
        float d1 = length(vec2((px - cx1) / (0.60 * uCssW), (py - cy1) / (0.55 * 720.0)));
        float f1 = a1 * max(0.0, 1.0 - d1 / 0.70) * clamp((720.0 - py) / 24.0, 0.0, 1.0);
        col = mix(col, teal, f1);
        float cx2 = (0.10 + 0.08 * uLightX) * uCssW;
        float cy2 = (0.0 - 0.06 * uLightY) * 720.0;
        float d2 = length(vec2((px - cx2) / (0.40 * uCssW), (py - cy2) / (0.40 * 720.0)));
        float f2 = a2 * max(0.0, 1.0 - d2 / 0.70) * clamp((720.0 - py) / 24.0, 0.0, 1.0);
        col = mix(col, teal, f2);
        col *= (0.975 + 0.040 * breath);
        return col;
      }
      void main() {
        float px = (vW.x / uViewW + 0.5) * uCssW;
        float py = (0.5 - vW.y / uViewH) * uCssH;
        vec3 col = cssColor(px, py, uTime);
        vec2 cell = vec2((vW.x / uViewW + 0.5) * uCols, (0.5 - vW.y / uViewH) * uRows);
        vec2 texel = vec2((floor(cell.x) + 0.5) / uCols, 1.0 - (floor(cell.y) + 0.5) / uRows);
        float gone = texture2D(uGone, texel).r;
        vec3 voidC = vec3(0.023529, 0.070588, 0.066667);
        col = mix(col, voidC, gone);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const cubeMat = new THREE.ShaderMaterial({
    depthWrite: true,
    depthTest: true,
    vertexShader: /* glsl */ `
      varying vec3 vCol;
      varying vec3 vN;
      void main() {
        #ifdef USE_INSTANCING
          mat4 m = modelMatrix * instanceMatrix;
        #else
          mat4 m = modelMatrix;
        #endif
        vec4 wp = m * vec4(position, 1.0);
        vN = normalize((m * vec4(normal, 0.0)).xyz);
        #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
        #else
          vCol = vec3(0.04, 0.12, 0.115);
        #endif
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      varying vec3 vN;
      void main() {
        vec3 n = normalize(vN);
        float shade = 1.0;
        if (n.y > 0.55) shade = 1.32;
        else if (n.y < -0.55) shade = 0.42;
        else if (n.x > 0.55) shade = 0.60;
        else if (n.x < -0.55) shade = 0.70;
        else if (n.z < -0.55) shade = 0.38;
        gl_FragColor = vec4(vCol * shade, 1.0);
      }
    `,
  });

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), planeMat);
  plane.position.z = -0.02;
  scene.add(plane);

  let mesh = null, goneTex = null, goneData = null, colorAttr = null;
  const tmpM = new THREE.Matrix4();
  const tmpP = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  const tmpS = new THREE.Vector3();
  const axisN = new THREE.Vector3();
  const qTilt = new THREE.Quaternion();
  const qSpin = new THREE.Quaternion();
  const qId = new THREE.Quaternion();
  const planeZ = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hit = new THREE.Vector3();

  let cols = 0, rows = 0, n = 0;
  let viewW = 1, viewH = 1, cellW = 1, cellH = 1, cubeSize = 1;
  let restX, restY, diag, colOf, rowOf;
  let posX, posY, posZ, velX, velY, velZ, qx, qy, qz, qw, scl, vs, act, actV;
  let THR, VZ, SPREAD, UP, AX0, AX1, AX2, ANG, SPD;

  let pointerOn = false;
  let ptrX = 0, ptrY = 0, ptrPrevX = 0, ptrPrevY = 0, ptrSpeed = 0;
  let ptrClientX = 0, ptrClientY = 0;
  let ptrSmoothedOn = 0;
  let tSec = 0, lastTs = 0, running = false, raf = 0;
  let shPhase = 'off', shT = 0, shFrozen = false;
  const ripples = [];
  const trail = [];
  let lightTX = 0, lightTY = 0, lightX = 0, lightY = 0;
  let useMouseTilt = true;
  let orientHandler = null;
  let tiltAsked = false;
  let destroyed = false;
  const shields = [];
  let restBlocked = null;
  let shieldHits = 0;
  let shieldsReady = false;
  const flashTmp = { x: 0, y: 0 };
  let downX = 0, downY = 0, downT = 0, downMoved = false;
  let scrollY0 = 0, scrollT0 = 0, scrollVel = 0, scrollGust = 0;
  let scrollLX = 0, scrollLY = 0;

  function cssColorJS(px, py, cssW, cssH, t, out, i) {
    const u = Math.min(Math.max(py / GRAD_H, 0), 1);
    let r = DEEP[0] * (1 - u) + INK[0] * u;
    let g = DEEP[1] * (1 - u) + INK[1] * u;
    let b = DEEP[2] * (1 - u) + INK[2] * u;
    const ph = (2 * Math.PI * t) / PERIOD;
    const breath = 0.5 + 0.5 * Math.sin(ph);
    const over = (cx, cy, rx, ry, alpha) => {
      const d = Math.hypot((px - cx) / rx, (py - cy) / ry);
      let a = alpha * Math.max(0, 1 - d / 0.7);
      a *= Math.min(Math.max((GLOW_H - py) / 24, 0), 1);
      r = r * (1 - a) + TEAL[0] * a;
      g = g * (1 - a) + TEAL[1] * a;
      b = b * (1 - a) + TEAL[2] * a;
    };
    over((0.7 + 0.10 * lightX) * cssW, (0.18 - 0.08 * lightY) * GLOW_H, 0.6 * cssW, 0.55 * GLOW_H, 0.55 * (0.92 + 0.08 * breath));
    over((0.1 + 0.08 * lightX) * cssW, (0.0 - 0.06 * lightY) * GLOW_H, 0.4 * cssW, 0.4 * GLOW_H, 0.28 * (0.90 + 0.10 * breath));
    const mul = 0.975 + 0.040 * breath;
    out[i * 3] = Math.min(1, Math.max(0, r * mul / 255));
    out[i * 3 + 1] = Math.min(1, Math.max(0, g * mul / 255));
    out[i * 3 + 2] = Math.min(1, Math.max(0, b * mul / 255));
  }

  function dprCap() {
    const touch = (navigator.maxTouchPoints || 0) > 0 || window.innerWidth < 1000;
    return Math.min(window.devicePixelRatio || 1, touch ? 1.25 : 1.5);
  }

  function layoutGrid() {
    const w = Math.max(1, canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, canvas.clientHeight || window.innerHeight);
    renderer.setPixelRatio(dprCap());
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    let cellPx = Math.ceil(Math.sqrt((w * h) / MAX_CUBES));
    cols = Math.ceil(w / cellPx);
    rows = Math.ceil(h / cellPx);
    while (cols * rows > MAX_CUBES) {
      cellPx += 1;
      cols = Math.ceil(w / cellPx);
      rows = Math.ceil(h / cellPx);
    }
    n = cols * rows;
    const fov = (FOV * Math.PI) / 180;
    viewH = 10;
    viewW = viewH * (w / h);
    camera.position.set(0, 0, (viewH / 2) / Math.tan(fov / 2));
    camera.lookAt(0, 0, 0);
    cellW = viewW / cols;
    cellH = viewH / rows;
    cubeSize = Math.min(cellW, cellH);
    plane.scale.set(viewW * 1.06, viewH * 1.06, 1);
    planeU.uCssW.value = w; planeU.uCssH.value = h;
    planeU.uViewW.value = viewW; planeU.uViewH.value = viewH;
    planeU.uCols.value = cols; planeU.uRows.value = rows;

    restX = new Float32Array(n); restY = new Float32Array(n); diag = new Float32Array(n);
    colOf = new Uint16Array(n); rowOf = new Uint16Array(n);
    posX = new Float32Array(n); posY = new Float32Array(n); posZ = new Float32Array(n);
    velX = new Float32Array(n); velY = new Float32Array(n); velZ = new Float32Array(n);
    qx = new Float32Array(n); qy = new Float32Array(n); qz = new Float32Array(n); qw = new Float32Array(n);
    scl = new Float32Array(n); vs = new Float32Array(n); act = new Float32Array(n); actV = new Float32Array(n);
    THR = new Float32Array(n); VZ = new Float32Array(n); SPREAD = new Float32Array(n); UP = new Float32Array(n);
    AX0 = new Float32Array(n); AX1 = new Float32Array(n); AX2 = new Float32Array(n); ANG = new Float32Array(n); SPD = new Float32Array(n);
    goneData = new Uint8Array(cols * rows * 4);
    if (goneTex) goneTex.dispose();
    goneTex = new THREE.DataTexture(goneData, cols, rows, THREE.RGBAFormat);
    goneTex.flipY = false;
    goneTex.magFilter = THREE.NearestFilter;
    goneTex.minFilter = THREE.NearestFilter;
    goneTex.wrapS = THREE.ClampToEdgeWrapping;
    goneTex.wrapT = THREE.ClampToEdgeWrapping;
    goneTex.needsUpdate = true;
    planeU.uGone.value = goneTex;

    let i = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++, i++) {
        colOf[i] = c; rowOf[i] = r;
        restX[i] = -viewW / 2 + (c + 0.5) * cellW;
        restY[i] = viewH / 2 - (r + 0.5) * cellH;
        diag[i] = (c / Math.max(1, cols - 1) + r / Math.max(1, rows - 1)) / 2;
        posX[i] = restX[i]; posY[i] = restY[i]; posZ[i] = 0; qw[i] = 1; scl[i] = cubeSize;
        THR[i] = (0.88 * diag[i] + 0.12 * Math.random()) * 0.64;
        VZ[i] = (Math.random() < 0.62 ? -rng(0.35, 0.8) : rng(0.3, 1.2)) * 6.5;
        SPREAD[i] = rng(0.25, 0.7);
        UP[i] = rng(0.35, 1.25) * Math.min(cellW, cellH);
        let ax = Math.random() * 2 - 1, ay = Math.random() * 2 - 1, az = Math.random() * 2 - 1;
        const al = Math.hypot(ax, ay, az) || 1;
        AX0[i] = ax / al; AX1[i] = ay / al; AX2[i] = az / al;
        ANG[i] = rng(1.5, 4.5) * (Math.random() < 0.5 ? -1 : 1) * rng(0.5, 1.6);
        SPD[i] = rng(0.7, 1.4);
      }
    }
    if (mesh) { scene.remove(mesh); mesh.dispose(); }
    mesh = new THREE.InstancedMesh(boxGeo, cubeMat, n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    tmpS.set(0, 0, 0); tmpQ.identity(); tmpP.set(0, 0, -1);
    tmpM.compose(tmpP, tmpQ, tmpS);
    const c0 = new THREE.Color();
    for (let k = 0; k < n; k++) { mesh.setMatrixAt(k, tmpM); mesh.setColorAt(k, c0); }
    colorAttr = mesh.instanceColor;
    colorAttr.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    if (shPhase !== 'off' && !shFrozen) { shPhase = 'off'; shT = 0; }
  }

  function pointerToWorld(cx, cy) {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    ndc.set((cx / w) * 2 - 1, -(cy / h) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return !!ray.ray.intersectPlane(planeZ, hit);
  }

  function worldToClient(wx, wy, out) {
    tmpP.set(wx, wy, 0).project(camera);
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    out.x = (tmpP.x * 0.5 + 0.5) * w;
    out.y = (-tmpP.y * 0.5 + 0.5) * h;
    return out;
  }

  function setPointer(cx, cy, down, moving) {
    ptrClientX = cx; ptrClientY = cy;
    if (!pointerToWorld(cx, cy)) return;
    if (pointerOn) {
      const dt = Math.max(1 / 60, 0.016);
      ptrSpeed = Math.hypot(hit.x - ptrX, hit.y - ptrY) / dt;
    }
    ptrPrevX = ptrX; ptrPrevY = ptrY;
    ptrX = hit.x; ptrY = hit.y;
    if (down) pointerOn = true;
    if (extras && state.trail && (down || moving) && pointerOn) {
      const last = trail[trail.length - 1];
      if (!last || Math.hypot(ptrX - last.x, ptrY - last.y) > Math.min(cellW, cellH) * 0.22) {
        trail.push({ x: ptrX, y: ptrY, t: tSec, s: ptrSpeed });
        if (trail.length > 16) trail.shift();
      }
    }
    if (extras && state.tilt && useMouseTilt) {
      const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
      lightTX = (cx / w) * 2 - 1;
      lightTY = -((cy / h) * 2 - 1);
    }
  }

  function needsTiltPermission() {
    return typeof DeviceOrientationEvent !== 'undefined'
      && typeof DeviceOrientationEvent.requestPermission === 'function';
  }
  async function askTilt() {
    if (tiltAsked || !state.tilt) return false;
    tiltAsked = true;
    try {
      if (needsTiltPermission()) {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== 'granted') { useMouseTilt = true; return false; }
      }
      if (!orientHandler) {
        orientHandler = onOrient;
        window.addEventListener('deviceorientation', onOrient, true);
      }
      useMouseTilt = false;
      return true;
    } catch {
      useMouseTilt = true;
      return false;
    }
  }
  function onOrient(e) {
    if (!state.tilt) return;
    const gx = Math.max(-1, Math.min(1, (e.gamma || 0) / 35));
    const gy = Math.max(-1, Math.min(1, (e.beta || 0) / 45));
    lightTX = gx;
    lightTY = gy;
    useMouseTilt = false;
  }
  function maybeRipple(x, y) {
    if (!extras || !state.ripple) return;
    if (downMoved) return;
    if (Math.hypot(x - downX, y - downY) > 14) return;
    if ((tSec - downT) > 0.45) return;
    if (!pointerToWorld(x, y)) return;
    ripples.push({ x: hit.x, y: hit.y, t: tSec });
    if (ripples.length > 6) ripples.shift();
  }
  function onPtrDown(e) {
    downX = e.clientX; downY = e.clientY; downT = tSec; downMoved = false;
    setPointer(e.clientX, e.clientY, true, false);
    if (state.tilt) askTilt();
  }
  function onPtrMove(e) {
    if (e.pointerType === 'mouse' || pointerOn) {
      if (e.pointerType === 'mouse') pointerOn = true;
      if (Math.hypot((e.clientX || 0) - downX, (e.clientY || 0) - downY) > 14) downMoved = true;
      setPointer(e.clientX, e.clientY, pointerOn, true);
    }
  }
  function onPtrUp(e) {
    const x = e && e.clientX != null ? e.clientX : downX;
    const y = e && e.clientY != null ? e.clientY : downY;
    maybeRipple(x, y);
    pointerOn = false;
    ptrSpeed = 0;
  }
  // Browsers fire pointercancel when a touch becomes a scroll. Do not drop the
  // finger — keep tracking via touchmove (clientX/Y on the fixed canvas).
  function onPtrCancel() { /* keep pointerOn; touchend will clear it */ }
  function onTouchMove(e) {
    const t = e.touches && e.touches[0];
    if (!t) return;
    if (Math.hypot(t.clientX - downX, t.clientY - downY) > 14) downMoved = true;
    pointerOn = true;
    setPointer(t.clientX, t.clientY, true, true);
  }
  function onTouchStart(e) {
    const t = e.touches && e.touches[0];
    if (!t) return;
    downX = t.clientX; downY = t.clientY; downT = tSec; downMoved = false;
    pointerOn = true;
    setPointer(t.clientX, t.clientY, true, false);
    if (state.tilt) askTilt();
  }
  function onTouchEnd(e) {
    if (e.touches && e.touches.length) {
      const t = e.touches[0];
      setPointer(t.clientX, t.clientY, true, true);
      return;
    }
    const t = e.changedTouches && e.changedTouches[0];
    if (t) maybeRipple(t.clientX, t.clientY);
    pointerOn = false;
    ptrSpeed = 0;
  }
  function onScroll() {
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    const now = performance.now();
    const dt = Math.max(0.008, (now - (scrollT0 || now)) / 1000);
    scrollVel = (y - scrollY0) / dt;
    scrollY0 = y;
    scrollT0 = now;
    scrollGust = Math.min(0.55, Math.max(scrollGust * 0.55, Math.abs(scrollVel) / 2800));
    const docH = Math.max(1, (document.documentElement.scrollHeight || 1) - window.innerHeight);
    const p = Math.max(0, Math.min(1, y / docH));
    scrollLX = p * 0.18;
    scrollLY = p * 0.12;
  }


  function isFlashOnly(el) {
    return el.id === 'go' || el.id === 'rec' || !!(el.parentElement && el.parentElement.classList && el.parentElement.classList.contains('steps'));
  }

  function collectShields() {
    if (shields.length) return;
    document.querySelectorAll(SHIELD_SEL).forEach((el) => {
      shields.push({
        el,
        flashOnly: isFlashOnly(el),
        ok: false,
        cx0: 0, cy0: 0, cx1: 0, cy1: 0, vw: 1, vh: 1,
        wx0: 0, wy0: 0, wx1: 0, wy1: 0,
        flashes: [],
        lastFlashT: -99,
        lastSwellT: -99,
        ringHitT: [],
        shBit: false,
        glow: 0,
        light: 0,
        swell: 0,
        hx: 50,
        hy: 0,
        rad: RAD_HOLD,
        edgeInit: false,
        swellAimX: 50,
        swellAimY: 0,
        hits: 0,
      });
    });
    if (shields.length) document.documentElement.classList.add('ui-play');
  }

  function syncShields() {
    collectShields();
    if (!shields.length) return;
    const vw = window.innerWidth || 1, vh = window.innerHeight || 1;
    const margin = 64;
    for (let s = 0; s < shields.length; s++) {
      const sh = shields[s];
      const el = sh.el;
      if (!el.isConnected || el.closest('[hidden]')) { sh.ok = false; continue; }
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) { sh.ok = false; continue; }
      if (r.bottom < -margin || r.top > vh + margin || r.right < -margin || r.left > vw + margin) {
        sh.ok = false; continue;
      }
      sh.cx0 = r.left; sh.cy0 = r.top; sh.cx1 = r.right; sh.cy1 = r.bottom;
      sh.vw = r.width; sh.vh = r.height;
      const corners = [[r.left, r.top], [r.right, r.top], [r.right, r.bottom], [r.left, r.bottom]];
      let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity, ok = true;
      for (let k = 0; k < 4; k++) {
        if (!pointerToWorld(corners[k][0], corners[k][1])) { ok = false; break; }
        if (hit.x < minx) minx = hit.x; if (hit.x > maxx) maxx = hit.x;
        if (hit.y < miny) miny = hit.y; if (hit.y > maxy) maxy = hit.y;
      }
      sh.wx0 = minx; sh.wy0 = miny; sh.wx1 = maxx; sh.wy1 = maxy;
      sh.ok = ok;
    }
    if (!restBlocked || restBlocked.length !== n) restBlocked = new Uint8Array(Math.max(n, 1));
    const inset = Math.min(cellW, cellH) * 0.12;
    for (let i = 0; i < n; i++) {
      restBlocked[i] = 0;
      for (let s = 0; s < shields.length; s++) {
        const sh = shields[s];
        if (!sh.ok || sh.flashOnly) continue;
        if (restX[i] > sh.wx0 + inset && restX[i] < sh.wx1 - inset && restY[i] > sh.wy0 + inset && restY[i] < sh.wy1 - inset) {
          restBlocked[i] = 1; break;
        }
      }
    }
    shieldsReady = true;
  }

  function activeFlashCount() {
    let c = 0;
    for (let s = 0; s < shields.length; s++) c += shields[s].flashes.length;
    return c;
  }

  function spawnFlash(sh, clientX, clientY, strength) {
    if (!sh || !sh.ok) return false;
    if (tSec - sh.lastSwellT < SWELL_GAP) return false;
    if (activeFlashCount() >= MAX_FLASH) {
      let oldest = null, ot = Infinity;
      for (let s = 0; s < shields.length; s++) {
        const fl = shields[s].flashes;
        if (fl.length && fl[0].t < ot) { ot = fl[0].t; oldest = fl; }
      }
      if (oldest) oldest.shift();
    }
    let px = ((clientX - sh.cx0) / Math.max(1, sh.vw)) * 100;
    let py = ((clientY - sh.cy0) / Math.max(1, sh.vh)) * 100;
    px = Math.max(-2, Math.min(102, px));
    py = Math.max(-2, Math.min(102, py));
    const add = Math.min(SWELL_ADD, 0.08 + (strength || 1) * 0.08);
    // Interpolate a brightness swell. Never restart opacity from 0.
    sh.swell = Math.min(0.28, sh.swell + add);
    sh.swellAimX = px;
    sh.swellAimY = py;
    sh.flashes.push({ x: px, y: py, t: tSec, a: add });
    if (sh.flashes.length > 2) sh.flashes.shift();
    sh.lastFlashT = tSec;
    sh.lastSwellT = tSec;
    sh.hits += 1;
    shieldHits += 1;
    return true;
  }

  function touchedShield() {
    if (!(pointerOn || ptrSmoothedOn > 0.2)) return null;
    const x = ptrClientX, y = ptrClientY, pad = 6;
    let best = null, area = Infinity;
    for (let s = 0; s < shields.length; s++) {
      const sh = shields[s];
      if (!sh.ok) continue;
      if (x < sh.cx0 - pad || x > sh.cx1 + pad || y < sh.cy0 - pad || y > sh.cy1 + pad) continue;
      const a = sh.vw * sh.vh;
      if (a < area) { area = a; best = sh; }
    }
    return best;
  }

  function closestEdgePoint(sh, x, y) {
    const cx = Math.max(sh.cx0, Math.min(x, sh.cx1));
    const cy = Math.max(sh.cy0, Math.min(y, sh.cy1));
    const dL = Math.abs(cx - sh.cx0), dR = Math.abs(sh.cx1 - cx);
    const dT = Math.abs(cy - sh.cy0), dB = Math.abs(sh.cy1 - cy);
    const m = Math.min(dL, dR, dT, dB);
    if (m === dL) return { x: sh.cx0, y: cy };
    if (m === dR) return { x: sh.cx1, y: cy };
    if (m === dT) return { x: cx, y: sh.cy0 };
    return { x: cx, y: sh.cy1 };
  }

  function evictInvolvesTouched(ev, tw) {
    if (!ev || !tw || !ev.sh) return false;
    if (ev.sh === tw) return true;
    return tw.cx0 >= ev.sh.cx0 - 2 && tw.cy0 >= ev.sh.cy0 - 2
      && tw.cx1 <= ev.sh.cx1 + 2 && tw.cy1 <= ev.sh.cy1 + 2;
  }

  function flashTouchedNear(wx, wy, strength) {
    const tw = touchedShield();
    if (!tw) return false;
    worldToClient(wx, wy, flashTmp);
    let cx = flashTmp.x, cy = flashTmp.y;
    if (cx < tw.cx0 - 10 || cx > tw.cx1 + 10 || cy < tw.cy0 - 10 || cy > tw.cy1 + 10) {
      const e = closestEdgePoint(tw, ptrClientX, ptrClientY);
      cx = e.x; cy = e.y;
    }
    return spawnFlash(tw, cx, cy, strength);
  }

  function evictPoint(x, y, rad) {
    let moved = false, nx = 0, ny = 0, hitSh = null;
    for (let iter = 0; iter < 2; iter++) {
      let any = false;
      for (let s = 0; s < shields.length; s++) {
        const sh = shields[s];
        if (!sh.ok || sh.flashOnly) continue;
        const x0 = sh.wx0 - rad, x1 = sh.wx1 + rad, y0 = sh.wy0 - rad, y1 = sh.wy1 + rad;
        if (x <= x0 || x >= x1 || y <= y0 || y >= y1) continue;
        const pL = x - x0, pR = x1 - x, pB = y - y0, pT = y1 - y;
        const m = Math.min(pL, pR, pB, pT);
        if (m === pL) { x = x0; nx = -1; ny = 0; }
        else if (m === pR) { x = x1; nx = 1; ny = 0; }
        else if (m === pB) { y = y0; nx = 0; ny = -1; }
        else { y = y1; nx = 0; ny = 1; }
        hitSh = sh; any = true; moved = true;
      }
      if (!any) break;
    }
    return moved ? { x, y, nx, ny, sh: hitSh } : null;
  }

  function applyEvict(i, rad, doFlash) {
    const ev = evictPoint(posX[i], posY[i], rad);
    if (!ev) return false;
    const vin = velX[i] * ev.nx + velY[i] * ev.ny;
    posX[i] = ev.x; posY[i] = ev.y;
    if (vin > 0) {
      velX[i] -= 1.7 * vin * ev.nx;
      velY[i] -= 1.7 * vin * ev.ny;
    }
    if (doFlash && (vin > 0.9 || Math.hypot(velX[i], velY[i]) > 2)) {
      const tw = touchedShield();
      if (tw && evictInvolvesTouched(ev, tw)) {
        flashTouchedNear(ev.x + ev.nx * rad, ev.y + ev.ny * rad, Math.min(1, 0.55 + vin * 0.12));
      }
    }
    return true;
  }

  function tickShieldWaves() {
    if (!shields.length) return;
    // Ripple rings and shatter waves no longer flash every shield they cross.
    // Render-done: at most a subtle edge pulse on the stage only.
    const p = allowShatter ? shatterP() : -1;
    if (p >= 0) {
      let pulsed = false;
      for (let s = 0; s < shields.length; s++) {
        const sh = shields[s];
        if (!sh.ok || sh.shBit) continue;
        if (sh.flashOnly || !sh.el.classList.contains('stage')) continue;
        sh.shBit = true;
        spawnFlash(sh, sh.cx0 + sh.vw * 0.5, sh.cy0 + sh.vh * 0.12, 0.38);
        pulsed = true;
      }
      if (!pulsed) {
        for (let s = 0; s < shields.length; s++) {
          const sh = shields[s];
          if (!sh.ok || sh.shBit || sh.el.id !== 'go') continue;
          sh.shBit = true;
          spawnFlash(sh, sh.cx0 + sh.vw * 0.5, sh.cy0 + sh.vh * 0.5, 0.38);
        }
      }
    } else {
      for (let s = 0; s < shields.length; s++) shields[s].shBit = false;
    }
  }

  function paintShields(dt) {
    const step = Math.max(0.001, dt || 1 / 60);
    const tw = touchedShield();
    const breath = Math.sin(tSec * Math.PI * 2 * BREATH_HZ);
    for (let s = 0; s < shields.length; s++) {
      const sh = shields[s];
      const el = sh.el;
      while (sh.flashes.length && tSec - sh.flashes[0].t > FLASH_LIFE) sh.flashes.shift();
      const stagePulse = sh.shBit && sh.el.classList.contains('stage') && !sh.flashOnly;
      let want = 0;
      if (tw === sh) {
        want = HOLD_A + BREATH_A * breath;
        const e = closestEdgePoint(sh, ptrClientX, ptrClientY);
        let tx = ((e.x - sh.cx0) / Math.max(1, sh.vw)) * 100;
        let ty = ((e.y - sh.cy0) / Math.max(1, sh.vh)) * 100;
        if (sh.swell > 0.02) {
          tx = tx + (sh.swellAimX - tx) * Math.min(0.45, sh.swell / 0.28);
          ty = ty + (sh.swellAimY - ty) * Math.min(0.45, sh.swell / 0.28);
        }
        if (!sh.edgeInit) {
          sh.hx = tx; sh.hy = ty; sh.edgeInit = true;
        } else {
          const k = 1 - Math.exp(-step * EDGE_FOLLOW);
          sh.hx += (tx - sh.hx) * k;
          sh.hy += (ty - sh.hy) * k;
        }
      } else if (!stagePulse) {
        sh.edgeInit = false;
      }
      const tau = want > sh.light ? (TOUCH_IN / 3) : (TOUCH_OUT / 3);
      sh.light += (want - sh.light) * (1 - Math.exp(-step / Math.max(0.02, tau)));
      sh.swell += (0 - sh.swell) * (1 - Math.exp(-step / Math.max(0.04, SWELL_DECAY / 3)));
      if (sh.light < 1e-4) sh.light = 0;
      if (sh.swell < 1e-4) sh.swell = 0;
      const a = Math.max(0, Math.min(1, sh.light + sh.swell));
      sh.rad = RAD_HOLD + 6 * breath * (tw === sh ? 1 : 0) + sh.swell * 22;
      el.style.setProperty('--ui-hit-a', a.toFixed(3));
      el.style.setProperty('--ui-hit-x', sh.hx.toFixed(1) + '%');
      el.style.setProperty('--ui-hit-y', sh.hy.toFixed(1) + '%');
      el.style.setProperty('--ui-hit-r', sh.rad.toFixed(0) + 'px');
      const isGlow = sh.el.id === 'go' || sh.el.id === 'rec' || sh.flashOnly;
      let gWant = 0;
      if (isGlow && tw === sh) gWant = 0.7 + sh.swell * 0.25 + 0.04 * breath;
      const gTau = gWant > sh.glow ? (TOUCH_IN / 3) : (TOUCH_OUT / 3);
      sh.glow = Math.max(0, Math.min(1, sh.glow + (gWant - sh.glow) * (1 - Math.exp(-step / Math.max(0.02, gTau)))));
      if (isGlow) el.style.setProperty('--ui-glow', sh.glow.toFixed(3));
      else el.style.removeProperty('--ui-glow');
    }
  }

  function clearShieldStyles() {
    document.documentElement.classList.remove('ui-play');
    for (let s = 0; s < shields.length; s++) {
      const el = shields[s].el;
      el.style.transform = '';
      el.style.removeProperty('--ui-hit-a');
      el.style.removeProperty('--ui-hit-x');
      el.style.removeProperty('--ui-hit-y');
      el.style.removeProperty('--ui-hit-r');
      el.style.removeProperty('--ui-glow');
    }
  }

  function shatterP() {
    if (shPhase === 'off') return -1;
    if (shPhase === 'out') return Math.min(1, shT / SHATTER_OUT);
    if (shPhase === 'hold') return 1;
    if (shPhase === 'back') return Math.max(0, 1 - shT / SHATTER_BACK);
    return -1;
  }
  function tickShatter(dt) {
    if (!allowShatter || shFrozen || shPhase === 'off') return;
    shT += dt;
    if (shPhase === 'out' && shT >= SHATTER_OUT) { shPhase = 'hold'; shT = 0; }
    else if (shPhase === 'hold' && shT >= SHATTER_HOLD) { shPhase = 'back'; shT = 0; }
    else if (shPhase === 'back' && shT >= SHATTER_BACK) {
      shPhase = 'off'; shT = 0;
      for (let i = 0; i < n; i++) {
        velX[i] = velY[i] = velZ[i] = 0;
        act[i] = 0; actV[i] = 0;
        posX[i] = restX[i]; posY[i] = restY[i]; posZ[i] = 0;
        qx[i] = qy[i] = qz[i] = 0; qw[i] = 1; scl[i] = cubeSize;
        goneData[(rowOf[i] * cols + colOf[i]) * 4] = 0;
      }
      if (goneTex) goneTex.needsUpdate = true;
    }
  }

  function extraActivation(i) {
    let a = 0;
    if (extras && state.ripple && ripples.length) {
      const speed = Math.min(cellW, cellH) * 8.5;
      const band = Math.min(cellW, cellH) * 0.95;
      for (let k = 0; k < ripples.length; k++) {
        const rp = ripples[k];
        const age = tSec - rp.t;
        if (age < 0 || age > 1.15) continue;
        const dist = Math.hypot(restX[i] - rp.x, restY[i] - rp.y);
        const ring = Math.exp(-(((dist - age * speed) / band) ** 2));
        const fade = Math.exp(-age / 0.72);
        a = Math.max(a, ring * fade);
      }
    }
    if (extras && state.trail && trail.length) {
      const rad = Math.min(cellW, cellH) * 3.4;
      for (let k = 0; k < trail.length; k++) {
        const p = trail[k];
        const age = tSec - p.t;
        if (age > 0.7) continue;
        const dist = Math.hypot(restX[i] - p.x, restY[i] - p.y);
        if (dist >= rad) continue;
        const fall = (1 - dist / rad);
        const fade = Math.exp(-age / 0.42);
        a = Math.max(a, fall * fall * fade * 0.95);
      }
    }
    if (scrollGust > 0.04) {
      const band = 0.5 + 0.5 * Math.sin((scrollY0 / 260) + restY[i] * 0.55);
      a = Math.max(a, band * scrollGust * 0.2);
    }
    return a;
  }

  function frame(ts) {
    if (!running || destroyed) return;
    const dt = Math.min(0.045, lastTs ? (ts - lastTs) / 1000 : 1 / 60);
    lastTs = ts;
    tSec += dt;
    tickShatter(dt);
    planeU.uTime.value = tSec;
    lightX += (lightTX - lightX) * (1 - Math.exp(-dt * 6));
    lightY += (lightTY - lightY) * (1 - Math.exp(-dt * 6));
    scrollGust *= Math.exp(-dt * 2.8);
    planeU.uLightX.value = lightX + scrollLX;
    planeU.uLightY.value = lightY + scrollLY;

    if (trail.length && tSec - trail[0].t > 0.7) {
      while (trail.length && tSec - trail[0].t > 0.7) trail.shift();
    }
    if (ripples.length && tSec - ripples[0].t > 1.2) {
      while (ripples.length && tSec - ripples[0].t > 1.2) ripples.shift();
    }

    syncShields();
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const p = allowShatter ? shatterP() : -1;
    const shattering = p >= 0;
    const influence = pointerOn ? 1 : 0;
    ptrSmoothedOn += (influence - ptrSmoothedOn) * (1 - Math.exp(-dt * 10));

    const radius = Math.min(cellW, cellH) * 5.6;
    const w0 = 16, zc = 0.88;
    const sk = w0 * w0, sd = 2 * zc * w0;
    const colors = colorAttr.array;
    let goneDirty = false;

    for (let i = 0; i < n; i++) {
      const px = ((colOf[i] + 0.5) / cols) * w;
      const py = ((rowOf[i] + 0.5) / rows) * h;
      cssColorJS(px, py, w, h, tSec, colors, i);

      let tx = restX[i], ty = restY[i], tz = 0, tscl = cubeSize;
      qId.identity();
      let gone = 0, hide = false;

      if (shattering) {
        const age = (p - THR[i]) * (p > THR[i] ? SPD[i] : 1);
        const k = Math.min(1, Math.max(0, age / LIFE));
        if (age < -0.04) { hide = true; gone = 0; }
        else if (age < 0) {
          const pre = 1 + age / 0.07;
          tz = pre * 0.10 * Math.min(cellW, cellH);
          tscl = cubeSize * (1 - 0.10 * pre);
          gone = pre * 0.35;
          act[i] = Math.max(0, pre);
          posX[i] = tx; posY[i] = ty; posZ[i] = tz; scl[i] = tscl;
          qx[i] = qy[i] = qz[i] = 0; qw[i] = 1;
          velX[i] = velY[i] = velZ[i] = 0;
        } else {
          const e = k ** 1.4;
          tz = VZ[i] * e;
          tx = restX[i] * (1 + SPREAD[i] * e);
          ty = restY[i] * (1 + SPREAD[i] * 0.5 * e) + UP[i] * e;
          tscl = cubeSize * (1 - 0.35 * e);
          axisN.set(AX0[i], AX1[i], AX2[i]);
          qSpin.setFromAxisAngle(axisN, ANG[i] * age);
          qId.copy(qSpin);
          gone = Math.min(1, 0.35 + 0.65 * Math.min(1, k / 0.25));
          if (k > 0.82) hide = true;
          act[i] = 1;
          posX[i] = tx; posY[i] = ty; posZ[i] = tz; scl[i] = tscl;
          qx[i] = qId.x; qy[i] = qId.y; qz[i] = qId.z; qw[i] = qId.w;
          velX[i] = velY[i] = velZ[i] = 0;
        }
      } else {
        const dx = ptrX - restX[i], dy = ptrY - restY[i];
        const dist = Math.hypot(dx, dy);
        const fall = (ptrSmoothedOn > 0.001 && dist < radius) ? (1 - dist / radius) : 0;
        let tgtAct = fall * fall * ptrSmoothedOn;
        if (extras) tgtAct = Math.max(tgtAct, extraActivation(i));
        const live = tgtAct > ACT_EPS || act[i] > ACT_EPS || actV[i] * actV[i] > 1e-6;
        if (!live) {
          hide = true; act[i] = 0;
        } else {
          actV[i] += ((tgtAct - act[i]) * sk - actV[i] * sd) * dt;
          act[i] += actV[i] * dt;
          if (act[i] < 0) { act[i] = 0; actV[i] = 0; }
          const a = act[i];
          if (a <= ACT_EPS) {
            hide = true;
            posX[i] = restX[i]; posY[i] = restY[i]; posZ[i] = 0;
            velX[i] = velY[i] = velZ[i] = 0;
            qx[i] = qy[i] = qz[i] = 0; qw[i] = 1; scl[i] = cubeSize;
          } else {
            const ux = dist > 1e-5 ? dx / dist : 0;
            const uy = dist > 1e-5 ? dy / dist : 0;
            tx = restX[i] + ux * a * 0.72 * dist;
            ty = restY[i] + uy * a * 0.72 * dist;
            tz = a * Math.min(cellW, cellH) * 1.25;
            const evT = evictPoint(tx, ty, cubeSize * 0.45);
            if (evT) { tx = evT.x; ty = evT.y; }
            const gap = 1 - 0.10 * Math.min(1, Math.max(0, (a - 0.08) / 0.92));
            tscl = cubeSize * gap * (1 + a * 0.06);
            velX[i] += ((tx - posX[i]) * sk - velX[i] * sd) * dt; posX[i] += velX[i] * dt;
            velY[i] += ((ty - posY[i]) * sk - velY[i] * sd) * dt; posY[i] += velY[i] * dt;
            velZ[i] += ((tz - posZ[i]) * sk - velZ[i] * sd) * dt; posZ[i] += velZ[i] * dt;
            applyEvict(i, Math.max(scl[i], cubeSize) * 0.45, true);
            vs[i] += ((tscl - scl[i]) * sk - vs[i] * sd) * dt; scl[i] += vs[i] * dt;
            const tiltA = a * 0.70;
            if (tiltA > 1e-4) {
              axisN.set(-uy, ux, 0);
              if (axisN.lengthSq() > 1e-8) { axisN.normalize(); qTilt.setFromAxisAngle(axisN, tiltA); }
              else qTilt.identity();
            } else qTilt.identity();
            tmpQ.set(qx[i], qy[i], qz[i], qw[i]);
            if (tmpQ.lengthSq() < 1e-8) tmpQ.identity(); else tmpQ.normalize();
            tmpQ.slerp(qTilt, 1 - Math.exp(-dt * 14));
            qx[i] = tmpQ.x; qy[i] = tmpQ.y; qz[i] = tmpQ.z; qw[i] = tmpQ.w;
          }
        }
      }

      if (restBlocked && restBlocked[i]) { hide = true; gone = 0; }
      else if (!hide && shattering) applyEvict(i, Math.max(scl[i], cubeSize) * 0.45, true);

      const gi = (rowOf[i] * cols + colOf[i]) * 4;
      const gv = hide && !shattering ? 0 : Math.round(Math.min(255, Math.max(0, gone * 255)));
      if (goneData[gi] !== gv) { goneData[gi] = gv; goneDirty = true; }

      if (hide) {
        tmpP.set(restX[i], restY[i], -1); tmpQ.identity(); tmpS.set(0, 0, 0);
        tmpM.compose(tmpP, tmpQ, tmpS);
        mesh.setMatrixAt(i, tmpM);
        continue;
      }
      tmpP.set(posX[i], posY[i], posZ[i]);
      tmpQ.set(qx[i], qy[i], qz[i], qw[i]);
      tmpS.set(scl[i], scl[i], Math.max(scl[i] * 0.55, cubeSize * 0.35));
      tmpM.compose(tmpP, tmpQ, tmpS);
      mesh.setMatrixAt(i, tmpM);
    }
    tickShieldWaves();
    paintShields(dt);
    colorAttr.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
    if (goneDirty) goneTex.needsUpdate = true;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (running || destroyed) return;
    running = true; lastTs = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function onVis() { if (document.hidden) stop(); else start(); }
  function onResize() { if (!destroyed) layoutGrid(); }

  // window listeners: never preventDefault, always passive — must not block taps/scroll
  const pasv = { passive: true };
  window.addEventListener('pointerdown', onPtrDown, pasv);
  window.addEventListener('pointermove', onPtrMove, pasv);
  window.addEventListener('pointerup', onPtrUp, pasv);
  window.addEventListener('pointercancel', onPtrCancel, pasv);
  window.addEventListener('touchstart', onTouchStart, pasv);
  window.addEventListener('touchmove', onTouchMove, pasv);
  window.addEventListener('touchend', onTouchEnd, pasv);
  window.addEventListener('touchcancel', onTouchEnd, pasv);
  window.addEventListener('scroll', onScroll, pasv);
  window.addEventListener('resize', onResize, pasv);
  document.addEventListener('visibilitychange', onVis);

  layoutGrid();
  start();
  document.documentElement.classList.add('bg-live');
  // Android / desktop: listen now. iOS requires a user-gesture permission on first tap.
  if (state.tilt && !needsTiltPermission()) {
    if (!orientHandler) {
      orientHandler = onOrient;
      window.addEventListener('deviceorientation', onOrient, true);
    }
  }
  onScroll();

  function resetCubes() {
    for (let i = 0; i < n; i++) {
      posX[i] = restX[i]; posY[i] = restY[i]; posZ[i] = 0;
      velX[i] = velY[i] = velZ[i] = vs[i] = 0;
      qx[i] = qy[i] = qz[i] = 0; qw[i] = 1; scl[i] = cubeSize; act[i] = 0; actV[i] = 0;
      goneData[(rowOf[i] * cols + colOf[i]) * 4] = 0;
    }
    if (goneTex) goneTex.needsUpdate = true;
    ripples.length = 0; trail.length = 0;
  }

  function snapField(aMul, cxn, cyn, extraPts) {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    if (pointerToWorld(cxn * w, cyn * h)) { ptrX = hit.x; ptrY = hit.y; }
    const radius = Math.min(cellW, cellH) * 5.6;
    for (let i = 0; i < n; i++) {
      const dx = ptrX - restX[i], dy = ptrY - restY[i];
      const dist = Math.hypot(dx, dy);
      const fall = dist < radius ? (1 - dist / radius) : 0;
      let a = fall * fall * aMul;
      if (extraPts) {
        for (let k = 0; k < extraPts.length; k++) {
          const p = extraPts[k];
          const d2 = Math.hypot(restX[i] - p.x, restY[i] - p.y);
          const rad = p.rad || radius * 0.6;
          if (d2 < rad) {
            const f = 1 - d2 / rad;
            a = Math.max(a, f * f * (p.a || 0.7));
          }
        }
      }
      act[i] = a; actV[i] = 0;
      const ux = dist > 1e-5 ? dx / dist : 0, uy = dist > 1e-5 ? dy / dist : 0;
      if (a <= ACT_EPS) {
        posX[i] = restX[i]; posY[i] = restY[i]; posZ[i] = 0; scl[i] = cubeSize;
        qx[i] = qy[i] = qz[i] = 0; qw[i] = 1;
      } else {
        posX[i] = restX[i] + ux * a * 0.72 * dist;
        posY[i] = restY[i] + uy * a * 0.72 * dist;
        posZ[i] = a * Math.min(cellW, cellH) * 1.25;
        const gap = 1 - 0.10 * Math.min(1, Math.max(0, (a - 0.08) / 0.92));
        scl[i] = cubeSize * gap * (1 + a * 0.06);
        axisN.set(-uy, ux, 0);
        if (axisN.lengthSq() > 1e-8) {
          axisN.normalize();
          qTilt.setFromAxisAngle(axisN, a * 0.70);
          qx[i] = qTilt.x; qy[i] = qTilt.y; qz[i] = qTilt.z; qw[i] = qTilt.w;
        } else { qx[i] = qy[i] = qz[i] = 0; qw[i] = 1; }
      }
      goneData[(rowOf[i] * cols + colOf[i]) * 4] = 0;
    }
    if (goneTex) goneTex.needsUpdate = true;
  }

  const api = {
    setRipple(v) { state.ripple = !!v; if (!v) ripples.length = 0; },
    setTrail(v) { state.trail = !!v; if (!v) trail.length = 0; },
    setTilt(v) { state.tilt = !!v; if (!v) { lightTX = 0; lightTY = 0; } },
    requestTiltPermission() { return askTilt(); },
    state() {
      let active = 0;
      for (let i = 0; i < n; i++) if (act[i] > ACT_EPS) active++;
      return {
        pointerOn, ptrX, ptrY, ptrSmoothedOn,
        ptrClientX, ptrClientY,
        lightX, lightY,
        scrollY: scrollY0, scrollGust, scrollLX, scrollLY,
        n, active, shPhase, p: shatterP(), tilt: state.tilt, ripple: state.ripple, trail: state.trail,
        shieldHits, shields: shields.length,
      };
    },
    shields() {
      return {
        on: document.documentElement.classList.contains('ui-play'),
        hits: shieldHits,
        ready: shieldsReady,
        pointerOn, cx: ptrClientX, cy: ptrClientY,
        touched: (function () {
          const tw = touchedShield();
          return tw ? { tag: tw.el.tagName, id: tw.el.id || '', cls: typeof tw.el.className === 'string' ? tw.el.className : '' } : null;
        })(),
        items: shields.map((sh) => ({
          tag: sh.el.tagName,
          id: sh.el.id || '',
          cls: typeof sh.el.className === 'string' ? sh.el.className : '',
          flashOnly: sh.flashOnly,
          ok: sh.ok,
          hits: sh.hits,
          flashes: sh.flashes.length,
          a: parseFloat(sh.el.style.getPropertyValue('--ui-hit-a') || '0') || 0,
          glow: sh.glow,
          light: sh.light,
          swell: sh.swell,
          transform: sh.el.style.transform || '',
        })),
      };
    },
    ui() {
      const out = {
        pointerOn, ptrSmoothedOn, cx: ptrClientX, cy: ptrClientY,
        lightX, lightY, shPhase, p: shatterP(),
        ripples: [], trail: [],
        cubeR: 80,
      };
      const tmpC = { x: 0, y: 0 };
      const speed = Math.min(cellW, cellH) * 8.5;
      const bandW = Math.min(cellW, cellH) * 0.95;
      worldToClient(0, 0, tmpC);
      const o0x = tmpC.x, o0y = tmpC.y;
      worldToClient(Math.min(cellW, cellH) * 5.6, 0, tmpC);
      out.cubeR = Math.max(48, Math.hypot(tmpC.x - o0x, tmpC.y - o0y));
      worldToClient(bandW, 0, tmpC);
      const bandPx = Math.max(16, Math.hypot(tmpC.x - o0x, tmpC.y - o0y));
      if (extras && state.ripple) {
        for (let k = 0; k < ripples.length; k++) {
          const rp = ripples[k];
          const age = tSec - rp.t;
          if (age < 0 || age > 1.2) continue;
          worldToClient(rp.x, rp.y, tmpC);
          const x = tmpC.x, y = tmpC.y;
          worldToClient(rp.x + age * speed, rp.y, tmpC);
          out.ripples.push({ x, y, age, r: Math.hypot(tmpC.x - x, tmpC.y - y), band: bandPx });
        }
      }
      if (extras && state.trail) {
        for (let k = 0; k < trail.length; k++) {
          const tr = trail[k];
          const age = tSec - tr.t;
          if (age < 0 || age > 0.75) continue;
          worldToClient(tr.x, tr.y, tmpC);
          out.trail.push({ x: tmpC.x, y: tmpC.y, age });
        }
      }
      return out;
    },
    celebrate() {
      if (!allowShatter || shPhase !== 'off') return false;
      shPhase = 'out'; shT = 0; shFrozen = false;
      return true;
    },
    qc(mode, o = {}) {
      shFrozen = false;
      tSec = 1.4; planeU.uTime.value = tSec;
      if (mode === 'idle') {
        pointerOn = false; ptrSmoothedOn = 0; shPhase = 'off'; shT = 0;
        ptrClientX = 0; ptrClientY = 0;
        lightTX = lightTY = lightX = lightY = 0;
        planeU.uLightX.value = 0; planeU.uLightY.value = 0;
        resetCubes();
      } else if (mode === 'pull') {
        pointerOn = true; ptrSmoothedOn = 1; shPhase = 'off';
        const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
        ptrClientX = (o.x != null ? o.x : 0.38) * w;
        ptrClientY = (o.y != null ? o.y : 0.42) * h;
        snapField(1, o.x != null ? o.x : 0.38, o.y != null ? o.y : 0.42);
      } else if (mode === 'ripple') {
        pointerOn = false; ptrSmoothedOn = 0; shPhase = 'off';
        state.ripple = true;
        const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
        const cx = (o.x != null ? o.x : 0.45) * w, cy = (o.y != null ? o.y : 0.48) * h;
        ptrClientX = cx; ptrClientY = cy;
        if (pointerToWorld(cx, cy)) {
          ripples.length = 0;
          ripples.push({ x: hit.x, y: hit.y, t: tSec - (o.age != null ? o.age : 0.28) });
        }
      } else if (mode === 'trail') {
        pointerOn = true; ptrSmoothedOn = 1; shPhase = 'off';
        state.trail = true;
        const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
        trail.length = 0;
        const pts = [];
        for (let k = 0; k < 8; k++) {
          const u = k / 7;
          const cx = (0.22 + u * 0.50) * w, cy = (0.32 + Math.sin(u * Math.PI) * 0.16) * h;
          if (pointerToWorld(cx, cy)) {
            trail.push({ x: hit.x, y: hit.y, t: tSec - (0.45 - u * 0.4), s: 8 });
            pts.push({ x: hit.x, y: hit.y, a: 0.55 + u * 0.3, rad: Math.min(cellW, cellH) * 3.2 });
          }
        }
        const last = trail[trail.length - 1];
        if (last) { ptrX = last.x; ptrY = last.y; }
        snapField(0.35, 0.72, 0.42, pts);
      } else if (mode === 'shatter') {
        pointerOn = false; ptrSmoothedOn = 0;
        shPhase = 'out'; shT = (o.p != null ? o.p : 0.5) * SHATTER_OUT; shFrozen = true;
      } else if (mode === 'tilt') {
        pointerOn = false; ptrSmoothedOn = 0; shPhase = 'off';
        state.tilt = true;
        lightTX = lightX = o.lx != null ? o.lx : 0.7;
        lightTY = lightY = o.ly != null ? o.ly : -0.45;
        planeU.uLightX.value = lightX; planeU.uLightY.value = lightY;
        resetCubes();
      }
      return { n, cols, rows, mode, p: shatterP() };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stop();
      window.removeEventListener('pointerdown', onPtrDown);
      window.removeEventListener('pointermove', onPtrMove);
      window.removeEventListener('pointerup', onPtrUp);
      window.removeEventListener('pointercancel', onPtrCancel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      if (orientHandler) window.removeEventListener('deviceorientation', orientHandler, true);
      clearShieldStyles();
      document.documentElement.classList.remove('bg-live', 'ui-play');
      if (mesh) { scene.remove(mesh); mesh.dispose(); }
      boxGeo.dispose(); planeMat.dispose(); cubeMat.dispose();
      if (goneTex) goneTex.dispose();
      renderer.dispose();
    },
  };
  return api;
}

function autoMount() {
  const el = document.getElementById('pageBgC');
  if (!el || el.hasAttribute('data-manual')) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try {
    const api = mountGreenBg(el, {
      extras: true, allowShatter: true, ripple: true, trail: true, tilt: true,
    });
    window.__bgQc = (mode, opts) => api.qc(mode, opts);
    window.__bgCelebrate = () => api.celebrate();
    window.__bgState = () => api.state();
    window.__uiPlayState = () => api.shields();
    window.__shieldState = () => api.shields();
  } catch (e) {
    document.documentElement.classList.remove('bg-live', 'ui-play');
    console.warn('page background unavailable', e);
  }
}

autoMount();
