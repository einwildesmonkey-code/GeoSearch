// Lokaler Test der Spiellogik: die Edge Function läuft gegen eine In-Memory-Nachbildung von PostgREST.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict'; import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const rows = new Map(); let handler;
process.env.SUPABASE_URL = 'http://db.test'; process.env.SUPABASE_SERVICE_KEY = 'eyJtest';
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url); if (u.origin !== 'http://db.test') return realFetch(url, o);
  const q = u.searchParams, m = o.method || 'GET', code = (q.get('code') || '').replace('eq.', ''), body = o.body ? JSON.parse(o.body) : null;
  const R = (st, d) => new Response(d === undefined ? null : JSON.stringify(d), { status: st });
  if (m === 'GET') return R(200, code ? (rows.has(code) ? [structuredClone(rows.get(code))] : []) : [...rows.values()].slice(0, 1));
  if (m === 'POST') { if (rows.has(body.code)) return R(409, { code: '23505' }); rows.set(body.code, structuredClone(body)); return R(201); }
  if (m === 'PATCH') { const r = rows.get(code); if (!r || r.rev !== +q.get('rev').replace('eq.', '')) return R(200, []); Object.assign(r, structuredClone(body)); return R(200, [structuredClone(r)]); }
  if (m === 'DELETE') { if (code) rows.delete(code); return R(204); }
  return R(400, {});
};
const tmp = path.join(os.tmpdir(), 'gb-game-' + Date.now() + '.mjs');
fs.writeFileSync(tmp, fs.readFileSync(path.join(here, '../netlify/functions/game.js'), 'utf8'));
{ const { createRequire } = await import('node:module'); handler = createRequire(import.meta.url)(path.resolve(here, '../netlify/functions/game.js')).handler; }
let n = 0; const ok = (c, msg) => { assert.ok(c, msg); n++; console.log('✓ ' + msg); };
const call = async (pid, b) => JSON.parse((await handler({ httpMethod: 'POST', body: JSON.stringify({ pid, ...b }) })).body);
const pids = ['A'.repeat(20), 'B'.repeat(20), 'C'.repeat(20)];

let r = await call(pids[0], { action: 'ping' }); ok(r.ok, 'Ping erreicht die Datenbank');
r = await call(pids[0], { action: 'create', name: 'Anna' }); const code = r.state.code, A = r.me;
ok(/^[A-Z0-9]{4}$/.test(code) && r.state.host === A, 'Raum erstellen: 4-stelliger Code, Ersteller ist Spielleiter');
r = await call(pids[1], { action: 'join', code, name: 'Ben' }); const B = r.me;
r = await call(pids[2], { action: 'join', code, name: 'Cem' }); const C = r.me;
ok(r.state.players.length === 3, 'Freunde treten bei');
r = await call(pids[1], { action: 'config', code, cfg: { minutes: 5 } }); ok(/Spielleiter/.test(r.error), 'Nur der Spielleiter ändert Einstellungen');
r = await call(pids[0], { action: 'config', code, cfg: { minutes: 5, pool: 'mix', categories: ['natur', 'lustig'], difficulties: [1, 2, 3, 4] } });
ok(r.state.minutes === 5 && r.state.pool === 'mix' && r.state.categories.length === 2, 'Spielleiter stellt Zeit, Pool und Kategorien ein');

// eigene Aufgaben
r = await call(pids[1], { action: 'taskSave', code, title: 'Bens Aufgabe', description: 'Beschreibung', difficulty: 3, category: 'lustig', shared: true });
ok(r.state.tasks.some(t => t.title === 'Bens Aufgabe'), 'Eigene Aufgabe erstellen');
const tid = r.state.tasks.find(t => t.title === 'Bens Aufgabe').id;
r = await call(pids[2], { action: 'taskSave', code, id: tid, title: 'Hack', difficulty: 1 }); ok(r.error, 'Fremde Aufgaben können nicht bearbeitet werden');
r = await call(pids[1], { action: 'taskSave', code, id: tid, title: 'Bens Aufgabe v2', difficulty: 3, category: 'lustig', shared: true }); ok(r.state.tasks[0].title === 'Bens Aufgabe v2', 'Aufgabe bearbeiten');
r = await call(pids[2], { action: 'get', code }); ok(r.state.tasks.length === 1, 'Freigegebene Aufgabe ist für andere sichtbar');
r = await call(pids[1], { action: 'taskSave', code, title: 'Privat', difficulty: 1, shared: false });
r = await call(pids[2], { action: 'get', code }); ok(!r.state.tasks.some(t => t.title === 'Privat'), 'Private Aufgaben bleiben privat');
const pid2 = r.state.tasks.length; r = await call(pids[1], { action: 'get', code }); const priv = r.state.tasks.find(t => t.title === 'Privat');
r = await call(pids[1], { action: 'taskDelete', code, id: priv.id }); ok(!r.state.tasks.some(t => t.title === 'Privat'), 'Aufgabe löschen');

