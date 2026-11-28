// VibePsych aracısı (Cloudflare Worker). Kurulum: CLOUDFLARE-KURULUM.md
// İki iş yapar, ikisi de yalnızca izin listesindeki Google hesaplarına açıktır:
//   GET  /pdf?url=...&doi=...      Açık erişim PDF'ini yayıncıdan getirir (tarayıcının CORS engelini aşar).
//                                  Yalnızca OpenAlex'in o DOI için "açık erişim" dediği adresler indirilir.
//   POST /gemini/<model>           Gemini isteğini sunucudaki gizli anahtarla iletir (anahtar tarayıcıya hiç gitmez).
//   GET  /gemini-models            Hesabın erişebildiği Gemini modelleri.
//   GET  /me                       Giriş yapan hesabın yetkili olup olmadığı.
// Kimlik: tarayıcı Firebase giriş kimliğini (ID token) "Authorization: Bearer ..." ile gönderir; burada imzası doğrulanır.
//
// Ortam değişkenleri (Cloudflare panelinde Settings > Variables):
//   GEMINI_KEY            (gizli, Secret) Gemini API anahtarı
//   FIREBASE_PROJECT_ID   ör. vibepsych-e6b52
//   ALLOWED_EMAILS        virgülle ayrılmış e-postalar (yapay zekâ ve PDF kullanabilecek hesaplar)
//   ALLOWED_ORIGINS       virgülle: https://psikologemrecelik.github.io,http://localhost:5173
//   DAILY_LIMIT           (isteğe bağlı) kişi başına günlük Gemini isteği, varsayılan 200
//   LIMITS                (isteğe bağlı) KV bağlaması; yoksa günlük sınır uygulanmaz

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MAX_PDF = 40 * 1024 * 1024;
let jwksCache = { keys: null, until: 0 };

const list = s => String(s || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
const b64urlBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), c => c.charCodeAt(0));
const b64urlJson = s => JSON.parse(new TextDecoder().decode(b64urlBytes(s)));

function cors(origin, env) {
  const ok = list(env.ALLOWED_ORIGINS).includes(String(origin || '').toLowerCase());
  return ok ? { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '86400' } : {};
}
const json = (obj, status, h) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...h } });

async function googleKeys() {
  if (jwksCache.keys && Date.now() < jwksCache.until) return jwksCache.keys;
  const r = await fetch(JWKS_URL);
  const d = await r.json();
  const maxAge = +(/max-age=(\d+)/.exec(r.headers.get('cache-control') || '') || [0, 3600])[1];
  jwksCache = { keys: d.keys || [], until: Date.now() + maxAge * 1000 };
  return jwksCache.keys;
}

