// nodeApiBaseURL builds {handle}-{domain} URLs but must leave IP hosts intact.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  apiBaseDomainFromHost,
  isIpLiteral,
  nodeApiBaseURL,
} from '../src/index.js';

test('returns fleet base URL unchanged without rewriting node handle', () => {
  assert.equal(
    nodeApiBaseURL('https://dev-ee-api.vrsbx.icu/api', 't3qk5hhvhg'),
    'https://dev-ee-api.vrsbx.icu/api',
  );
  assert.equal(
    nodeApiBaseURL('https://api.void-run.com/api/', 't3qk5hhvhg'),
    'https://api.void-run.com/api',
  );
});

test('reuses an existing handle prefix domain', () => {
  assert.equal(
    apiBaseDomainFromHost('abcd123456-api.dcdeploy.in'),
    'api.dcdeploy.in',
  );
});

test('returns base unchanged when no nodeId', () => {
  assert.equal(
    nodeApiBaseURL('https://api.dcdeploy.in/api', ''),
    'https://api.dcdeploy.in/api',
  );
  assert.equal(
    nodeApiBaseURL('https://api.dcdeploy.in/api', undefined),
    'https://api.dcdeploy.in/api',
  );
});

test('does not mangle bare IPv4 hosts', () => {
  assert.equal(
    nodeApiBaseURL('https://100.99.126.58:44945/api', 's1zxgloyua'),
    'https://100.99.126.58:44945/api',
  );
});

test('does not mangle IPv6 literal hosts', () => {
  assert.equal(
    nodeApiBaseURL('https://[2001:db8::1]:8443/api', 's1zxgloyua'),
    'https://[2001:db8::1]:8443/api',
  );
});

test('isIpLiteral classifies hosts', () => {
  assert.equal(isIpLiteral('100.99.126.58'), true);
  assert.equal(isIpLiteral('[2001:db8::1]'), true);
  assert.equal(isIpLiteral('api.dcdeploy.in'), false);
});
