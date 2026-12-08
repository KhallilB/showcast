import assert from 'node:assert/strict';
import test from 'node:test';
import { stripFrameBlockingHeaders } from '../../src/index.ts';

test('stripFrameBlockingHeaders removes CSP and X-Frame-Options case-insensitively', () => {
  const cleaned = stripFrameBlockingHeaders({
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'",
    'content-security-policy-report-only': "default-src 'self'",
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
  });

  assert.deepEqual(cleaned, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
});
