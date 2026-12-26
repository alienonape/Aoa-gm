// AoA Instant Render secure build (2026-11-22): bundles + minifies + obfuscates all app JS into hashed files under
// dist/x/, copies only runtime assets. No source maps, no js/ or layouts/ sources, no notes/scripts/package files.
// Deploy ONLY the built output: `vercel build` then `vercel deploy --prebuilt` (see GM_TOOL_NOTES.md).
import * as esbuild from 'esbuild';
import JavaScriptObfuscator from 'javascript-obfuscator';
import { promises as fs } from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { PRODUCT } from '../js/gm_product.js';
const stamp = (s) => s.replaceAll('{{PRODUCT}}', PRODUCT);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const X = path.join(DIST, 'x');
const hash = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
async function walk(dir) { const out = []; for (const e of await fs.readdir(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) out.push(...await walk(p)); else out.push(p); } return out; }
async function copy(srcRel, filter = () => true) {
  const src = path.join(ROOT, srcRel);
  for (const f of await walk(src)) { const rel = path.relative(ROOT, f); if (!filter(rel)) continue; const d = path.join(DIST, rel); await fs.mkdir(path.dirname(d), { recursive: true }); await fs.copyFile(f, d); }
}
const minCss = async (code) => (await esbuild.transform(code, { loader: 'css', minify: true, legalComments: 'none' })).code;
const minJs = async (code, target = 'es2020') => (await esbuild.transform(code, { loader: 'js', minify: true, legalComments: 'none', target })).code;
async function hashed(name, ext, content) { const f = `${name}-${hash(content)}.${ext}`; await fs.writeFile(path.join(X, f), content); return `./x/${f}`; }

// moderate obfuscation: renames + string array, no control-flow flattening / dead code (keeps phones fast)
const OBF = {
  compact: true, target: 'browser', sourceMap: false, ignoreImports: true,
  identifierNamesGenerator: 'mangled', renameGlobals: false, renameProperties: false,
  stringArray: true, stringArrayThreshold: 0.6, stringArrayRotate: true, stringArrayShuffle: true,
  stringArrayEncoding: [], stringArrayWrappersCount: 1, stringArrayIndexShift: true, stringArrayCallsTransform: false,
  splitStrings: false, controlFlowFlattening: false, deadCodeInjection: false, selfDefending: false,
  debugProtection: false, disableConsoleOutput: false, transformObjectKeys: false, numbersToExpressions: false, simplify: true,
  unicodeEscapeSequence: false,
};

