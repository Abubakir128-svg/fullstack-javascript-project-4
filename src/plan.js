import { load } from 'cheerio';
import { assetName, webURL } from './names.js';

export function makePlan(source, page, folder) {
  const $ = load(source);
  const items = new Map();
  const used = new Set();
  const baseTag = $('base[href]').first();
  let base = page;
  if (baseTag.length) {
    try { base = webURL(baseTag.attr('href'), page); } catch { /* use the document URL */ }
    $('base[href]').removeAttr('href');
    // Without the original base URL, keep ordinary links pointing to the site.
    $('a[href], area[href], form[action]').each((_, el) => {
      const key = el.name === 'form' ? 'action' : 'href';
      const text = $(el).attr(key);
      if (text.startsWith('#')) return;
      try { $(el).attr(key, webURL(text, base).href); } catch { /* local or non-web link */ }
    });
  }
  $('img[src], link[href], script[src]').each((_, element) => {
    const attr = element.name === 'link' ? 'href' : 'src';
    const value = $(element).attr(attr).trim();
    if (!value || value.startsWith('#')) return;
    let url;
    try {
      url = webURL(value, base);
    } catch {
      return;
    }
    if (url.origin !== page.origin) {
      if (baseTag.length || value.startsWith('//')) $(element).attr(attr, url.href);
      return;
    }
    const fragment = url.hash;
    url.hash = '';
    if (!items.has(url.href)) {
      items.set(url.href, { url, file: assetName(url, used) });
    }
    const item = items.get(url.href);
    $(element).attr(attr, folder + '/' + item.file + fragment);
  });
  return { html: $.html(), assets: [...items.values()] };
}
