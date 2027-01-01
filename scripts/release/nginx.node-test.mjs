import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function config(file) {
  return readFileSync(new URL('../../' + file, import.meta.url), 'utf8').replace(/^\s*#.*$/gm, '');
}

test('standalone Nginx keeps Telegram Web embedding and serves security headers with both cache policies', () => {
  const snippet = '/etc/nginx/snippets/security-headers.conf';
  assert.ok(config('Dockerfile').includes('COPY security-headers.conf ' + snippet));

  const nginx = config('nginx.conf');
  const [server, ...locations] = nginx.split(/^\s*location\s+/m);
  const localHeaders = locations.filter((block) => block.includes('add_header '));
  assert.ok(localHeaders.some((block) => block.includes('no-cache, must-revalidate')));
  assert.ok(localHeaders.some((block) => block.includes('Cache-Control "public"')));
  for (const block of [server, ...localHeaders]) {
    assert.ok(block.includes('include ' + snippet + ';'), block);
  }

  const headers = config('security-headers.conf');
  for (const directive of [
    'X-Content-Type-Options "nosniff"',
    'Referrer-Policy "strict-origin-when-cross-origin"',
    'Strict-Transport-Security "max-age=31536000"',
    "Content-Security-Policy \"frame-ancestors 'self' https://web.telegram.org; object-src 'none'; base-uri 'self'\"",
  ]) {
    assert.ok(headers.includes('add_header ' + directive + ' always;'), directive);
  }
  assert.doesNotMatch(nginx + headers, /X-Frame-Options/i);
});
