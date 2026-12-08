// createSandbox forwards publishPorts in the wire shape, and VRSandbox exposes it.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  Configuration,
  type Sandbox as SandboxModel,
} from '../src/api-client/index.js';
import { normalizePublishPorts, VoidRun } from '../src/index.js';
import VRSandbox from '../src/Sandbox.js';

function makeFakeFetch(responseBody: unknown) {
  const calls: { url: string; body?: unknown }[] = [];
  const fetchApi = async (input: RequestInfo | URL, init?: RequestInit) => {
    let body: unknown;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    calls.push({ url: String(input), body });
    return new Response(JSON.stringify(responseBody), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  return { fetchApi, calls };
}

const sandboxModel = (overrides: Partial<SandboxModel> = {}): SandboxModel => ({
  id: '65fabc1234567890abcdef12',
  name: 'sb',
  cpu: 1,
  memMB: 1024,
  orgId: 'org1',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  createdBy: 'user1',
  status: 'running',
  ...overrides,
});

async function createWith(options: Parameters<VoidRun['createSandbox']>[0]) {
  const { fetchApi, calls } = makeFakeFetch({
    status: 'success',
    data: sandboxModel(),
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchApi as unknown as typeof globalThis.fetch;
  try {
    const vr = new VoidRun({
      apiKey: 'k',
      baseUrl: 'https://api.example.com/api',
    });
    await vr.createSandbox(options);
  } finally {
    globalThis.fetch = originalFetch;
  }
  const createCall = calls.find((c) => c.url.endsWith('/sandboxes'));
  assert.ok(createCall, 'expected a POST /sandboxes call');
  return createCall.body as Record<string, unknown>;
}

test('createSandbox sends publishPorts as ints', async () => {
  const body = await createWith({
    name: 'demo',
    cpu: 1,
    memMB: 1024,
    publishPorts: [8080, 3000],
  });
  assert.deepEqual(body.publishPorts, [8080, 3000]);
  assert.equal(body.ports, undefined);
});

test('createSandbox accepts legacy ports objects', async () => {
  const body = await createWith({
    name: 'demo',
    ports: [
      { protocol: 'http', port: 8080 },
      { protocol: 'tcp', port: 3000 },
    ],
  });
  assert.deepEqual(body.publishPorts, [8080, 3000]);
});

test('publishPorts wins over legacy ports', async () => {
  const body = await createWith({
    name: 'demo',
    publishPorts: [9000],
    ports: [{ port: 8080 }],
  });
  assert.deepEqual(body.publishPorts, [9000]);
});

test('VRSandbox exposes publishPorts and deprecated ports', () => {
  const config = new Configuration({
    basePath: 'https://api.example.com/api',
    apiKey: 'k',
  });
  const sandbox = new VRSandbox(
    sandboxModel({ publishPorts: [8080, 3000] }),
    config,
  );
  assert.deepEqual(sandbox.publishPorts, [8080, 3000]);
  assert.deepEqual(sandbox.ports, [8080, 3000]);
});

test('normalizePublishPorts dedupes and validates', () => {
  assert.deepEqual(normalizePublishPorts([3000, 8080, 3000]), [3000, 8080]);
  assert.equal(normalizePublishPorts(undefined), undefined);
  assert.throws(() => normalizePublishPorts([0]), RangeError);
  assert.throws(() => normalizePublishPorts([65536]), RangeError);
  assert.throws(
    () => normalizePublishPorts(['abc' as unknown as number]),
    TypeError,
  );
});
