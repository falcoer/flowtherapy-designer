import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

/**
 * « Importer un lien » de l'atelier : le serveur va chercher le fichier (le navigateur en serait empêché
 * par les règles d'origine). Seulement http(s), jamais une adresse privée ni la machine elle-même : l'adresse
 * est vérifiée au moment même de la connexion (résolution faite par nous, pas de seconde résolution qui
 * pourrait viser ailleurs), à chaque redirection. 40 Mo au plus. Une page web donne son image d'aperçu (og:image).
 */
const MAX = 40 * 1024 * 1024;
const OK = /^(image\/|application\/zip|application\/x-zip|video\/)/;

function privateV4(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/** Adresse privée, locale ou réservée (IPv4, IPv6, et IPv4 dans IPv6 sous toutes ses écritures). */
export function privateIp(ip: string): boolean {
  if (net.isIPv4(ip)) return privateV4(ip);
  const v = ip.toLowerCase();
  // ::ffff:a.b.c.d ou ::ffff:7f00:1 (forme normalisée par l'analyse d'URL), et l'ancienne forme ::a.b.c.d
  const mapped = v.match(/^::(?:ffff:)?(.+)$/);
  if (mapped) {
    const rest = mapped[1]!;
    if (net.isIPv4(rest)) return privateV4(rest);
    const hex = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hex) {
      const hi = parseInt(hex[1]!, 16);
      const lo = parseInt(hex[2]!, 16);
      return privateV4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
  }
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb') || v.startsWith('ff') || v.startsWith('64:ff9b') || v.startsWith('2002:');
}

/** Résolution utilisée par la connexion elle-même : toute adresse privée la fait échouer. */
const safeLookup: net.LookupFunction = (host, opts, cb) => {
  dnsLookup(host, { ...opts, all: true }, (err, addrs) => {
    if (err) return cb(err, '', 0);
    const list = addrs as LookupAddress[];
    if (!list.length || list.some((a) => privateIp(a.address))) return cb(new Error('Adresse non autorisée'), '', 0);
    if ((opts as { all?: boolean }).all) return (cb as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    cb(null, list[0]!.address, list[0]!.family);
  });
};

function check(u: URL) {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Seuls les liens http et https sont acceptés');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && privateIp(host)) throw new Error('Adresse non autorisée');
}

interface Got {
  type: string;
  url: URL;
  data: Buffer;
}

function get(url: URL, hops = 0): Promise<Got> {
  check(url);
  const mod = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.get(
      url,
      { lookup: safeLookup, timeout: 20000, headers: { 'user-agent': 'Mozilla/5.0 (FT Designer)', accept: 'image/*,video/*,application/zip,text/html;q=0.8,*/*;q=0.5' } },
      (res) => {
        const code = res.statusCode ?? 0;
        if (code >= 300 && code < 400 && res.headers.location) {
          res.resume();
          if (hops > 4) return reject(new Error('Trop de redirections'));
          try {
            return resolve(get(new URL(res.headers.location, url), hops + 1));
          } catch (err) {
            return reject(err);
          }
        }
        if (code < 200 || code >= 300) {
          res.resume();
          return reject(new Error(`Le lien répond ${code}`));
        }
        if (Number(res.headers['content-length'] ?? 0) > MAX) {
          res.destroy();
          return reject(new Error('Fichier trop lourd (40 Mo au plus)'));
        }
        const chunks: Buffer[] = [];
        let n = 0;
        res.on('data', (c: Buffer) => {
          n += c.length;
          if (n > MAX) {
            res.destroy();
            reject(new Error('Fichier trop lourd (40 Mo au plus)'));
          } else chunks.push(c);
        });
        res.on('end', () => resolve({ type: String(res.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase(), url, data: Buffer.concat(chunks) }));
        res.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error('Le lien ne répond pas')));
    req.on('error', reject);
  });
}

export async function fetchLink(raw: string): Promise<{ data: Buffer; type: string; name: string }> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error('Lien invalide');
  }
  let r = await get(url);
  if (r.type === 'text/html') {
    // une page : son image d'aperçu
    const html = r.data.toString('utf8').slice(0, 2_000_000);
    const m = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)(?::src)?["'][^>]*>/i);
    const c = m?.[0].match(/content=["']([^"']+)["']/i)?.[1];
    if (!c) throw new Error('Cette page ne propose pas d’image à importer');
    r = await get(new URL(c.replace(/&amp;/g, '&'), r.url));
  }
  const name = decodeURIComponent(r.url.pathname.split('/').pop() || 'lien').slice(0, 120) || 'lien';
  if (!OK.test(r.type) && !/\.(png|jpe?g|webp|gif|svg|zip|mp4|webm|mov)$/i.test(name)) throw new Error('Ce lien ne mène ni à une image, ni à une vidéo, ni à un .zip');
  return { data: r.data, type: r.type || 'application/octet-stream', name };
}
