// Oberflächen-Test: index.html läuft in jsdom und spricht mit der echten Edge-Function-Logik (In-Memory-Datenbank).
// Leaflet, Mapillary und Supabase-Realtime sind durch Attrappen ersetzt – echte Karten/Bilder prüft dieser Test NICHT.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
const here = path.dirname(fileURLToPath(import.meta.url)), rows = new Map(); let handler;
process.env.SUPABASE_URL = 'http://db.test'; process.env.SUPABASE_SERVICE_KEY = 'eyJtest';
const nodeFetch = globalThis.fetch;
const dbFetch = async (url, o = {}) => {
  const u = new URL(url), q = u.searchParams, m = o.method || 'GET', code = (q.get('code') || '').replace('eq.', ''), body = o.body ? JSON.parse(o.body) : null, R = (st, d) => new Response(d === undefined ? null : JSON.stringify(d), { status: st });
  if (m === 'GET') return R(200, code ? (rows.has(code) ? [structuredClone(rows.get(code))] : []) : [...rows.values()].slice(0, 1));
  if (m === 'POST') { if (rows.has(body.code)) return R(409, {}); rows.set(body.code, structuredClone(body)); return R(201); }
  if (m === 'PATCH') { const r = rows.get(code); if (!r || r.rev !== +q.get('rev').replace('eq.', '')) return R(200, []); Object.assign(r, structuredClone(body)); return R(200, [structuredClone(r)]); }
  if (m === 'DELETE') { if (code) rows.delete(code); return R(204); } return R(400, {});
};
globalThis.fetch = (url, o) => String(url).startsWith('http://db.test') ? dbFetch(url, o) : nodeFetch(url, o);
const tmp = path.join(os.tmpdir(), 'gb-fe-' + Date.now() + '.mjs'); fs.writeFileSync(tmp, fs.readFileSync(path.join(here, '../netlify/functions/game.js'), 'utf8')); { const { createRequire } = await import('node:module'); handler = createRequire(import.meta.url)(path.resolve(here, '../netlify/functions/game.js')).handler; }
const call = async (pid, b) => JSON.parse((await handler({ httpMethod: 'POST', body: JSON.stringify({ pid, ...b }) })).body);

let html = fs.readFileSync(path.join(here, '../index.html'), 'utf8').replace(/<script src="[^"]*"><\/script>/g, '').replace(/<link [^>]*stylesheet[^>]*>/g, '');
const errors = []; let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('✓ ' + m); };
const markers = []; let viewerMoves = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://example.github.io/geobingo/?room=', pretendToBeVisual: true, beforeParse(w) {
  w.confirm = () => true; w.matchMedia = w.matchMedia || (() => ({ matches: false }));
  w.fetch = async (url, o) => {
    if (String(url) === '/api/game') { const r = await handler({ httpMethod: 'POST', body: o.body }); return { ok: r.statusCode < 400, status: r.statusCode, headers: { get: () => 'application/json' }, text: async () => r.body, json: async () => JSON.parse(r.body) }; }
    if (String(url) === '/api/config') return { ok: true, status: 200, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ ready: true, missing: [], supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'anon', mapillaryToken: 'MLY|test' }) };
    if (String(url).includes('graph.mapillary.com')) { const u = new URL(url), [x1, y1] = u.searchParams.get('bbox').split(',').map(Number); return { ok: true, status: 200, json: async () => ({ data: [{ id: 'img1', is_pano: true, geometry: { coordinates: [x1 + .0006, y1 + .0006] } }] }) }; }
    throw new Error('unerwarteter Netzwerkaufruf ' + url);
  };
  const lm = { on(ev, f) { (this.h = this.h || {})[ev] = f; return this; }, setView() { return this; }, invalidateSize() {}, removeLayer() {}, addTo() { return this; } };
  w.L = { map: () => lm, tileLayer: () => lm, control: { layers: () => lm }, divIcon: o => o, marker: (ll) => { const m = { ll, setLatLng(x) { this.ll = x; }, addTo() { markers.push(this); return this; } }; return m; } };
  w.mapillary = { Viewer: class { constructor(o) { this.o = o; viewerMoves.push(o.imageId); } on(e, f) { this.f = f; } moveTo(id) { viewerMoves.push(id); return Promise.resolve(); } resize() {} remove() {} } };
  w.supabase = { createClient: () => ({ channel: () => { const c = { on() { return c; }, subscribe(f) { f('SUBSCRIBED'); return c; }, track() {}, send() {}, presenceState: () => ({}) }; return c; }, removeChannel() {} }) };
  w.addEventListener('error', e => errors.push(e.message));
} });
const w = dom.window, $ = id => w.document.getElementById(id), wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, t = 3000) => { const s = Date.now(); while (Date.now() - s < t) { if (f()) return true; await wait(30); } return false; };
const on = id => $(id).classList.contains('on');

