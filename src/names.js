import { createHash } from 'node:crypto';
import { extname } from 'node:path/posix';

export function webURL(address, base) {
  const url = new URL(address, base);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new TypeError('Expected an HTTP(S) URL without embedded credentials');
  }
  return url;
}

function digest(text) {
  return createHash('sha256').update(text).digest('hex').slice(0, 12);
}

function slug(text) {
  const name = text.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'page';
  const shortened = name.length > 128 ? name.slice(0, 105) + '-' + digest(text) : name;
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(shortened) ? 'page-' + shortened : shortened;
}

export function pageBase(url) {
  return slug(url.host + url.pathname) + (url.search ? '-' + digest(url.search) : '');
}

export function assetName(url, used) {
  const fileExt = extname(url.pathname);
  const known = /^\.[A-Za-z0-9]{1,14}$/.test(fileExt);
  const ext = known ? fileExt : '.html';
  const path = known ? url.pathname.slice(0, -fileExt.length) : url.pathname;
  const base = slug(url.host + path);
  let name = base + ext;
  if (used.has(name.toLowerCase()) || url.search) name = base + '-' + digest(url.href) + ext;
  for (let n = 2; used.has(name.toLowerCase()); n += 1) {
    name = base + '-' + digest(url.href) + '-' + n + ext;
  }
  used.add(name.toLowerCase());
  return name;
}
