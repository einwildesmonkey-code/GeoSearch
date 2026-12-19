// GeoBingo – Spielserver als Netlify Function. Zustand: Supabase-Tabelle "rooms" (Zugriff nur mit dem geheimen Service-Key).
// Der Browser bekommt den Zustand NUR gefiltert (forPlayer): keine fremden Standorte, keine Einzelstimmen.
const norm = u => (u || '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '').replace(/\/+$/, '');
const U = norm(process.env.SUPABASE_URL);
const K = (process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const HD = { apikey: K, 'Content-Type': 'application/json', ...(K.startsWith('eyJ') ? { Authorization: 'Bearer ' + K } : {}) };
const fail = m => { throw new Error(m); };

async function db(path, o = {}) {
  const r = await fetch(U + '/rest/v1/' + path, { ...o, headers: { ...HD, ...(o.headers || {}) } });
  const t = await r.text();
  if (!r.ok) { const e = new Error('db'); e.status = r.status; e.detail = t; throw e; }
  return t ? JSON.parse(t) : null;
}

// ---------- Aufgabenpool: 8 Kategorien × 26 Aufgaben, je Schwierigkeit 1–4 ----------
const RAW = {
  sehenswuerdigkeiten: {
    1: ['Ein Denkmal', 'Ein Brunnen', 'Eine Kirche', 'Ein Museum', 'Ein Aussichtspunkt', 'Ein Marktplatz', 'Eine Statue', 'Ein Stadttor'],
    2: ['Eine Burg oder Ruine', 'Ein Rathaus', 'Eine historische Brücke', 'Ein Wahrzeichen der Stadt', 'Ein Schloss', 'Ein Turm mit Uhr', 'Ein Gedenkstein mit Inschrift', 'Ein Theater oder Opernhaus'],
    3: ['Eine Kathedrale oder ein Dom', 'Ein Triumphbogen', 'Ein Leuchtturm', 'Ein Schild zum UNESCO-Welterbe', 'Ein Palast mit Park', 'Eine Windmühle'],
    4: ['Ein Wahrzeichen, das du ohne Schild erkennst', 'Zwei Wahrzeichen im selben Bild', 'Eine antike Ruine', 'Eine Sehenswürdigkeit mit Warteschlange davor']
  },
  gebaeude: {
    1: ['Ein weißes Haus', 'Ein Haus mit rotem Dach', 'Ein Hochhaus', 'Ein Gebäude mit Balkon', 'Ein Haus mit Garten', 'Eine Garage', 'Ein Schulgebäude', 'Ein Wohnblock'],
    2: ['Ein Gebäude mit Erker', 'Ein Haus mit Fensterläden', 'Ein Gebäude mit Kuppel', 'Ein Fachwerkhaus', 'Ein Gebäude mit Außentreppe', 'Ein Haus mit Dachgaube', 'Ein Bahnhofsgebäude', 'Ein Gebäude mit Säulen'],
    3: ['Ein Gebäude mit mindestens fünf Stockwerken', 'Ein historischer Bau neben moderner Architektur', 'Ein Dachgarten oder eine begrünte Fassade', 'Eine Glasfassade, in der sich etwas spiegelt', 'Ein Gebäude mit Turm', 'Ein Wasserturm'],
    4: ['Ein Gebäude mit drei verschiedenen Dachformen', 'Ein Gebäude aus mindestens drei Materialien', 'Ein altes Industriegebäude mit neuer Nutzung', 'Ein schiefes oder ungewöhnlich geformtes Haus']
  },
  natur: {
    1: ['Ein Baum', 'Eine Wiese', 'Eine Hecke', 'Ein Blumenbeet', 'Ein Park', 'Ein Vogel', 'Ein Feld', 'Ein blühender Busch'],
    2: ['Ein Wald am Straßenrand', 'Ein Fluss oder Kanal', 'Ein Teich oder See', 'Ein Feld mit Tieren', 'Eine Allee', 'Ein Hügel', 'Ein Strand oder Ufer', 'Ein Gemüsegarten'],
    3: ['Eine Palme', 'Eine Windkraftanlage', 'Ein Wasserfall oder Wehr', 'Ein Berg im Hintergrund', 'Ein Weinberg oder eine Obstplantage', 'Eine Brücke über Wasser'],
    4: ['Ein Panorama mit Wasser, Berg und Bebauung', 'Ein Baum, der älter wirkt als alle Häuser', 'Eine Straße mitten durch einen Wald', 'Ein Ort, an dem die Natur Gebäude zurückerobert']
  },
  verkehr: {
    1: ['Ein rotes Auto', 'Ein Fahrrad', 'Ein Zebrastreifen', 'Eine Ampel', 'Ein Bus', 'Ein Verkehrsschild', 'Eine Bushaltestelle', 'Ein LKW'],
    2: ['Ein Kreisverkehr', 'Eine Tankstelle', 'Ein Taxi', 'Ein Fahrradweg', 'Eine Bahnschranke', 'Ein Motorrad', 'Ein Parkhaus', 'Ein Lieferwagen'],
    3: ['Ein Straßenbahngleis', 'Eine Kreuzung mit fünf Abzweigungen', 'Eine Straße mit Kopfsteinpflaster', 'Ein Tunnel oder eine Unterführung', 'Ein Fahrzeug mit Anhänger', 'Eine Fußgängerbrücke'],
    4: ['Ein Ort mit vier verschiedenen Verkehrsmitteln', 'Eine Straße, die unter einem Gebäude hindurchführt', 'Eine Straße auf mehreren Ebenen', 'Ein Hafenkran oder Containerterminal']
  },
  menschen: {
    1: ['Ein Fußgänger', 'Ein Hund', 'Ein Geschäft', 'Ein Café', 'Eine Mülltonne', 'Ein Briefkasten', 'Ein Spielplatz', 'Eine Sitzbank'],
    2: ['Ein Mensch mit Hut', 'Ein Wochenmarkt', 'Ein Supermarkt', 'Jemand auf dem Fahrrad', 'Eine Person mit Einkaufstüten', 'Ein Straßencafé mit Gästen', 'Eine Baustelle mit Arbeitern', 'Ein Kinderwagen'],
    3: ['Ein Straßenmusiker oder Künstler', 'Eine Gruppe von mindestens fünf Menschen', 'Ein Schild in einer Fremdsprache', 'Eine Person mit Rucksack und Karte', 'Ein Lieferdienst auf dem Fahrrad', 'Eine Hochzeits- oder Festgesellschaft'],
    4: ['Ein Alltagsmoment, der eine kleine Geschichte erzählt', 'Eine Person und ein Tier gemeinsam', 'Eine Szene mit drei verschiedenen Tätigkeiten', 'Ein Ort, an dem man sofort die Jahreszeit erkennt']
  },
  ungewoehnlich: {
    1: ['Ein Graffiti', 'Eine Telefonzelle', 'Ein bunter Stromkasten', 'Eine Sackgasse', 'Ein verlassenes Haus', 'Ein Zaun mit Aufklebern', 'Ein Wegweiser', 'Ein ungewöhnlich geparktes Auto'],
    2: ['Ein öffentlicher Bücherschrank', 'Ein Wandgemälde', 'Eine ungewöhnliche Skulptur', 'Ein Haus in auffälliger Farbe', 'Ein verziertes Tor', 'Eine versteckte Gasse', 'Eine Treppe mitten in der Straße', 'Ein Verkehrsspiegel in einer Kurve'],
    3: ['Eine Passage durch einen Häuserblock', 'Ein Gebäude ohne Fenster', 'Eine Brücke, die nirgendwohin führt', 'Ein Kunstwerk im Kreisverkehr', 'Ein Ort mit mehreren Sprachen auf den Schildern', 'Eine Ruine mitten in der Stadt'],
    4: ['Ein Ort, der aussieht wie ein Filmset', 'Eine sehr steile Straße', 'Etwas, das du nicht erklären kannst', 'Ein Straßenzug mit drei verschiedenen Epochen']
  },
  lustig: {
    1: ['Etwas, das aussieht wie ein Gesicht', 'Ein Schild mit lustigem Namen', 'Ein Tier in unerwarteter Position', 'Ein Fahrzeug in einer unerwarteten Farbe', 'Etwas Rosafarbenes', 'Etwas Rundes', 'Etwas Gelbes', 'Ein Gegenstand, der nicht auf den Boden gehört'],
    2: ['Ein Straßenname, der lustig klingt', 'Eine Wolke, die wie ein Tier aussieht', 'Ein Haus, das wie ein Gesicht wirkt', 'Ein Schild mit Rechtschreibfehler', 'Drei Dinge in derselben Farbe', 'Ein Auto mit Aufklebern oder Bemalung', 'Zwei identische Gebäude nebeneinander', 'Ein Schatten mit interessanter Form'],
    3: ['Ein Gebäude in Buchstabenform', 'Ein Foto-Spot, den Touristen lieben würden', 'Ein zweckentfremdeter Gegenstand', 'Zwei Dinge, die sich überraschend reimen', 'Ein Haus, in dem du gern wohnen würdest', 'Eine Szene für ein Filmplakat'],
    4: ['Ein Bild, das wie ein Gemälde wirkt', 'Das hässlichste Gebäude weit und breit', 'Eine Szene, die perfekt als Albumcover passt', 'Eine Straße, die mit deinem Anfangsbuchstaben beginnt']
  },
  entdecker: {
    1: ['Ein Schild mit einer Zahl', 'Ein Wegweiser mit Entfernungsangabe', 'Ein Straßenname mit Baumart', 'Ein Schild mit Pfeil', 'Eine Flagge', 'Ein Kirchturm', 'Eine Uhr', 'Ein Briefkasten in ungewöhnlicher Farbe'],
    2: ['Ein Fluss in Sichtweite', 'Ein Straßenname mit einem Beruf', 'Eine Jahreszahl an einer Fassade', 'Eine Kreuzung mit Straßenbahn', 'Ein Schild mit Kilometerangabe', 'Ein Gebäude mit Namen auf dem Dach', 'Ein Geländer mit Kunstmotiv', 'Ein Wappen'],
    3: ['Die Fahne eines anderen Landes', 'Eine Schrift, die du nicht lesen kannst', 'Eine Straße mit Blick auf ein Wahrzeichen', 'Eine Straßenbahn in enger Altstadtstraße', 'Ein Platz mit vier Zugängen', 'Eine Inschrift an einem Gebäude'],
    4: ['Ein Ort, an dem Wasser Teil der Straße ist', 'Eine Sichtachse auf ein weit entferntes Wahrzeichen', 'Ein Gebäude, dessen frühere Funktion man noch erkennt', 'Ein Platz, auf dem drei Epochen sichtbar sind']
  }
};
const CATEGORIES = Object.keys(RAW);
const POOL = [];
for (const c of CATEGORIES) for (const d of [1, 2, 3, 4]) RAW[c][d].forEach((title, i) => POOL.push({ id: `${c}-${d}-${i}`, title, difficulty: d, categories: [c] }));
const WEIGHTS = { 1: 1, 2: 3, 3: 5, 4: 10 };
const MINUTES = [3, 5, 10, 15, 20, 30, 45, 60];
const POOLS = ['general', 'own', 'mix'];
const LN = []; for (let i = 0; i < 5; i++) LN.push([0, 1, 2, 3, 4].map(c => i * 5 + c), [0, 1, 2, 3, 4].map(r => r * 5 + i));
LN.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20]);
const lines = marks => LN.filter(l => l.every(i => marks.includes(i))).length;

