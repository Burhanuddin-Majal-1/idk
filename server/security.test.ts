import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SlidingWindowRateLimiter,
  isValidOpenRouterKeyFormat,
  maskApiKey,
  safeEqualString,
} from './security';

test('SlidingWindowRateLimiter blocks requests over the window limit and recovers after expiry', () => {
  const limiter = new SlidingWindowRateLimiter(3, 10_000);
  assert.equal(limiter.check('user-1', 1000).allowed, true);
  assert.equal(limiter.check('user-1', 2000).allowed, true);
  assert.equal(limiter.check('user-1', 3000).allowed, true);
  const blocked = limiter.check('user-1', 4000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
  // Different user is independent
  assert.equal(limiter.check('user-2', 4000).allowed, true);
  // After window passes, user-1 is allowed again
  assert.equal(limiter.check('user-1', 12_500).allowed, true);
});

test('maskApiKey obscures middle secret characters', () => {
  assert.equal(maskApiKey('sk-or-v1-1234567890abcdef'), 'sk-or-v1••••••••cdef');
  assert.equal(maskApiKey(''), null);
});

test('isValidOpenRouterKeyFormat accepts valid sk-or keys and rejects junk', () => {
  assert.equal(isValidOpenRouterKeyFormat('sk-or-v1-abcdefghijklmnop1234'), true);
  assert.equal(isValidOpenRouterKeyFormat('sk-openai-123456789012345'), false);
  assert.equal(isValidOpenRouterKeyFormat('sk-or-short'), false);
});

test('safeEqualString compares equal and mismatched strings safely', () => {
  assert.equal(safeEqualString('secret123', 'secret123'), true);
  assert.equal(safeEqualString('secret123', 'secret124'), false);
  assert.equal(safeEqualString('short', 'longerstring'), false);
});
