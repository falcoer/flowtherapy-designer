import { lookup } from 'node:dns/promises';
import net from 'node:net';

/**
 * « Importer un lien » de l'atelier : le serveur va chercher le fichier (le navigateur en serait empêché
 * par les règles d'origine). Seulement http(s), jamais une adresse privée ni la machine elle-même ;
 * 40 Mo au plus. Une page web donne son image d'aperçu (og:image).
 */
const MAX = 40 * 1024 * 1024;
const OK = /^(image\/|application\/zip|application\/x-zip|video\/)/;

function privateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}

async function checkHost(u: URL) {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Seuls les liens http et https sont acceptés');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw new Error('Adresse non autorisée');
}

async function get(url: URL, hops = 0): Promise<Response> {
  await checkHost(url);
  const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Mozilla/5.0 (FT Designer)', accept: 'image/*,video/*,application/zip,text/html;q=0.8,*/*;q=0.5' } });
  if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
    if (hops > 4) throw new Error('Trop de redirections');
    return get(new URL(r.headers.get('location')!, url), hops + 1);
  }
  if (!r.ok) throw new Error(`Le lien répond ${r.status}`);
  return r;
}

async function body(r: Response): Promise<Buffer> {
  const len = Number(r.headers.get('content-length') ?? 0);
  if (len > MAX) throw new Error('Fichier trop lourd (40 Mo au plus)');
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) {
    n += c.length;
    if (n > MAX) throw new Error('Fichier trop lourd (40 Mo au plus)');
    chunks.push(Buffer.from(c));
  }
  return Buffer.concat(chunks);
}

export async function fetchLink(raw: string): Promise<{ data: Buffer; type: string; name: string }> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error('Lien invalide');
  }
  let r = await get(url);
  let type = (r.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  if (type === 'text/html') {
    // une page : son image d'aperçu
    const html = (await body(r)).toString('utf8').slice(0, 2_000_000);
    const m = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)(?::src)?["'][^>]*>/i);
    const c = m?.[0].match(/content=["']([^"']+)["']/i)?.[1];
    if (!c) throw new Error('Cette page ne propose pas d’image à importer');
    url = new URL(c.replace(/&amp;/g, '&'), url);
    r = await get(url);
    type = (r.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  }
  const name = decodeURIComponent(url.pathname.split('/').pop() || 'lien').slice(0, 120) || 'lien';
  if (!OK.test(type) && !/\.(png|jpe?g|webp|gif|svg|zip|mp4|webm|mov)$/i.test(name)) throw new Error('Ce lien ne mène ni à une image, ni à une vidéo, ni à un .zip');
  return { data: await body(r), type: type || 'application/octet-stream', name };
}
