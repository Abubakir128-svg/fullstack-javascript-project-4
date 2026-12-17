import { access, mkdir, stat, writeFile, unlink, rmdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, resolve } from 'node:path';
import axios from 'axios';
import debug from 'debug';
import { pageBase, webURL } from './names.js';
import { makePlan } from './plan.js';

const log = debug('page-loader');
const maxBytes = 32 * 1024 * 1024;

async function download(url, isPage = false) {
  log('GET %s%s', url.origin, url.pathname);
  const response = await axios.get(url.href, {
    responseType: isPage ? 'text' : 'arraybuffer',
    transformResponse: [body => body],
    timeout: 15000,
    maxContentLength: maxBytes,
    maxRedirects: 5,
    beforeRedirect: (options) => {
      const dest = webURL(options.href);
      if (!isPage && dest.origin !== url.origin) {
        throw new Error('Resource redirected to another origin');
      }
    },
  });
  return { bytes: response.data, finalUrl: response.request?.res?.responseUrl || url.href };
}

// Keep only a few network requests in flight. All workers settle before cleanup.
async function processAssets(items, worker) {
  let index = 0;
  let failure;
  async function run() {
    while (!failure && index < items.length) {
      const item = items[index++];
      try {
        await worker(item);
      } catch (error) {
        failure ??= error;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(5, items.length) }, run));
  if (failure) throw failure;
}

export default async function pageLoader(address, output = process.cwd(), progress = () => {}) {
  const url = webURL(address);
  url.hash = '';
  const directory = resolve(output);
  if (!(await stat(directory)).isDirectory()) throw new Error('Output must be a directory');
  await access(directory, constants.W_OK);
  const stem = pageBase(url);
  const htmlPath = join(directory, stem + '.html');
  const folder = stem + '_files';
  const assetDir = join(directory, folder);
  const page = await download(url, true);
  const { html, assets } = makePlan(page.bytes, webURL(page.finalUrl), folder);
  const written = [];
  if (assets.length) await mkdir(assetDir);
  try {
    await processAssets(assets, async ({ url: source, file }) => {
      const { bytes } = await download(source);
      const destination = join(assetDir, file);
      await writeFile(destination, bytes, { flag: 'wx' });
      written.push(destination);
      progress({ done: written.length, total: assets.length, file });
    });
    await writeFile(htmlPath, html, { encoding: 'utf8', flag: 'wx' });
    log('Saved %s', htmlPath);
    return htmlPath;
  } catch (error) {
    // Remove only paths created by this invocation, preserving any other entries.
    await Promise.allSettled(written.map(file => unlink(file)));
    if (assets.length) await rmdir(assetDir).catch(e => log('cleanup: %s', e.code));
    throw error;
  }
}
