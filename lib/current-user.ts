import { env } from 'cloudflare:workers';

// Who is calling an API route. Results and images are stored per user under `id`.
//
// Two ways to know the user:
// - Cloudflare deployment (scripts/deploy-cloudflare.mjs): Cloudflare Access signs every
//   request with a JWT. When ACCESS_TEAM_DOMAIN and ACCESS_AUD are set, ONLY a verified
//   Access token is accepted; identity headers sent by the browser are ignored, because
//   on Cloudflare nothing strips them and anyone could forge them.
// - Sites hosting and local dev: the hosting proxy (or build/sites-vite-plugin.ts locally)
//   removes client-sent oai-authenticated-* headers and sets them for the signed-in user.
export type CurrentUser = { id: string; email: string };

export async function getCurrentUser(req: Request): Promise<CurrentUser | null> {
  const team = env.ACCESS_TEAM_DOMAIN?.trim(), aud = env.ACCESS_AUD?.trim();
  if (team || aud) {
    if (!team || !aud) return null; // half-configured: fail closed
    const token = req.headers.get('cf-access-jwt-assertion');
    if (!token) return null;
    const claims = await verifyAccessJwt(token, team, aud).catch(() => null);
    if (!claims || typeof claims.sub !== 'string' || !claims.sub) return null;
    return { id: 'cf:' + claims.sub, email: typeof claims.email === 'string' ? claims.email : '' };
  }
  const id = req.headers.get('oai-authenticated-user-id'), email = req.headers.get('oai-authenticated-user-email');
  return id && email ? { id: 'oai:' + id, email } : null;
}

export function signInRequired() {
  return Response.json({ error: 'Sign in to use your private workspace.' }, { status: 401 });
}

// Stable, non-reversible folder name for a user's files in R2 (keeps emails/IDs out of object keys).
export async function storagePrefix(user: CurrentUser): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(user.id));
  return 'users/' + [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('') + '/';
}

type Jwk = JsonWebKey & { kid?: string };
let certCache: { team: string; keys: Jwk[]; at: number } | null = null;

async function accessKeys(team: string, refresh = false): Promise<Jwk[]> {
  if (!refresh && certCache && certCache.team === team && Date.now() - certCache.at < 10 * 60_000) return certCache.keys;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw Error('Access certs unavailable');
  const keys = ((await r.json()) as { keys?: Jwk[] }).keys ?? [];
  certCache = { team, keys, at: Date.now() };
  return keys;
}

function b64url(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, c => c.charCodeAt(0));
}

async function verifyAccessJwt(token: string, team: string, aud: string): Promise<Record<string, unknown> | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const header = JSON.parse(new TextDecoder().decode(b64url(parts[0])));
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
  let jwk = (await accessKeys(team)).find(k => k.kid === header.kid);
  if (!jwk) jwk = (await accessKeys(team, true)).find(k => k.kid === header.kid); // key rotation
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) return null;
  const claims = JSON.parse(new TextDecoder().decode(b64url(parts[1])));
  const now = Date.now() / 1000;
  const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!auds.includes(aud)) return null;
  if (claims.iss !== `https://${team}`) return null;
  if (typeof claims.exp !== 'number' || claims.exp < now) return null;
  if (typeof claims.nbf === 'number' && claims.nbf > now + 60) return null;
  return claims;
}