const hid = async p => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(p)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const cd = c => { c = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length === 4 ? c : fail('Ungültiger Raumcode.'); };
const P = (s, me) => s.players.find(p => p.id === me) || fail('Du bist nicht (mehr) in diesem Raum.');
const newPlayer = (s, name, id) => ({ id, name, color: [0, 1, 2, 3, 4, 5, 6, 7].find(c => !s.players.some(p => p.color === c)), marks: [], points: 0, total: 0, wins: 0, position: null });
const uid = () => crypto.randomUUID();

// ---------- Karten ----------
function buildCard(s, p) {
  const diffs = s.difficulties, cats = s.categories, picks = [];
  const take = (arr, n) => { for (const t of shuffle(arr)) { if (n <= 0 || picks.length >= 25) break; if (!picks.some(x => x.title === t.title)) { picks.push({ ...t }); n--; } } };
  const general = POOL.filter(t => diffs.includes(t.difficulty) && t.categories.some(c => cats.includes(c)));
  const custom = (s.tasks || []).filter(t => (t.shared || t.author === p.id) && diffs.includes(t.difficulty))
    .map(t => ({ id: t.id, title: t.title, description: t.description, difficulty: t.difficulty, categories: [t.category], custom: true }));
  let short = false;
  if (s.pool === 'own') { take(custom, 25); short = picks.length < 25; }
  else if (s.pool === 'mix') take(custom, Math.min(custom.length, 12));
  take(general, 25 - picks.length);
  if (picks.length < 25) { take(POOL.filter(t => diffs.includes(t.difficulty)), 25 - picks.length); short = short || s.pool === 'general'; }
  if (picks.length < 25) take(POOL, 25 - picks.length);
  return { card: shuffle(picks), short };
}
function begin(s) {
  s.cards = {}; const notes = [];
  for (const p of s.players) { const { card, short } = buildCard(s, p); s.cards[p.id] = card; if (short) notes.push(p.name); p.marks = []; p.points = 0; }
  s.poolNote = notes.length ? 'Für ' + notes.join(', ') + ' reichten die gewählten Filter nicht für 25 Aufgaben – der Rest wurde aus dem allgemeinen Pool aufgefüllt.' : '';
  Object.assign(s, { state: 'playing', submissions: [], poll: null, voteIndex: 0, lastResult: null, winner: null, winners: [], endedAt: 0, round: (s.round || 0) + 1, endsAt: Date.now() + s.minutes * 60000 });
}
const allCardsSubmitted = s => s.players.length > 0 && s.players.every(p => s.submissions.filter(x => x.player === p.id).length >= 25);

