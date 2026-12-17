import test from 'node:test';
import assert from 'node:assert/strict';
import { assetName, pageBase, webURL } from '../src/names.js';

test('URL and path become portable file stems', () => {
  assert.equal(pageBase(webURL('https://ru.hexlet.io/courses/')), 'ru-hexlet-io-courses');
  assert.equal(pageBase(webURL('https://example.test/')), 'example-test');
  assert.equal(pageBase(webURL('https://example.test/#intro')), 'example-test');
  assert.match(pageBase(webURL('http://127.0.0.1:8080/a%20b')), /^127-0-0-1-8080-a-20b$/);
  assert.ok(pageBase(webURL('https://example.test/'+'x'.repeat(500))).length <= 128);
});

test('rejects unsupported schemes and embedded credentials', () => {
  for (const uri of ['file:///tmp/x','data:text/html,test','not a URL','https://someone@example.test/']) {
    assert.throws(() => webURL(uri));
  }
});

test('resource filenames preserve extensions and avoid collisions', () => {
  const used = new Set();
  const file = (s) => assetName(webURL(s, 'https://code.test'), used);
  assert.equal(file('/img/demo.png'), 'code-test-img-demo.png');
  assert.match(file('/img-demo.png'), /^code-test-img-demo-[0-9a-f]{12}\.png$/);
  assert.equal(file('/about'), 'code-test-about.html');
  assert.notEqual(file('/style.css?v=1'), file('/style.css?v=2'));
  assert.ok(!file('/%2e%2e/a?private=123').includes('private'));
});
