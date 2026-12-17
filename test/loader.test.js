import test, { afterEach, beforeEach, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { load } from 'cheerio';
import nock from 'nock';
import pageLoader from '../src/index.js';

const site = 'https://school.test';
const url = site + '/lessons';
let dir;
before(() => nock.disableNetConnect());
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'loader-test-')); });
afterEach(async () => {
  const pending = nock.pendingMocks();
  nock.cleanAll();
  await rm(dir, { recursive: true, force: true });
  assert.deepEqual(pending, []);
});
after(() => nock.enableNetConnect());

test('HTML plus CSS, JS and binary images with local links', async () => {
  const png = Buffer.from([137,80,78,71,13,10,26,10,0,254,123]);
  nock(site)
    .get('/lessons').reply(200, '<!doctype html><link rel="stylesheet" href="/main.css"><h1>Занятие</h1><img src="/logo.png"><script src="https://school.test/code.js"></script><img src="logo.png"><img src="https://other.test/logo.png"><a href="/news">Новости</a>')
    .get('/main.css').reply(200, 'h1{color:teal}')
    .get('/logo.png').reply(200, png, { 'Content-Type':'image/png' })
    .get('/code.js').reply(200, 'console.log("done")');
  const events = [];
  const path = await pageLoader(url, dir, event => events.push(event));
  assert.equal(path, join(dir, 'school-test-lessons.html'));
  const $ = load(await readFile(path, 'utf8'));
  assert.equal($('h1').text(), 'Занятие');
  assert.equal($('link').attr('href'), 'school-test-lessons_files/school-test-main.css');
  assert.equal($('script').attr('src'), 'school-test-lessons_files/school-test-code.js');
  const img = $('img').first().attr('src');
  assert.equal(img, $('img').eq(1).attr('src'));
  assert.deepEqual(await readFile(join(dir,img)), png);
  assert.equal($('img').eq(2).attr('src'), 'https://other.test/logo.png');
  assert.equal($('a').attr('href'), '/news');
  assert.deepEqual(events.map(e => e.done), [1,2,3]);
  assert.ok(events.every(e => e.total === 3));
});

test('one request for different SVG fragments, separate files for each query', async () => {
  nock(site).get('/lessons').reply(200, '<base href="/img/"><img src="a.svg?v=2#dark"><img src="a.svg?v=2#light"><img src="a.svg?v=3"><a href="info">Help</a>')
    .get('/img/a.svg?v=2').reply(200,'<svg/>')
    .get('/img/a.svg?v=3').reply(200,'<svg/>');
  const $ = load(await readFile(await pageLoader(url, dir),'utf8'));
  const [a,b,c] = $('img').map((_,el) => $(el).attr('src')).get();
  assert.ok(a.endsWith('#dark'));
  assert.ok(b.endsWith('#light'));
  assert.equal(a.split('#')[0], b.split('#')[0]);
  assert.notEqual(a.split('#')[0], c);
  assert.equal($('base[href]').length, 0);
  assert.equal($('a').attr('href'), site+'/img/info');
});

test('data URLs, anchors and inline script stay in the document', async () => {
  nock(site).get('/lessons').reply(200,'<img src="data:image/png;base64,AA=="><a href="#intro">go</a><script>1+2</script>');
  const $ = load(await readFile(await pageLoader(url,dir),'utf8'));
  assert.equal($('img').attr('src'),'data:image/png;base64,AA==');
  assert.equal($('script').text(),'1+2');
  assert.deepEqual(await readdir(dir), ['school-test-lessons.html']);
});

test('404 leaves no empty page', async () => {
  nock(site).get('/lessons').reply(404);
  await assert.rejects(pageLoader(url,dir), /404/);
  assert.deepEqual(await readdir(dir),[]);
});

test('failed resource cleans up after other in-flight downloads', async () => {
  nock(site).get('/lessons').reply(200,'<img src="/late"><img src="/bad">')
    .get('/late').delay(40).reply(200,'late')
    .get('/bad').reply(500);
  await assert.rejects(pageLoader(url,dir), /500/);
  assert.deepEqual(await readdir(dir), []);
});

test('does not replace an existing document', async () => {
  const original = join(dir,'school-test-lessons.html');
  await writeFile(original,'original');
  nock(site).get('/lessons').reply(200, '<img src="/photo">').get('/photo').reply(200,'img');
  await assert.rejects(pageLoader(url,dir), { code: 'EEXIST' });
  assert.equal(await readFile(original,'utf8'),'original');
  assert.deepEqual(await readdir(dir), ['school-test-lessons.html']);
});

test('missing directory is diagnosed before any network call', async () => {
  await assert.rejects(pageLoader(url,join(dir,'absent')), {code:'ENOENT'});
});
