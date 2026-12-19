// Fehlerdiagnose: Die Startseite muss bei kaputtem Backend den echten Grund anzeigen und /.netlify/functions/ als Ausweg nutzen.
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict'; import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, '../index.html'), 'utf8').replace(/<script src="[^"]*"><\/script>/g, '').replace(/<link [^>]*stylesheet[^>]*>/g, '');
const res = (status, body, ct) => ({ ok: status < 400, status, headers: { get: () => ct }, text: async () => body, json: async () => JSON.parse(body) });
async function status(route) {
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://example.netlify.app/', pretendToBeVisual: true, beforeParse(w) {
    w.confirm = () => true; w.matchMedia = () => ({ matches: false }); w.fetch = async (u, o) => route(String(u), o);
  } });
  const s = dom.window.document.getElementById('status'); const t0 = Date.now();
  while (Date.now() - t0 < 1500 && !/nicht|bereit/.test(s.textContent.replace('Verbinde', ''))) await new Promise(r => setTimeout(r, 30));
  const out = s.textContent; dom.window.close(); return out;
}
const HTML404 = '<html>Page not found</html>';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('✓ ' + m); };
let s = await status(() => res(404, HTML404, 'text/html'));
ok(/Functions nicht gefunden \(HTTP 404\)/.test(s), 'Beide Pfade 404 -> „Functions nicht gefunden“: ' + s.slice(0, 70));
let calls = []; s = await status(u => { calls.push(u); return u.startsWith('/api/') ? res(404, HTML404, 'text/html') : res(200, JSON.stringify({ ready: false, missing: ['SUPABASE_URL'] }), 'application/json'); });
ok(/SUPABASE_URL/.test(s) && calls.includes('/.netlify/functions/config'), '/api/ 404, aber /.netlify/functions/ geht -> Ausweichweg genutzt: ' + s.slice(0, 70));
s = await status(() => res(403, '<html>Login required</html>', 'text/html'));
ok(/blockiert/.test(s) && /neuen Tab/.test(s), '403/Login (privater Site-Schutz) -> verständliche Anleitung');
s = await status(() => res(200, '<html><body>Please log in with your password</body></html>', 'text/html'));
ok(/Functions nicht gefunden|blockiert/.test(s), 'HTML statt JSON -> Hinweis statt endlosem Laden');
s = await status(() => res(500, 'Internal Server Error', 'text/plain'));
ok(/Fehler in der Netlify Function \(HTTP 500\)/.test(s), '500 -> Hinweis auf Function-Logs');
s = await status(() => { throw new Error('offline'); });
ok(/Keine Verbindung/.test(s), 'Netzwerkfehler -> „Keine Verbindung“');
console.log(`\n${n} Diagnose-Tests bestanden`);