// ---------- Voting ----------
function beginVoting(s) {
  s.lastResult = null; s.endsAt = 0;
  if (!s.submissions.length) return finish(s);
  s.state = 'voting'; s.voteIndex = 0; openNextVote(s);
}
function openNextVote(s) {
  const it = s.submissions[s.voteIndex];
  s.poll = { id: uid(), player: it.player, index: s.voteIndex, task: it.task, cardIndex: it.cardIndex, votes: {}, startedAt: Date.now() };
}
function settle(s) {
  const poll = s.poll, votes = Object.values(poll.votes), yes = votes.filter(v => v === 'yes').length, no = votes.length - yes;
  const valid = yes > no; // Mehrheit entscheidet, Gleichstand zählt nicht
  const sub = s.submissions[poll.index], p = s.players.find(x => x.id === poll.player);
  sub.approved = valid;
  if (valid && p && !p.marks.includes(poll.cardIndex)) { p.marks.push(poll.cardIndex); p.points += WEIGHTS[poll.task.difficulty] || 1; } // nie doppelt
  s.lastResult = { player: p ? p.name : 'Spieler', task: poll.task.title, valid, yes, no, points: valid ? (WEIGHTS[poll.task.difficulty] || 1) : 0, at: Date.now() };
  s.poll = null; s.voteIndex++;
  if (s.voteIndex < s.submissions.length) openNextVote(s); else finish(s);
}
function finish(s) {
  s.state = 'ended'; s.endedAt = Date.now(); s.poll = null; s.endsAt = 0;
  const r = [...s.players].sort((a, b) => b.points - a.points || lines(b.marks) - lines(a.marks));
  const top = r[0];
  s.winners = top && top.points > 0 ? r.filter(p => p.points === top.points && lines(p.marks) === lines(top.marks)).map(p => p.id) : [];
  s.winner = s.winners.length === 1 ? s.winners[0] : null;
  s.players.forEach(p => { p.total += p.points; if (s.winners.includes(p.id)) p.wins++; });
}
function removePlayer(s, id) {
  const i = s.players.findIndex(p => p.id === id); if (i < 0) return;
  s.players.splice(i, 1);
  if (s.host === id && s.players.length) s.host = s.players[0].id;
  if (!s.players.length) return;
  if (s.state === 'playing' && allCardsSubmitted(s)) beginVoting(s);
  if (s.state === 'voting' && s.poll) { delete s.poll.votes[id]; if (Object.keys(s.poll.votes).length >= s.players.length) settle(s); }
}

