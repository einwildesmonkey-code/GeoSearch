// Liefert nur ÖFFENTLICHE Werte an den Browser. Ein versehentlich eingetragener geheimer Key wird nie ausgeliefert.
const norm = u => (u || '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '').replace(/\/+$/, '');
const role = k => { try { return JSON.parse(Buffer.from(k.split('.')[1], 'base64url').toString()).role; } catch (e) { return null; } };
exports.handler = async () => {
  const e = process.env, url = norm(e.SUPABASE_URL), anon = (e.SUPABASE_ANON_KEY || '').trim(), svc = (e.SUPABASE_SERVICE_KEY || e.SUPABASE_SERVICE_ROLE_KEY || '').trim(), mly = (e.MAPILLARY_VIEWER_TOKEN || e.MAPILLARY_TOKEN || '').trim(), missing = [];
  if (!/^https?:\/\//.test(url)) missing.push('SUPABASE_URL');
  if (!anon) missing.push('SUPABASE_ANON_KEY'); else if (/^sb_secret_/.test(anon) || role(anon) === 'service_role') missing.push('SUPABASE_ANON_KEY (enthält einen GEHEIMEN Key – den anon/publishable Key eintragen)');
  if (!svc) missing.push('SUPABASE_SERVICE_KEY'); else if (/^sb_publishable_/.test(svc) || role(svc) === 'anon') missing.push('SUPABASE_SERVICE_KEY (enthält den öffentlichen Key – den service_role/secret Key eintragen)');
  const ok = !missing.length;
  return { statusCode: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify({ ready: ok, missing, supabaseUrl: ok ? url : '', supabaseAnonKey: ok ? anon : '', mapillaryToken: mly, mapillaryOk: !!mly }) };
};
