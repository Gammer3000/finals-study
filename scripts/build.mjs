// Build: bundle TS/TSX with esbuild, emit hashed assets, index.html, manifest and a versioned service worker.
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

const out = process.env.OUT || 'docs';
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'assets'), { recursive: true });

const result = await esbuild.build({
  entryPoints: ['src/main.tsx'], bundle: true, splitting: true, format: 'esm', minify: true, sourcemap: false,
  target: ['safari15', 'chrome100', 'firefox100'], outdir: join(out, 'assets'), entryNames: '[name]-[hash]', chunkNames: 'chunk-[hash]', assetNames: '[name]-[hash]',
  loader: { '.woff2': 'file' }, jsx: 'automatic', jsxImportSource: 'preact', metafile: true, logLevel: 'warning', legalComments: 'none',
});
const outputs = Object.keys(result.metafile.outputs);
const js = outputs.find((f) => /main-.*\.js$/.test(f));
const css = outputs.find((f) => /main-.*\.css$/.test(f));

cpSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', join(out, 'pdf.worker.min.mjs'));
cpSync('public', out, { recursive: true });

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const rel = (f) => './' + relative(out, f).replace(/\\/g, '/');
const html = readFileSync('src/index.html', 'utf8').replace('%CSS%', rel(css)).replace('%JS%', rel(js)).replace(/%VERSION%/g, version);
writeFileSync(join(out, 'index.html'), html);
writeFileSync(join(out, '404.html'), html);

// precache list
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
walk(out);
const list = files.filter((f) => !/sw\.js$|404\.html$|\.map$|\.nojekyll$/.test(f)).map((f) => './' + relative(out, f).replace(/\\/g, '/'));
const hash = createHash('sha256'); for (const f of files.sort()) hash.update(f).update(readFileSync(f));
const cacheId = `fs-${version}-${hash.digest('hex').slice(0, 10)}`;
const sw = readFileSync('src/sw.js', 'utf8').replace('%CACHE%', cacheId).replace('%FILES%', JSON.stringify(['./', ...list.filter((x) => x !== './index.html'), './index.html']));
writeFileSync(join(out, 'sw.js'), sw);
writeFileSync(join(out, '.nojekyll'), '');
const size = files.reduce((n, f) => n + statSync(f).size, 0);
console.log(`Built ${cacheId}: ${files.length} files, ${(size / 1024).toFixed(0)} KB`);