// Pool-Modi
for (const [pool, expect] of [['general', 0], ['mix', 1], ['own', 1]]) {
  await call(pids[0], { action: 'config', code, cfg: { pool } });
  r = await call(pids[0], { action: 'start', code });
  const cards = await Promise.all(pids.map(p => call(p, { action: 'get', code })));
  const c = cards[0].state.cards[A]; const hasCustom = c.some(t => t.custom);
  ok(c.length === 25 && new Set(c.map(t => t.title)).size === 25, `Pool „${pool}“: 25 verschiedene Aufgaben`);
  ok(pool === 'general' ? !hasCustom : cards[1].state.cards[B].some(t => t.custom), `Pool „${pool}“ enthält ${pool === 'general' ? 'keine' : 'die'} eigenen Aufgaben`);
  if (pool === 'general') ok(JSON.stringify(cards[0].state.cards[A].map(t => t.id)) !== JSON.stringify(cards[1].state.cards[B].map(t => t.id)), 'Karten sind individuell');
  await call(pids[0], { action: 'endEarly', code }); await call(pids[0], { action: 'endEarly', code });
  // leere Runde -> direkt beendet
  r = await call(pids[0], { action: 'get', code }); ok(r.state.state === 'ended', 'Runde ohne Einreichungen endet sauber');
}
await call(pids[0], { action: 'config', code, cfg: { pool: 'general', categories: ['natur'], difficulties: [4] } });
r = await call(pids[0], { action: 'start', code }); ok(r.state.cards[A].length === 25, 'Wenige Treffer: Karte wird trotzdem auf 25 aufgefüllt');
ok(/aufgefüllt/.test(r.state.poolNote), 'Hinweis bei aufgefüllter Karte');
r = await call(pids[1], { action: 'config', code, cfg: { minutes: 3 } }); ok(r.error, 'Während der Runde keine Einstellungsänderung');
r = await call(pids[0], { action: 'join', code, name: 'x' }); 
const late = await call('D'.repeat(20), { action: 'join', code, name: 'Dora' }); ok(late.error, 'Späterer Beitritt während der Runde wird abgelehnt');

// Standorte geheim
await call(pids[0], { action: 'position', code, lat: 52.5, lon: 13.4, imageId: 'abc123' });
await call(pids[1], { action: 'position', code, lat: 48.1, lon: 11.5 });
r = await call(pids[0], { action: 'get', code });
ok(r.state.players.find(p => p.id === A).position.lat === 52.5, 'Eigener Standort wird gespeichert und ausgeliefert (Reload-fest)');
ok(r.state.players.filter(p => p.id !== A).every(p => !p.position), 'Fremde Standorte werden nie ausgeliefert');
ok(!JSON.stringify(r).includes('48.1'), 'Fremde Koordinaten tauchen nirgends in der Antwort auf');
r = await call(pids[0], { action: 'position', code, lat: 999, lon: 0 }); ok(r.error, 'Ungültige Koordinaten werden abgelehnt');

// Einreichen
r = await call(pids[0], { action: 'get', code }); const cardA = r.state.cards[A], cardB = (await call(pids[1], { action: 'get', code })).state.cards[B];
await call(pids[0], { action: 'mark', code, i: 0, on: true }); await call(pids[0], { action: 'mark', code, i: 1, on: true });
r = await call(pids[0], { action: 'mark', code, i: 1, on: false }); ok(r.state.submissions.length === 1, 'Einreichung zurückziehen');
await call(pids[0], { action: 'mark', code, i: 0, on: true }); r = await call(pids[0], { action: 'get', code }); ok(r.state.submissions.length === 1, 'Doppeltes Einreichen wird ignoriert');
for (let i = 0; i < 5; i++) await call(pids[1], { action: 'mark', code, i, on: true });
r = await call(pids[2], { action: 'get', code });
ok(r.state.submissions.length === 0 && r.state.players.find(p => p.id === A).submitted === 1 && r.state.players.find(p => p.id === B).submitted === 5, 'Fortschritt der anderen sichtbar (Anzahl), Details privat');
ok(r.state.players.every(p => p.points === 0), 'Vor dem Voting keine Punkte');
r = await call(pids[0], { action: 'vote', code, vote: 'yes' }); ok(/Voting/.test(r.error), 'Während der Spielzeit kein Voting');

