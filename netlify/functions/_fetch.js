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

function isPrivateIp(ip) {
  const v = net.isIP(ip);
  if (v === 4) return ipv4Private(ip);
  if (v === 6) {
    const s = ip.toLowerCase();
    const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return ipv4Private(mapped[1]);
    if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(s)) return true;
    return s === '::' || s === '::1' || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || /^ff/.test(s) || /^2001:0?db8/.test(s) || /^64:ff9b/.test(s) || /^(0{0,4}:){2,}/.test(s) && s.split(':').slice(0, 5).every(function (x) { return !x || /^0+$/.test(x); });
  }
  return true;
}

function validateUrl(raw) {
  let u;
  try { u = new URL(String(raw)); } catch (e) { throw new FetchRefused('bad_url', 'That is not a valid web address.'); }
  if (u.protocol !== 'https:') throw new FetchRefused('https_only', 'Only https:// addresses can be read.');
  if (u.username || u.password) throw new FetchRefused('credentials_in_url', 'Addresses with a username or password are refused.');
  if (u.port && u.port !== '443') throw new FetchRefused('port_refused', 'Only the standard https port is allowed.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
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

module.exports = { safeFetch, validateUrl, isPrivateIp, htmlToText, FetchRefused, MAX_BYTES };
