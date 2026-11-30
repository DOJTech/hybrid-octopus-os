'use strict';
// A deliberately cautious web reader. It reads ONLY addresses a person typed in,
// it cannot search or crawl, and it refuses anything that could reach the
// private network behind the server (SSRF): non-https, non-443 ports, IP
// literals, credentials in the URL, hostnames that resolve to private,
// loopback, link-local or metadata addresses, and redirects to any of these.
// The connection is pinned to the address that passed the check, so a DNS
// answer cannot change between the check and the connection.
const dns = require('dns');
const https = require('https');
const net = require('net');
const crypto = require('crypto');

const MAX_BYTES = 400 * 1024;
const TIMEOUT_MS = 4500;
const MAX_REDIRECTS = 3;
const OK_TYPES = /^(text\/(html|plain|markdown|csv)|application\/(json|xml|xhtml\+xml)|application\/(rss|atom)\+xml)/i;

class FetchRefused extends Error { constructor(code, msg) { super(msg); this.code = code; } }

function ipv4Private(ip) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some(function (n) { return !(n >= 0 && n <= 255); })) return true;
  const a = p[0], b = p[1];
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 0) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && p[2] === 100) || (a === 203 && b === 0 && p[2] === 113) || a >= 224;
}

function expandV6(ip) {
  // Returns 8 numeric groups, or null if it cannot be parsed. Handles :: and a trailing dotted IPv4.
  let s = ip.toLowerCase().split('%')[0];
  const v4 = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const o = v4[1].split('.').map(Number);
    if (o.some(function (n) { return !(n >= 0 && n <= 255); })) return null;
    s = s.slice(0, -v4[1].length) + ((o[0] << 8) | o[1]).toString(16) + ':' + ((o[2] << 8) | o[3]).toString(16);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const g = head.concat(new Array(fill).fill('0'), tail).map(function (x) { return parseInt(x, 16); });
  return g.length === 8 && g.every(function (n) { return n >= 0 && n <= 0xffff; }) ? g : null;
}

// IPv6 is allowed ONLY if it is ordinary global unicast (2000::/3), not one of the ranges that
// embed or tunnel to other addresses (6to4, Teredo, NAT64, documentation), and any IPv4 mapped
// into it is itself public. Everything unparseable is refused.
function isPrivateIp(ip) {
  const v = net.isIP(ip);
  if (v === 4) return ipv4Private(ip);
  if (v !== 6) return true;
  const g = expandV6(ip);
  if (!g) return true;
  const mapped = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0xffff;
  if (mapped) return ipv4Private([g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join('.'));
  if ((g[0] & 0xe000) !== 0x2000) return true;           // not 2000::/3 (covers ::, ::1, fc00::/7, fe80::/10, fec0::/10, ff00::/8, 64:ff9b::, ::ffff:0:x)
  if (g[0] === 0x2002) return true;                        // 6to4
  if (g[0] === 0x2001 && (g[1] === 0 || g[1] === 0xdb8)) return true; // Teredo, documentation
  return false;
}

function validateUrl(raw) {
  let u;
  try { u = new URL(String(raw)); } catch (e) { throw new FetchRefused('bad_url', 'That is not a valid web address.'); }
  if (u.protocol !== 'https:') throw new FetchRefused('https_only', 'Only https:// addresses can be read.');
  if (u.username || u.password) throw new FetchRefused('credentials_in_url', 'Addresses with a username or password are refused.');
  if (u.port && u.port !== '443') throw new FetchRefused('port_refused', 'Only the standard https port is allowed.');
  const host = u.hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (net.isIP(host)) throw new FetchRefused('ip_literal', 'Raw IP addresses are refused. Use a normal website name.');
  if (!host.includes('.') || /\.(local|internal|localhost|lan|home|corp)$/i.test(host) || host.length > 253) throw new FetchRefused('host_refused', 'That host name is not allowed.');
  if (String(raw).length > 800) throw new FetchRefused('bad_url', 'That address is too long.');
  return u;
}

function defaultLookup(host) { return dns.promises.lookup(host, { all: true }); }

function defaultRequest(u, ip, family) {
  return new Promise(function (resolve, reject) {
    const req = https.request({
      host: u.hostname, servername: u.hostname, port: 443, path: u.pathname + u.search, method: 'GET', timeout: TIMEOUT_MS,
      headers: { 'User-Agent': 'HybridOctopusOS-Reader/1.0 (+user-requested single page read)', 'Accept': 'text/html,text/plain,application/json;q=0.9', 'Accept-Encoding': 'identity' },
      lookup: function (h, o, cb) { cb(null, ip, family); },
    }, function (res) {
      const chunks = []; let n = 0;
      res.on('data', function (c) { n += c.length; if (n > MAX_BYTES) { req.destroy(new FetchRefused('too_large', 'That page is larger than the 400 KB limit.')); return; } chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }); });
      res.on('error', reject);
    });
    req.on('timeout', function () { req.destroy(new FetchRefused('timeout', 'The page took too long to answer.')); });
    req.on('error', function (e) { reject(e instanceof FetchRefused ? e : new FetchRefused('unreachable', 'The page could not be reached.')); });
    req.end();
  });
}