// Voting
r = await call(pids[1], { action: 'endEarly', code }); ok(r.error, 'Nur der Spielleiter beendet vorzeitig');
r = await call(pids[0], { action: 'endEarly', code }); ok(r.state.state === 'voting' && r.state.poll, 'Spielleiter beendet vorzeitig -> Voting startet');
const seen = []; let guard = 0;
while (guard++ < 40) {
  r = await call(pids[0], { action: 'get', code }); const st = r.state; if (st.state !== 'voting') break;
  const p = st.poll; ok(!('votes' in p), 'Einzelstimmen sind nicht sichtbar'); 
  const rb = await call(pids[1], { action: 'get', code }); ok(rb.state.poll.id === p.id, 'Alle sehen dieselbe Aufgabe');
  // Anna: ja, Ben: ja, Cem: nein (außer bei Bens Aufgabe -> Gleichstand-Test)
  const votes = p.player === A && p.index === 0 ? ['yes', 'no', 'no'] : ['yes', 'yes', 'no'];
  const first = await call(pids[0], { action: 'vote', code, vote: votes[0], pollId: p.id });
  const again = await call(pids[0], { action: 'vote', code, vote: 'no', pollId: p.id }); if (guard === 1) ok(again.error, 'Nur eine Stimme pro Aufgabe und Person');
  ok(first.state.state === 'voting' && !first.state.lastResult || first.state.lastResult?.task !== p.task.title, 'Ergebnis bleibt bis zur letzten Stimme geheim');
  await call(pids[1], { action: 'vote', code, vote: votes[1], pollId: p.id }); await call(pids[2], { action: 'vote', code, vote: votes[2], pollId: p.id });
  seen.push(p.task.title);
}
r = await call(pids[0], { action: 'get', code }); const fin = r.state;
ok(fin.state === 'ended', 'Nach der letzten Aufgabe endet die Runde automatisch');
const pa = fin.players.find(p => p.id === A), pb = fin.players.find(p => p.id === B);
ok(pa.points === 0 && pa.marks.length === 0, 'Mehrheit NEIN (1:2) -> Aufgabe zählt nicht, keine Punkte');
ok(pb.marks.length === 5 && pb.points === pb.marks.reduce((s, i) => s + { 1: 1, 2: 3, 3: 5, 4: 10 }[cardB[i].difficulty], 0), 'Mehrheit JA (2:1) -> Punkte nach Schwierigkeit (1/3/5/10), Summe stimmt');
ok(fin.submissions.every(x => x.approved !== null), 'Abgestimmte Aufgaben haben ein Ergebnis');
ok(fin.players.every(p => p.id === A ? true : !p.position), 'Standorte bleiben nach Rundenende geheim');
ok(fin.winners.length === 1 && fin.winner === B, 'Gewinner = meiste Punkte');
r = await call(pids[1], { action: 'start', code }); ok(r.error, 'Nur der Spielleiter startet eine neue Runde');
r = await call(pids[0], { action: 'toLobby', code }); ok(r.state.state === 'lobby', 'Zurück zur Lobby');

// Gleichstand + Kick + Zeitablauf
await call(pids[0], { action: 'config', code, cfg: { minutes: 3, categories: ['natur', 'verkehr'] } });
r = await call(pids[0], { action: 'kick', code, target: C }); ok(r.state.players.length === 2, 'Spielleiter entfernt Spieler');
r = await call(pids[0], { action: 'start', code }); await call(pids[0], { action: 'mark', code, i: 3, on: true });
const row = rows.get(code); row.state.endsAt = Date.now() - 5000;
r = await call(pids[1], { action: 'tick', code }); ok(r.state.state === 'voting', 'Zeitablauf startet automatisch das Voting');
r = await call(pids[0], { action: 'vote', code, vote: 'yes' }); r = await call(pids[1], { action: 'vote', code, vote: 'no' });
const fin2 = r.state; ok(fin2.state === 'ended' && fin2.players.every(p => p.points === 0), 'Gleichstand (1:1) zählt nicht – keine Punkte');
r = await call(pids[2], { action: 'get', code }); ok(r.error, 'Entfernter Spieler hat keinen Zugriff mehr');
r = await call(pids[1], { action: 'leave', code }); r = await call(pids[0], { action: 'get', code }); ok(r.state.host === A && r.state.players.length === 1, 'Verlassen funktioniert');
await call(pids[0], { action: 'leave', code }); ok(!rows.has(code), 'Leerer Raum wird gelöscht');
r = await call(pids[0], { action: 'get', code: 'ZZZZ' }); ok(r.error, 'Unbekannter Raum -> Fehlermeldung');
console.log(`\n${n} Prüfungen bestanden`);
