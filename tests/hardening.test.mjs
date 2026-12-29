import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import worker, { compact } from '../cf/worker.js';
const require = createRequire(import.meta.url);
const vercel = require('../api/prices.js');
const item = (overrides = {}) => ({
  images: { primary: { medium: { url: 'https://m.media-amazon.com/test.jpg' } } },
  offersV2: { listings: [{ isBuyBoxWinner: true, price: { money: { amount: 10.5, currency: 'USD', displayAmount: '<img onerror=bad>' } } }] },
  ...overrides
});
test('price projection does not forward untrusted upstream markup, for both hosts', () => {
  for (const project of [compact, vercel._test.compact]) {
    const value = project(item());
    assert.equal(value.display, '$10.50');
    assert.equal(value.image, 'https://m.media-amazon.com/test.jpg');
    assert.equal(project(item({ images: { primary: { medium: { url: 'https://example.invalid/track' } } } })).image, null);
    assert.equal(project(item({ offersV2: { listings: [{price:{money:{amount:'10.5',currency:'USD'}}}] } })).availability, 'UNAVAILABLE');
  }
});
test('Worker enforces HTTP methods, exposes safe headers and does not need live credentials', async () => {
  const get = await worker.fetch(new Request('https://example.test/api/prices'), {}, {});
  assert.equal(get.status, 503);
  assert.equal(get.headers.get('Cache-Control'), 'no-store');
  assert.equal(get.headers.get('X-Content-Type-Options'), 'nosniff');
  const head = await worker.fetch(new Request('https://example.test/api/prices/', {method:'HEAD'}), {}, {});
  assert.equal(head.status, 503);
  assert.equal(await head.text(), '');
  const post = await worker.fetch(new Request('https://example.test/api/prices/', {method:'POST'}), {}, {});
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('Allow'), 'GET, HEAD');
});
test('generated static asset headers and Vercel policy match', () => {
  const headers = readFileSync(new URL('../site/_headers', import.meta.url), 'utf8');
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  for (const h of config.headers[0].headers) assert.ok(headers.includes(h.key + ': ' + h.value), h.key);
  assert.ok(headers.includes('Cache-Control: public, max-age=31536000, immutable'));
});