async function resolveSafe(host, lookup) {
  let addrs;
  try { addrs = await lookup(host); } catch (e) { throw new FetchRefused('dns_failed', 'That website name could not be found.'); }
  if (!addrs || !addrs.length) throw new FetchRefused('dns_failed', 'That website name could not be found.');
  if (addrs.some(function (a) { return isPrivateIp(a.address); })) throw new FetchRefused('private_address', 'That address points to a private network and was refused.');
  return addrs[0];
}

function htmlToText(html) {
  return String(html)
    .replace(/<(script|style|noscript|svg|template|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t\f\v]+/g, ' ').replace(/\s*\n\s*/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function safeFetch(rawUrl, deps) {
  const lookup = (deps && deps.lookup) || defaultLookup;
  const request = (deps && deps.request) || defaultRequest;
  let u = validateUrl(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const addr = await resolveSafe(u.hostname, lookup);
    const res = await request(u, addr.address, addr.family);
    if ([301, 302, 303, 307, 308].indexOf(res.status) !== -1 && res.headers && res.headers.location) {
      if (hop === MAX_REDIRECTS) throw new FetchRefused('too_many_redirects', 'The page redirected too many times.');
      u = validateUrl(new URL(res.headers.location, u).toString());
      continue;
    }
    if (res.status < 200 || res.status >= 300) throw new FetchRefused('http_' + res.status, 'The page answered with an error (' + res.status + ').');
    const type = String((res.headers && res.headers['content-type']) || '').split(';')[0].trim();
    if (!OK_TYPES.test(type)) throw new FetchRefused('type_refused', 'Only readable text pages can be used (this was ' + (type || 'unknown') + ').');
    const raw = res.body;
    const text = /html|xml/i.test(type) ? htmlToText(raw.toString('utf8')) : raw.toString('utf8').trim();
    return { finalUrl: u.toString(), host: u.hostname, status: res.status, contentType: type, bytes: raw.length,
      sha256: crypto.createHash('sha256').update(raw).digest('hex'), text: text.slice(0, 60000) };
  }
  throw new FetchRefused('too_many_redirects', 'The page redirected too many times.');
}

// One signed JSON POST to a destination the operator configured. Same protections as the reader
// (https only, standard port, no IP literals, no private addresses, connection pinned to the address
// that passed the check), plus: redirects are never followed and the reply is read only up to 4 KB.
function defaultPost(u, ip, family, headers, body) {
  return new Promise(function (resolve, reject) {
    const req = https.request({
      host: u.hostname, servername: u.hostname, port: 443, path: u.pathname + u.search, method: 'POST', timeout: 8000,
      headers: Object.assign({}, headers, { 'Content-Length': Buffer.byteLength(body) }),
      lookup: function (h, o, cb) { cb(null, ip, family); },
    }, function (res) {
      const chunks = []; let n = 0;
      res.on('data', function (c) { n += c.length; if (n <= 4096) chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, body: Buffer.concat(chunks) }); });
      res.on('error', reject);
    });
    req.on('timeout', function () { req.destroy(new FetchRefused('timeout', 'The system took too long to answer.')); });
    req.on('error', function (e) { reject(e instanceof FetchRefused ? e : new FetchRefused('unreachable', 'The system could not be reached.')); });
    req.end(body);
  });
}
async function safePost(rawUrl, headers, body, deps) {
  const lookup = (deps && deps.lookup) || defaultLookup;
  const post = (deps && deps.post) || defaultPost;
  const u = validateUrl(rawUrl);
  const addr = await resolveSafe(u.hostname, lookup);
  return post(u, addr.address, addr.family, headers, body);
}

module.exports = { safePost, safeFetch, validateUrl, isPrivateIp, htmlToText, FetchRefused, MAX_BYTES };
