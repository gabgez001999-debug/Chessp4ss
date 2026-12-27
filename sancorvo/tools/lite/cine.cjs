// node tools/lite/cine.cjs <outDir> <query> [out.json name] : a film scene as pictures plus the list of cuts, lines and sounds
const S = require('../dev/shot.cjs'), fs = require('fs'), path = require('path'); const { chromium } = require('playwright');
(async () => {
  const [, , out, query, name] = process.argv, t0 = Date.now(), s = await S.serve(); fs.mkdirSync(out, { recursive: true }); const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] }), p = await b.newPage({ viewport: { width: 200, height: 200 } }), log = []; let n = 0, bad = 0;
  p.on('console', m => { const t = m.text(); if (!/GPU stall|swiftshader|GL Driver Message/i.test(t)) log.push(m.type() + ': ' + t.slice(0, 400)); }); p.on('pageerror', e => { bad = 1; log.push('PAGEERROR ' + e.message + '\n' + (e.stack || '').slice(0, 700)); });
  await p.exposeFunction('save', (nm, b64) => { fs.writeFileSync(path.join(out, nm), Buffer.from(b64, 'base64')); n++; }); await p.goto(`http://127.0.0.1:${s.address().port}/tools/lite/cine.html?${query}`);
  try { await p.waitForFunction('window.READY', null, { timeout: +process.env.WAIT || 580000 }); const o = await p.evaluate('window.OUT'); fs.writeFileSync(path.join(out, (name || 'list') + '.json'), JSON.stringify(o)); console.log(query, 'end', o.end, 'cuts', o.cuts.length, 'lines', o.lines.length, 'sounds', o.snd.length, 'pics', n, 'ms', Date.now() - t0); } catch (e) { bad = 1; console.log('ERR', e.message.slice(0, 500)); }
  if (log.length) console.log(log.slice(0, 8).join('\n')); await Promise.race([b.close(), new Promise(f => setTimeout(f, 1500))]); process.exit(bad);
})();