const resolveFix = {
  name: 'aoa-resolve',
  setup(b) {
    b.onResolve({ filter: /\?/ }, async (a) => { const r = await b.resolve(a.path.split('?')[0], { kind: a.kind, resolveDir: a.resolveDir, importer: a.importer }); return r.errors.length ? undefined : { path: r.path }; });
    // template-literal dynamic imports (cache-busting ?v=${BUILD}) -> static, so they get bundled
    b.onLoad({ filter: /[\\/]js[\\/](main|armory)\.js$/ }, async (a) => {
      let s = await fs.readFile(a.path, 'utf8');
      s = s.replace("import(`../layouts/a.js?v=${BUILD}${i ? `&retry=${i}` : ''}`)", "import('../layouts/a.js')");
      s = s.replace('import(`./wheel.js?v=${BUILD}`)', "import('./wheel.js')");
      if (/import\(`/.test(s)) throw new Error('unhandled template import in ' + a.path);
      return { contents: s, loader: 'js' };
    });
  },
};

async function main() {
  await fs.rm(DIST, { recursive: true, force: true });
  await fs.mkdir(X, { recursive: true });

  // runtime assets + third-party vendor files loaded by URL (no app source)
  await copy('assets', (rel) => !/og_smart_render/i.test(rel));
  await fs.access(path.join(DIST, 'assets/site/og_instant_render.jpg'));
  await copy('vendor', (rel) => {
    if (rel.endsWith('.md') || rel.endsWith('entry.src.js') || rel.endsWith('_README.md')) return false;
    // three.js addons (MIT) stay separate + unobfuscated: DRACO/KTX2 build their workers from Function.toString()
    if (rel.startsWith('vendor/three/')) return rel.startsWith('vendor/three/examples/jsm/') || rel === 'vendor/three/LICENSE';
    if (rel.startsWith('vendor/gochain/')) return false;   // bundled (qrcode esm)
    return true;
  });
  for (const f of await walk(path.join(DIST, 'vendor'))) {   // minify the few unminified vendor libs, strip map refs
    if (!/\.(m?js)$/.test(f)) continue;
    if (/8thwall|\.min\.|\.bundle\.|draco|basis/.test(f)) { const t = await fs.readFile(f, 'utf8'); const u = t.replace(/\/\/[#@]\s*sourceMappingURL=\S*/g, '').replace(/\/\*#\s*sourceMappingURL=[^*]*\*\//g, ''); if (u !== t) await fs.writeFile(f, u); continue; }
    await fs.writeFile(f, await minJs(await fs.readFile(f, 'utf8')));
  }
  // CSS loaded by path at runtime (minified only)
  for (const rel of ['layouts/a.css', 'layouts/gochain.css', 'css/armory.css', 'css/wheel.css']) {
    const d = path.join(DIST, rel); await fs.mkdir(path.dirname(d), { recursive: true });
    await fs.writeFile(d, await minCss(await fs.readFile(path.join(ROOT, rel), 'utf8')));
  }

  // three.js (MIT, already minified) as its own hashed file, mapped by the scene's importmap
  const threeSrc = await fs.readFile(path.join(ROOT, 'vendor/three/build/three.module.min.js'), 'utf8');
  const threeUrl = await hashed('three', 'js', threeSrc.replace(/\/\/# sourceMappingURL=.*$/gm, ''));

  // app bundles
  const r = await esbuild.build({
    entryPoints: {
      scene: path.join(ROOT, 'js/main.js'),
      app: path.join(ROOT, 'js/gm_tool.js'),
      bg: path.join(ROOT, 'js/gm_bg.js'),
      ideas: path.join(ROOT, 'js/gm_bg_ideas.js'),
    },
    bundle: true, splitting: true, format: 'esm', minify: true, sourcemap: false, legalComments: 'none', target: 'es2022',
    outdir: X, entryNames: '[name]-[hash]', chunkNames: 'c-[hash]', external: ['three', 'three/addons/*'], plugins: [resolveFix], metafile: true,
    logLevel: 'warning', logOverride: { 'unsupported-dynamic-import': 'silent' },
  });
  const entry = {};
  for (const [out, m] of Object.entries(r.metafile.outputs)) {
    if (m.entryPoint?.endsWith('js/main.js')) entry.scene = out;
    if (m.entryPoint?.endsWith('js/gm_tool.js')) entry.app = out;
    if (m.entryPoint?.endsWith('js/gm_bg.js')) entry.bg = out;
    if (m.entryPoint?.endsWith('js/gm_bg_ideas.js')) entry.ideas = out;
  }
  if (!entry.bg || !entry.ideas) throw new Error('missing bg/ideas entries');
  let t0 = Date.now();
  for (const f of await walk(X)) {
    if (!f.endsWith('.js') || path.basename(f).startsWith('three-') || process.env.NO_OBF) continue;
    const code = await fs.readFile(f, 'utf8');
    const o = JavaScriptObfuscator.obfuscate(code, OBF).getObfuscatedCode();
    await fs.writeFile(f, o);
    console.log(`obf ${path.basename(f)} ${code.length} -> ${o.length}`);
  }
  console.log('obfuscation', (Date.now() - t0) / 1000, 's');
  const rel = (p) => './x/' + path.basename(p);

  // pages
  const appCss = await hashed('app', 'css', await minCss(await fs.readFile(path.join(ROOT, 'css/gm_tool.css'), 'utf8')));
  const stCss = await hashed('style', 'css', await minCss(await fs.readFile(path.join(ROOT, 'style.css'), 'utf8')));
  let idx = await fs.readFile(path.join(ROOT, 'index.html'), 'utf8');
  idx = idx.replace(/\.\/css\/gm_tool\.css\?v=[\w]+/, appCss)
    .replace(/\.\/js\/gm_tool\.js\?v=[\w]+/, rel(entry.app))
    .replace(/\.\/js\/gm_bg\.js\?v=[\w]+/, rel(entry.bg))
    .replace(/<script type="importmap">[\s\S]*?<\/script>/, `<script type="importmap">{"imports":{"three":"${threeUrl}"}}<\/script>`);
  let sc = await fs.readFile(path.join(ROOT, 'scene.html'), 'utf8');
  sc = sc.replace(/<script type="importmap">[\s\S]*?<\/script>/, `<script type="importmap">{"imports":{"three":"${threeUrl}","three/addons/":"./vendor/three/examples/jsm/"}}</script>`)
    .replace(/<link rel="modulepreload" href="\.\/(js|layouts|vendor)\/[^"]*"\/>\n?/g, '')
    .replace(/\.\/style\.css\?v=\w+/, stCss)
    .replace(/<script type="module" src="\.\/js\/main\.js\?v=\w+"><\/script>/, `<link rel="modulepreload" href="${threeUrl}"/><script type="module" src="${rel(entry.scene)}"></script>`);
  for (const [name, html] of [['index.html', idx], ['scene.html', sc]]) {
    let out = html.replace(/<!--[\s\S]*?-->/g, '');
    const parts = []; let last = 0;
    for (const m of out.matchAll(/<(script|style)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi)) {
      parts.push(out.slice(last, m.index)); last = m.index + m[0].length;
      const [all, tag, attrs = '', body] = m;
      if (!body.trim() || /\bsrc=|importmap/.test(attrs)) { parts.push(all); continue; }
      parts.push(tag === 'style' ? `<style${attrs}>${(await minCss(body)).trim()}</style>` : `<script${attrs}>${(await minJs(body, 'es2018')).trim()}</script>`);
    }
    parts.push(out.slice(last));
    const stamped = stamp(parts.join(''));
    if (stamped.includes('{{PRODUCT}}')) throw new Error('unstamped {{PRODUCT}} in ' + name);
    await fs.writeFile(path.join(DIST, name), stamped);
  }

  // noindex ideas mockup at /mockup-bg/ (same preview / share link as the product page)
  let mock = await fs.readFile(path.join(ROOT, 'mockup-bg/index.html'), 'utf8');
  mock = mock
    .replace(/<script type="importmap">[\s\S]*?<\/script>/, `<script type="importmap">{"imports":{"three":"${threeUrl.startsWith('.') ? threeUrl.slice(1) : threeUrl}"}}<\/script>`)
    .replace(/\/js\/gm_bg_ideas\.js\?v=[\w]+/, (rel(entry.ideas).startsWith('./') ? rel(entry.ideas).slice(1) : rel(entry.ideas)));
  if (mock.includes('/js/gm_bg') || mock.includes('vendor/three/build')) throw new Error('unstamped mockup-bg paths');
  mock = mock.replace(/<!--[\s\S]*?-->/g, '');
  {
    const parts = []; let last = 0;
    for (const m of mock.matchAll(/<(script|style)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi)) {
      parts.push(mock.slice(last, m.index)); last = m.index + m[0].length;
      const [all, tag, attrs = '', body] = m;
      if (!body.trim() || /\bsrc=|importmap/.test(attrs)) { parts.push(all); continue; }
      parts.push(tag === 'style' ? `<style${attrs}>${(await minCss(body)).trim()}</style>` : `<script${attrs}>${(await minJs(body, 'es2018')).trim()}</script>`);
    }
    parts.push(mock.slice(last));
    await fs.mkdir(path.join(DIST, 'mockup-bg'), { recursive: true });
    await fs.writeFile(path.join(DIST, 'mockup-bg/index.html'), parts.join(''));
  }

  // terms + third-party licenses (the open-source notices their licenses require)
  await fs.writeFile(path.join(DIST, 'terms.html'), stamp((await fs.readFile(path.join(ROOT, 'terms.html'), 'utf8')).replace(/<style>([\s\S]*?)<\/style>/, (m, c) => m)));
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const rd = (p) => fs.readFile(path.join(ROOT, p), 'utf8');
  const qrHead = (await rd('vendor/qrcode/qrcode.js')).split('\n').slice(0, 14).join('\n');
  const LIC = [
    ['three.js (MIT)', await rd('vendor/three/LICENSE')],
    ['mp4-muxer (MIT)', await rd('vendor/mp4-muxer/LICENSE')],
    ['QR Code Generator for JavaScript / qrcode-generator (MIT)', qrHead + '\n\n' + (await rd('vendor/gochain/qrcode_VENDOR.txt'))],
    ['Draco 3D decoder (Apache-2.0)', 'Copyright Google LLC. Licensed under the Apache License, Version 2.0: https://www.apache.org/licenses/LICENSE-2.0'],
    ['Basis Universal transcoder (Apache-2.0)', 'Copyright Binomial LLC. Licensed under the Apache License, Version 2.0: https://www.apache.org/licenses/LICENSE-2.0'],
    ['meshoptimizer decoder (MIT)', 'Copyright (c) 2016-2024 Arseny Kapoulkine. MIT License.'],
    ['Reown AppKit / WalletConnect bundle: bundled notices', await rd('vendor/walletconnect/walletconnect.bundle.js.LEGAL.txt')],
    ['Glyph SDK bundle: bundled notices', await rd('vendor/glyph/glyph.bundle.js.LEGAL.txt')],
    ['8th Wall XR Extras (MIT)', await rd('vendor/8thwall/xrextras/LICENSE')],
    ['Archivo Black font (SIL Open Font License 1.1)', await rd('third_party_licenses/OFL-ArchivoBlack.txt')],
    ['Space Grotesk font (SIL Open Font License 1.1)', await rd('third_party_licenses/OFL-SpaceGrotesk.txt')],
    ['8th Wall XR Engine', 'Used under the Niantic Spatial XR Engine License Agreement: /vendor/8thwall/xr/LICENSE'],
  ];
  await fs.writeFile(path.join(DIST, 'licenses.html'), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="robots" content="noindex, nofollow"/><meta name="viewport" content="width=device-width, initial-scale=1"/><title>Open-source licenses · ${PRODUCT}</title><style>body{margin:0;background:#05090c;color:#dfeceb;font:14px/1.5 system-ui,sans-serif;padding:24px 16px}main{max-width:760px;margin:0 auto}a{color:#38f2e4}h2{font-size:15px;margin:22px 0 6px}pre{white-space:pre-wrap;word-break:break-word;background:#0b1316;border:1px solid #17302f;border-radius:10px;padding:10px;font-size:12px;color:#a9bebc}</style></head><body><main><h1>Open-source licenses</h1><p>${PRODUCT} is proprietary software of AoA Studio / Alien on Ape (see <a href="/terms">Terms</a>). It includes the following third-party components, used under their licenses:</p>${LIC.map(([n, t]) => `<h2>${esc(n)}</h2><pre>${esc(t.trim())}</pre>`).join('')}<p><a href="/">Back to ${PRODUCT}</a></p></main></body></html>`);

  // guards: nothing that is source / notes / maps may ship
  const all = (await walk(DIST)).map((f) => path.relative(DIST, f));
  const bad = all.filter((f) => /\.map$|^js\/|^layouts\/.*\.js$|^scripts\/|\.md$|^package|node_modules|backups|GM_TOOL|share_link|\.env/.test(f));
  if (bad.length) throw new Error('forbidden files in dist:\n' + bad.join('\n'));
  for (const f of all) if (/\.(js|css|html)$/.test(f) && (await fs.readFile(path.join(DIST, f), 'utf8')).includes('sourceMappingURL')) throw new Error('sourceMappingURL in ' + f);
  for (const f of all) if (/\.(js|html)$/.test(f) && (await fs.readFile(path.join(DIST, f), 'utf8')).includes('editor.alienonape')) throw new Error('editor link in ' + f);
  // product rename: no leftover "Smart Render" (or old OG filename) may ship
  for (const f of all) {
    const low = f.toLowerCase();
    if (low.includes('smart_render') || low.includes('smart-render')) throw new Error('old product name in dist path: ' + f);
    if (/\.(js|css|html|json|svg|txt|md)$/.test(f)) {
      const body = await fs.readFile(path.join(DIST, f), 'utf8');
      if (/smart\s*render/i.test(body) || /og_smart_render/.test(body)) throw new Error('Smart Render leftover in ' + f);
    }
  }
  if (!PRODUCT || PRODUCT === 'Smart Render') throw new Error('PRODUCT constant missing or stale');
  console.log('entries', entry, 'three', threeUrl, 'files', all.length);
}
main().catch((e) => { console.error(e); process.exit(1); });
