// Writes a list of all modules with a fingerprint of their content into index.html, so that a reload never mixes old and new files:
//   node tools/stamp.mjs          before every commit that touches src/, vendor/, css/ or lite/
//   node tools/stamp.mjs check    says whether the list is up to date
import fs from 'fs'; import path from 'path'; import { createHash } from 'crypto'; import { fileURLToPath } from 'url';
const R = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), I = path.join(R, 'index.html'), fp = f => createHash('sha1').update(fs.readFileSync(path.join(R, f))).digest('hex').slice(0, 8);
const all = d => fs.readdirSync(path.join(R, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? all(d + '/' + e.name) : /\.js$/.test(e.name) ? [d + '/' + e.name] : []);
// only what the start really needs is fetched ahead, in one go instead of link by link
const need = new Set(), walk = f => { if (need.has(f)) return; need.add(f); for (const m of fs.readFileSync(path.join(R, f), 'utf8').matchAll(/^(?:import|export)\s[^;'"]*?from\s*['"](\.[^'"]+)['"]|^import\s*['"](\.[^'"]+)['"]/gm)) walk(path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1] || m[2]))); }; walk('src/main.js');
const L = [...all('src'), ...all('vendor')].sort(), v = Object.fromEntries(L.map(f => [f, `${f}?v=${fp(f)}`]));
const map = `<script type="importmap">${JSON.stringify({ imports: Object.fromEntries(L.map(f => ['./' + f, './' + v[f]])) })}</script>`, pre = [...need].filter(f => f !== 'src/main.js').map(f => `<link rel="modulepreload" href="${v[f]}">`).join('');
const old = fs.readFileSync(I, 'utf8'); let s = old.replace(/<!--stamp-->[\s\S]*?<!--\/stamp-->/, `<!--stamp-->\n${map}\n${pre}\n<!--/stamp-->`).replace(/src="src\/main\.js[^"]*"/, `src="${v['src/main.js']}"`).replace(/href="(css\/[\w-]+\.css)[^"]*"/g, (_, f) => `href="${f}?v=${fp(f)}"`);
if (!s.includes('<!--stamp-->')) throw new Error('index.html has no <!--stamp--><!--/stamp-->'); if (process.argv[2] === 'check') { if (s !== old) { console.log('index.html ist nicht gestempelt: node tools/stamp.mjs'); process.exit(1); } } else if (s !== old) { fs.writeFileSync(I, s); console.log(`gestempelt: ${L.length} Module, ${need.size} beim Start`); }

// the light version: every script, and one fingerprint for each folder of pictures and sounds
const J = path.join(R, 'lite/index.html'), files = d => fs.readdirSync(path.join(R, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(d + '/' + e.name) : [d + '/' + e.name]).sort(), sum = d => { const h = createHash('sha1'); for (const f of files(d)) h.update(f).update(fs.readFileSync(path.join(R, f))); return h.digest('hex').slice(0, 8); };
const ver = { data: fp('lite/data.json'), mask: fp('lite/mask.bin'), adpcm: fp('lite/adpcm.js') }; for (const d of ['img', 'map', 'wall', 'film', 'snd']) ver[d] = sum('lite/' + d);
const was = fs.readFileSync(J, 'utf8'); let l = was.replace(/ver: \{[^}]*\}/, `ver: {/*stamp*/${Object.entries(ver).map(([k, v]) => ` ${k}: '${v}'`).join(',')} }`).replace(/src="([\w-]+\.js)[^"]*"/g, (_, f) => `src="${f}?v=${fp('lite/' + f)}"`).replace(/href="(\.\.\/css\/[\w-]+\.css|[\w-]+\.css)[^"]*"/g, (_, f) => `href="${f}?v=${fp(path.posix.join('lite', f))}"`);
if (process.argv[2] === 'check') { if (l !== was) { console.log('lite/index.html ist nicht gestempelt: node tools/stamp.mjs'); process.exit(1); } } else if (l !== was) { fs.writeFileSync(J, l); console.log('gestempelt: leichte Fassung'); }
