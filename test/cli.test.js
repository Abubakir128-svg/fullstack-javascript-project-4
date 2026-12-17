import test from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { load } from 'cheerio';

const cli = fileURLToPath(new URL('../bin/page-loader.js',import.meta.url));
const run = (...args) => promisify(execFile)(process.execPath,[cli,...args],{
  timeout: 20000, windowsHide: true, env: {...process.env, NO_PROXY:'127.0.0.1'},
});

test('CLI reports help and bad input using the correct exit status', async () => {
  const { stdout } = await run('--help');
  assert.match(stdout,/--output/);
  await assert.rejects(run('not-a-url'), e => e.code === 1 && /page-loader:/.test(e.stderr));
});

test('CLI fetches HTML from loopback, follows a redirect and resolves relative paths', async t => {
  const folder = await mkdtemp(join(tmpdir(),'loader-cli-'));
  t.after(() => rm(folder,{recursive:true,force:true}));
  const server = createServer((req,res) => {
    if (req.url === '/start') return res.writeHead(302,{Location:'/guide/'}).end();
    if (req.url === '/guide/') return res.writeHead(200,{'Content-Type':'text/html'}).end('<h1>Дом</h1><img src="pic.svg">');
    if (req.url === '/guide/pic.svg') return res.writeHead(200,{'Content-Type':'image/svg+xml'}).end('<svg/>');
    res.writeHead(404).end();
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const { stdout, stderr } = await run('-o',folder,base+'/start');
  assert.match(stdout,/Page was downloaded as/);
  assert.match(stderr,/\[1\/1\]/);
  const filename=(await readdir(folder)).find(file => file.endsWith('.html'));
  const $ = load(await readFile(join(folder,filename),'utf8'));
  assert.equal($('h1').text(),'Дом');
  assert.equal(await readFile(join(folder,$('img').attr('src')),'utf8'), '<svg/>');
  await assert.rejects(run('--output',folder,base+'/absent'), e => e.code===1 && /HTTP 404/.test(e.stderr));
});