// Firebase ID token doğrulaması (RS256, Google'ın açık anahtarları)
export async function verifyFirebaseToken(token, projectId, now = Math.floor(Date.now() / 1000), keys) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('kimlik biçimi geçersiz');
  const header = b64urlJson(parts[0]), payload = b64urlJson(parts[1]);
  if (header.alg !== 'RS256') throw new Error('imza türü geçersiz');
  if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}`) throw new Error('kimlik bu proje için değil');
  if (!(payload.exp > now) || !(payload.iat <= now + 300) || !payload.sub) throw new Error('kimliğin süresi dolmuş');
  const jwk = (keys || await googleKeys()).find(k => k.kid === header.kid);
  if (!jwk) throw new Error('imza anahtarı bulunamadı');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) throw new Error('imza doğrulanamadı');
  return payload;
}

// İstenen PDF adresi, OpenAlex'in bu DOI için verdiği açık erişim adreslerinden biri mi? (aracı herkese açık bir indirici olmasın)
export function oaUrlAllowed(url, locations) {
  let u; try { u = new URL(url); } catch (e) { return false; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  const norm = x => { try { const v = new URL(x); return (v.host.replace(/^www\./, '') + v.pathname).replace(/\/+$/, '').toLowerCase(); } catch (e) { return ''; } };
  const target = norm(url);
  return (locations || []).some(l => l && l.is_oa && [l.pdf_url, l.landing_page_url].some(x => x && norm(x) === target));
}

async function authorize(request, env) {
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization') || '');
  if (!m) return { error: 'Giriş gerekli', status: 401 };
  let p;
  try { p = await verifyFirebaseToken(m[1], env.FIREBASE_PROJECT_ID); } catch (e) { return { error: 'Kimlik doğrulanamadı: ' + e.message, status: 401 }; }
  const email = String(p.email || '').toLowerCase();
  if (!p.email_verified || !list(env.ALLOWED_EMAILS).includes(email)) return { error: 'Bu hesap yetkili değil', status: 403, email };
  return { uid: p.sub, email };
}

async function dailyLimitOk(env, uid) {
  if (!env.LIMITS) return true;
  const key = `g:${uid}:${new Date().toISOString().slice(0, 10)}`;
  const n = +(await env.LIMITS.get(key)) || 0;
  if (n >= (+env.DAILY_LIMIT || 200)) return false;
  await env.LIMITS.put(key, String(n + 1), { expirationTtl: 60 * 60 * 36 });
  return true;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const h = cors(origin, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: h['Access-Control-Allow-Origin'] ? 204 : 403, headers: h });
    if (origin && !h['Access-Control-Allow-Origin']) return json({ error: 'Bu siteden istek kabul edilmiyor' }, 403, {});
    const url = new URL(request.url);
    const auth = await authorize(request, env);
    if (url.pathname === '/me') return json(auth.error ? { ok: false, error: auth.error, email: auth.email || null } : { ok: true, email: auth.email }, 200, h);
    if (auth.error) return json({ error: auth.error }, auth.status, h);

    // ---- Açık erişim PDF ----
    if (url.pathname === '/pdf' && request.method === 'GET') {
      const target = url.searchParams.get('url') || '', doi = (url.searchParams.get('doi') || '').replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
      if (!target || !doi) return json({ error: 'url ve doi gerekli' }, 400, h);
      const oa = await fetch(`https://api.openalex.org/works/doi:${encodeURIComponent(doi)}?select=locations,best_oa_location`, { headers: { 'User-Agent': 'VibePsych/1.0 (mailto:noreply@vibepsych.app)' } });
      if (!oa.ok) return json({ error: 'OpenAlex kaydı bulunamadı' }, 404, h);
      const w = await oa.json();
      const locs = [...(w.locations || []), w.best_oa_location].filter(Boolean);
      if (!oaUrlAllowed(target, locs)) return json({ error: 'Bu adres OpenAlex\'e göre bu makalenin açık erişim kopyası değil' }, 403, h);
      const r = await fetch(target, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; VibePsych/1.0; +https://psikologemrecelik.github.io)', 'Accept': 'application/pdf,*/*' } });
      if (!r.ok) return json({ error: `Yayıncı ${r.status} döndürdü` }, 502, h);
      const len = +r.headers.get('content-length') || 0;
      if (len > MAX_PDF) return json({ error: 'PDF çok büyük' }, 413, h);
      const buf = await r.arrayBuffer();
      if (buf.byteLength > MAX_PDF) return json({ error: 'PDF çok büyük' }, 413, h);
      if (new TextDecoder().decode(new Uint8Array(buf.slice(0, 5))) !== '%PDF-') return json({ error: 'Yayıncı PDF yerine başka bir sayfa döndürdü (bot koruması olabilir)' }, 415, h);
      return new Response(buf, { status: 200, headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'private, max-age=86400', ...h } });
    }

    // ---- Gemini ----
    if (url.pathname === '/gemini-models' && request.method === 'GET') {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': env.GEMINI_KEY } });
      return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/json', ...h } });
    }
    const gm = /^\/gemini\/([a-z0-9.\-]+)$/.exec(url.pathname);
    if (gm && request.method === 'POST') {
      if (!(await dailyLimitOk(env, auth.uid))) return json({ error: { message: 'Günlük yapay zekâ sınırına ulaşıldı' } }, 429, h);
      const body = await request.text();
      if (body.length > 25 * 1024 * 1024) return json({ error: { message: 'İstek çok büyük' } }, 413, h);
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${gm[1]}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY }, body
      });
      return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/json', ...h } });
    }
    return json({ error: 'Bulunamadı' }, 404, h);
  }
};
