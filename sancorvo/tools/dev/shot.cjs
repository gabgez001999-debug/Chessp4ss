// node shot.cjs out.png "path?query" [w] [h] [js to run before the shot]
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', mp3: 'audio/mpeg' };
exports.serve = () => new Promise(r => { const s = http.createServer((q, a) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { a.writeHead(404); a.end(); } else { a.writeHead(200, { 'content-type': T[f.split('.').pop()] || 'application/octet-stream', 'cache-control': 'no-store' }); a.end(d); } }); }).listen(0, () => r(s)); });
exports.open = async (url, w = 1000, h = 1000, o = {}) => {
  const s = await exports.serve(); const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: o.dpr || 1, hasTouch: !!o.touch, isMobile: !!o.touch }); const p = await c.newPage();
  const log = []; p.on('console', m => { const t = m.text(); if (!/GPU stall|swiftshader|GL Driver Message/i.test(t)) log.push(m.type() + ': ' + t.slice(0, 1800)); }); p.on('pageerror', e => log.push('PAGEERROR ' + e.message + '\n' + (e.stack || '').slice(0, 900)));
  await p.goto(`http://127.0.0.1:${s.address().port}/${url}`); return { p, b, s, log, close: async () => { await b.close(); s.close(); } };
};
if (require.main === module) (async () => {
  const [, , out, url, w, h, js] = process.argv; const t0 = Date.now(); const x = await exports.open(url, +w || 1000, +h || 1000);
  try { await Promise.race([x.p.waitForFunction('window.READY', null, { timeout: +process.env.WAIT || 35000 }), (async () => { while (!x.log.some(l => l.startsWith('PAGEERROR'))) await new Promise(f => setTimeout(f, 200)); throw new Error('page error'); })()]); if (js) console.log(await x.p.evaluate(js)); await x.p.screenshot({ path: out }); } catch (e) { console.log('ERR', e.message.slice(0, 400)); }
  console.log(x.log.slice(0, +process.env.LOGS || 14).join('\n')); console.log('ms', Date.now() - t0); await Promise.race([x.close(), new Promise(f => setTimeout(f, 1500))]); process.exit(0);
})();