// ---------- Datenbank: optimistische Nebenläufigkeit ----------
async function mutate(code, fn) {
  for (let i = 0; i < 6; i++) {
    const [rm] = await db(`rooms?code=eq.${code}&select=*`); if (!rm) fail('Raum nicht gefunden. Prüfe den Code.');
    const s = rm.state, out = (await fn(s)) || {};
    if (out.skip) return { state: s };
    if (!s.players.length) { await db(`rooms?code=eq.${code}`, { method: 'DELETE' }); return { state: null }; }
    s.v = rm.rev + 1;
    const sv = await db(`rooms?code=eq.${code}&rev=eq.${rm.rev}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ state: s, rev: rm.rev + 1, updated_at: new Date().toISOString() }) });
    if (sv.length) return { state: s };
  }
  fail('Gerade ist viel los – bitte nochmal versuchen.');
}
const getRoom = async code => (await db(`rooms?code=eq.${code}&select=*`))[0];

// ---------- Was der Browser sehen darf ----------
function forPlayer(state, me) {
  if (!state) return state;
  const s = JSON.parse(JSON.stringify(state)), playing = s.state === 'playing';
  const subs = s.submissions || [];
  s.players = s.players.map(p => {
    p.submitted = subs.filter(x => x.player === p.id).length; // Fortschritt für alle sichtbar
    if (p.id !== me) { delete p.position; if (playing) { p.marks = []; p.points = 0; } } // Standorte privat, Punkte erst durchs Voting
    return p;
  });
  if (s.state === 'ended') s.players.forEach(p => { if (p.id !== me) delete p.position; });
  s.cards = s.cards && s.cards[me] ? { [me]: s.cards[me] } : {};
  const settled = s.state === 'ended' ? subs.length : (s.voteIndex || 0);
  s.submissions = subs.map((x, i) => ({ player: x.player, cardIndex: x.cardIndex, approved: i < settled ? x.approved : null, ...(s.state === 'ended' ? { title: x.task.title, difficulty: x.task.difficulty } : {}) }))
    .filter(x => !playing || x.player === me);
  if (s.poll) { s.poll.voteCount = Object.keys(s.poll.votes || {}).length; s.poll.myVote = !!(s.poll.votes || {})[me]; delete s.poll.votes; }
  s.tasks = (s.tasks || []).filter(t => t.shared || t.author === me);
  return s;
}

// ---------- Aktionen ----------
async function act(b) {
  const a = b.action;
  if (a === 'ping') { await db('rooms?select=code&limit=1'); return { ok: true }; }
  const me = b.pid && String(b.pid).length >= 16 ? await hid(String(b.pid)) : fail('Ungültige Sitzung.');
  const name = String(b.name || '').trim().slice(0, 16) || 'Spieler' + (Math.random() * 99 | 0);
  if (a === 'create') {
    try { await db('rooms?updated_at=lt.' + encodeURIComponent(new Date(Date.now() - 864e5).toISOString()), { method: 'DELETE' }); } catch (e) { /* Aufräumen ist optional */ }
    for (let i = 0; i < 8; i++) {
      const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', code = Array.from({ length: 4 }, () => A[Math.random() * A.length | 0]).join('');
      const s = { code, v: 0, host: me, state: 'lobby', pool: 'general', difficulties: [1, 2, 3, 4], categories: [...CATEGORIES], minutes: 10, tasks: [], cards: {}, submissions: [], poll: null, voteIndex: 0, lastResult: null, winner: null, winners: [], endsAt: 0, endedAt: 0, round: 0, poolNote: '', players: [] };
      s.players.push(newPlayer(s, name, me));
      try { await db('rooms', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ code, state: s, rev: 0 }) }); return { state: s, me }; }
      catch (e) { if (e.status !== 409) throw e; }
    }
    fail('Raumcode konnte nicht erzeugt werden.');
  }
  const code = cd(b.code);
  if (a === 'join') return { ...await mutate(code, s => {
    if (!s.players.some(p => p.id === me)) {
      if (s.state !== 'lobby' && s.state !== 'ended') fail('Die Runde läuft schon – Beitritt ist erst nach der Runde möglich.');
      if (s.players.length >= 8) fail('Der Raum ist voll (max. 8 Spieler).');
      s.players.push(newPlayer(s, name, me));
    }
  }), me };
  if (a === 'get') { const rm = await getRoom(code); if (!rm || !rm.state.players.some(p => p.id === me)) fail('Nicht (mehr) in diesem Raum.'); return { state: rm.state, me }; }
  if (a === 'config') return { ...await mutate(code, s => {
    P(s, me); if (s.host !== me) fail('Nur der Spielleiter kann Einstellungen ändern.');
    if (s.state !== 'lobby' && s.state !== 'ended') fail('Während der Runde nicht änderbar.');
    const c = b.cfg || {};
    if (POOLS.includes(c.pool)) s.pool = c.pool;
    if (Array.isArray(c.categories)) { const x = [...new Set(c.categories.filter(k => CATEGORIES.includes(k)))]; if (x.length) s.categories = x; }
    if (Array.isArray(c.difficulties)) { const x = [...new Set(c.difficulties.map(Number).filter(d => [1, 2, 3, 4].includes(d)))]; if (x.length) s.difficulties = x; }
    if (MINUTES.includes(+c.minutes)) s.minutes = +c.minutes;
  }), me };
  if (a === 'start') return { ...await mutate(code, s => {
    P(s, me); if (s.host !== me) fail('Nur der Spielleiter kann starten.');
    if (s.state === 'playing' || s.state === 'voting') fail('Die Runde läuft noch.');
    begin(s);
  }), me };
  if (a === 'toLobby') return { ...await mutate(code, s => { P(s, me); if (s.host !== me) fail('Nur der Spielleiter.'); if (s.state !== 'ended') return { skip: true }; s.state = 'lobby'; }), me };
  if (a === 'mark') {
    const i = +b.i; if (!Number.isInteger(i) || i < 0 || i > 24) fail('Ungültiges Feld.');
    return { ...await mutate(code, s => {
      P(s, me); if (s.state !== 'playing') fail('Es läuft keine Runde.');
      if (s.endsAt && Date.now() > s.endsAt + 1500) fail('Die Zeit ist abgelaufen.');
      const idx = s.submissions.findIndex(x => x.player === me && x.cardIndex === i);
      if (b.on === false) { if (idx >= 0) s.submissions.splice(idx, 1); return; }
      if (idx >= 0) return { skip: true };
      const task = s.cards[me] && s.cards[me][i]; if (!task) fail('Ungültige Aufgabe.');
      s.submissions.push({ player: me, cardIndex: i, task, submittedAt: Date.now(), approved: null });
      if (allCardsSubmitted(s)) beginVoting(s);
    }), me };
  }
  if (a === 'endEarly') return { ...await mutate(code, s => { P(s, me); if (s.host !== me) fail('Nur der Spielleiter kann die Runde beenden.'); if (s.state !== 'playing') fail('Es läuft keine Spielzeit.'); beginVoting(s); }), me };
  if (a === 'vote') return { ...await mutate(code, s => {
    P(s, me); if (s.state !== 'voting' || !s.poll) fail('Das Voting beginnt erst nach Ablauf der Spielzeit.');
    if (!['yes', 'no'].includes(b.vote)) fail('Ungültige Stimme.');
    if (s.poll.votes[me]) fail('Du hast bereits abgestimmt.');
    if (b.pollId && b.pollId !== s.poll.id) fail('Diese Abstimmung ist schon beendet.');
    s.poll.votes[me] = b.vote;
    if (Object.keys(s.poll.votes).length >= s.players.length) settle(s);
  }), me };
  if (a === 'closeVote') return { ...await mutate(code, s => { P(s, me); if (s.host !== me) fail('Nur der Spielleiter kann die Abstimmung abschließen.'); if (s.state !== 'voting' || !s.poll) fail('Es läuft keine Abstimmung.'); settle(s); }), me };
  if (a === 'kick') return { ...await mutate(code, s => { P(s, me); if (s.host !== me) fail('Nur der Spielleiter kann Spieler entfernen.'); if (b.target === me || !s.players.some(p => p.id === b.target)) fail('Ungültiger Spieler.'); removePlayer(s, b.target); }), me };
  if (a === 'position') return { ...await mutate(code, s => {
    const p = P(s, me), lat = +b.lat, lon = +b.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) fail('Ungültiger Kartenstandort.');
    const img = /^[0-9A-Za-z_-]{1,40}$/.test(String(b.imageId || '')) ? String(b.imageId) : null;
    p.position = { lat, lon, imageId: img, updatedAt: Date.now() };
  }), me };
  if (a === 'taskSave' || a === 'tasksSync') return { ...await mutate(code, s => {
    P(s, me); s.tasks = s.tasks || [];
    const list = a === 'taskSave' ? [b] : (Array.isArray(b.tasks) ? b.tasks.slice(0, 30) : []);
    for (const x of list) {
      const title = String(x.title || '').trim().slice(0, 60), description = String(x.description || '').trim().slice(0, 300), d = +x.difficulty;
      if (!title || ![1, 2, 3, 4].includes(d)) { if (a === 'taskSave') fail('Titel und Schwierigkeitsgrad sind erforderlich.'); continue; }
      const id = /^[0-9a-f-]{8,40}$/.test(String(x.id || '')) ? String(x.id) : uid(), old = s.tasks.find(t => t.id === id);
      if (old && old.author !== me) { if (a === 'taskSave') fail('Nur die erstellende Person kann diese Aufgabe bearbeiten.'); continue; }
      if (!old && s.tasks.length >= 100) fail('In diesem Raum gibt es schon zu viele eigene Aufgaben.');
      if (!old && s.tasks.filter(t => t.author === me).length >= 30) fail('Du kannst höchstens 30 eigene Aufgaben haben.');
      const item = { id, title, description, difficulty: d, category: CATEGORIES.includes(x.category) ? x.category : 'ungewoehnlich', shared: !!x.shared, author: me };
      s.tasks = s.tasks.filter(t => t.id !== id); s.tasks.push(item);
    }
  }), me };
  if (a === 'taskDelete') return { ...await mutate(code, s => { P(s, me); const t = (s.tasks || []).find(t => t.id === b.id); if (!t) return { skip: true }; if (t.author !== me) fail('Diese Aufgabe gehört dir nicht.'); s.tasks = s.tasks.filter(x => x.id !== b.id); }), me };
  if (a === 'tick') return { ...await mutate(code, s => { P(s, me); if (s.state === 'playing' && s.endsAt && Date.now() >= s.endsAt) return beginVoting(s); return { skip: true }; }), me };
  if (a === 'leave') return { ...await mutate(code, s => { if (!s.players.some(p => p.id === me)) return { skip: true }; removePlayer(s, me); }), me: null };
  fail('Unbekannte Aktion.');
}

const H = { 'content-type': 'application/json', 'cache-control': 'no-store' };
exports.handler = async ev => {
  try {
    if (ev.httpMethod !== 'POST') fail('POST erforderlich.');
    if (!U || !K) fail('Server nicht konfiguriert: SUPABASE_URL und SUPABASE_SERVICE_KEY fehlen in den Netlify-Umgebungsvariablen (danach neu deployen).');
    const r = await act(JSON.parse(ev.body || '{}'));
    return { statusCode: 200, headers: H, body: JSON.stringify({ ...r, state: forPlayer(r.state, r.me), now: Date.now() }) };
  } catch (e) {
    console.error(e.message, e.status || '', e.detail || '');
    let msg = e.message;
    if (e.status) msg = e.status === 404 || /PGRST205|42P01/.test(e.detail || '') ? 'Tabelle „rooms“ fehlt – supabase/schema.sql im SQL Editor ausführen.' : e.status === 401 || e.status === 403 ? 'Supabase verweigert den Zugriff – ist SUPABASE_SERVICE_KEY der geheime service_role/secret Key des richtigen Projekts?' : 'Datenbankfehler (HTTP ' + e.status + ') – wurde supabase/schema.sql ausgeführt?';
    return { statusCode: 400, headers: H, body: JSON.stringify({ error: msg }) };
  }
};