ok(await until(() => $('status').textContent.includes('bereit')), 'Startseite: „Server bereit ✓“ (/api/config + Ping)');
$('name').value = 'Anna'; $('create').click();
ok(await until(() => on('lobby')), 'Raum erstellen -> Lobby');
const code = $('lcode').textContent; ok(/^[A-Z0-9]{4}$/.test(code), 'Raumcode angezeigt: ' + code);
ok($('hostctl').style.display === 'block' && w.document.querySelectorAll('input[name=cat]').length === 8, 'Spielleiter sieht Einstellungen mit 8 Kategorien');
ok(w.document.querySelectorAll('input[name=diff]').length === 4 && $('pool').options.length === 3, '4 Schwierigkeitsgrade und 3 Pool-Optionen');
const ben = 'B'.repeat(20); await call(ben, { action: 'join', code, name: 'Ben' });
// Einstellung über die Oberfläche ändern
$('mins').value = '5'; $('mins').dispatchEvent(new w.Event('change')); ok(await until(() => rows.get(code).state.minutes === 5), 'Spielzeit-Änderung kommt beim Server an');
const cb = [...w.document.querySelectorAll('input[name=cat]')].find(x => x.value === 'lustig'); cb.checked = false; cb.dispatchEvent(new w.Event('change', { bubbles: true }));
ok(await until(() => !rows.get(code).state.categories.includes('lustig')), 'Kategorie abwählen wird gespeichert');
// eigene Aufgabe über die Oberfläche
$('myTasks').click(); ok(on('taskBox'), 'Aufgaben-Dialog öffnet sich in der Lobby');
$('taskTitle').value = 'Storchennest auf dem Dach'; $('taskDiff').value = '3'; $('saveTask').click();
ok(await until(() => rows.get(code).state.tasks.some(t => t.title === 'Storchennest auf dem Dach' && t.shared)), 'Eigene Aufgabe wird gespeichert und im Raum freigegeben');
ok(JSON.parse(w.localStorage.getItem('gb_tasks')).length === 1, 'Aufgabe bleibt in der Browser-Bibliothek erhalten');
ok($('taskList').textContent.includes('Storchennest'), 'Aufgabe erscheint in der Liste');
$('closeTasks').click();
$('pool').value = 'mix'; $('pool').dispatchEvent(new w.Event('change')); await until(() => rows.get(code).state.pool === 'mix');
$('start').click(); ok(await until(() => on('game')), 'Spiel starten -> Spielansicht');
ok(w.document.querySelectorAll('#grid .cell').length === 25, '5×5-Bingo-Karte mit 25 Feldern');
ok(rows.get(code).state.cards[Object.keys(rows.get(code).state.cards)[0]].some(t => t.custom), 'Eigene Aufgabe ist in der gemischten Karte');
ok(await until(() => /\d:\d\d/.test($('tc').textContent)), 'Countdown läuft');
ok($('where').textContent.includes('Tippe'), 'Hinweis: Startpunkt auf der Karte wählen');
// Standort wählen -> Street View
await w.eval("pickLocation(48.1, 11.5)"); 
ok(viewerMoves.length === 1 && viewerMoves[0] === 'img1', 'Klick auf die Karte öffnet Street View am gewählten Ort');
ok(await until(() => Object.values(rows.get(code).state.players).length && rows.get(code).state.players.find(p => p.name === 'Anna').position?.imageId === 'img1'), 'Standort wird auf dem Server gespeichert');
ok(Math.abs(rows.get(code).state.players.find(p => p.name === 'Anna').position.lat - 48.1) < 1e-4, 'Gespeicherte Position = nächstgelegenes Street-View-Bild');
await w.eval("pickLocation(10, 10)"); ok(viewerMoves.length === 2, 'Standortwechsel jederzeit möglich');
// Aufgabe einreichen
$('grid').children[3].click(); ok($('detail').textContent.includes('Als gefunden einreichen'), 'Feld antippen zeigt Aufgabe + Einreichen-Button');
$('dosub').click(); ok(await until(() => rows.get(code).state.submissions.length === 1), 'Aufgabe einreichen');
ok($('grid').children[3].classList.contains('sub'), 'Eingereichtes Feld wird markiert (noch nicht „gewertet“)');
ok(!on('voteBox'), 'Während der Spielzeit kein Voting');
$('endEarly').click(); ok(await until(() => on('voteBox')), 'Spielleiter beendet vorzeitig -> Voting-Dialog erscheint');
ok($('vtask').textContent.length > 3 && $('vwho').textContent.includes('Du'), 'Voting zeigt die Aufgabe');
await call(ben, { action: 'vote', code, vote: 'yes' });
$('voteYes').click(); ok(await until(() => on('end')), 'Nach allen Stimmen: Endbildschirm');
ok($('wtxt').textContent.includes('Anna'), 'Gewinner: ' + $('wtxt').textContent);
ok($('eplayers').textContent.includes('Pkt') && $('esubs').textContent.includes('✔'), 'Rangliste und Aufgabenliste');
ok($('again').style.display !== 'none', 'Spielleiter sieht „Neue Runde“');
$('toLobby').click(); ok(await until(() => on('lobby')), 'Zurück zur Lobby');
$('leave1').click(); ok(on('home'), 'Raum verlassen -> Startseite');
ok(errors.length === 0, 'Keine JavaScript-Fehler im Browser-Kontext' + (errors.length ? ': ' + errors[0] : ''));
console.log(`\n${n} Oberflächen-Prüfungen bestanden`); process.exit(0);
