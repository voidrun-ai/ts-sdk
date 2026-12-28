import assert from 'node:assert/strict';
import test from 'node:test';

import { Configuration } from '../src/api-client/index.js';
import VRSandbox from '../src/Sandbox.js';

function makeSandbox(fetchApi: typeof fetch) {
  return new VRSandbox(
    {
      id: 'sb-1',
      name: 'dev',
      image: 'code',
      cpu: 1,
      memMB: 1024,
      diskMB: 10240,
      orgId: 'org-1',
      createdAt: new Date(),
      createdBy: 'u-1',
      status: 'running',
    },
    new Configuration({
      basePath: 'https://api.void-run.com/api',
      apiKey: 'vr_test',
      fetchApi,
    }),
  );
}

test('exposes image and diskMB and sends PATCH publish-ports', async () => {
  let seenUrl = '';
  let seenMethod = '';
  let seenBody = '';
  const sb = makeSandbox(async (input, init) => {
    seenUrl = String(input);
    seenMethod = init?.method ?? '';
    seenBody = String(init?.body ?? '');
    return new Response(JSON.stringify({ status: 'success' }), { status: 200 });
  });

  assert.equal(sb.image, 'code');
  assert.equal(sb.diskMB, 10240);

  await sb.updatePublishPorts([3000, 8080]);
  assert.equal(
    seenUrl,
    'https://api.void-run.com/api/sandboxes/sb-1/publish-ports',
  );
  assert.equal(seenMethod, 'PATCH');
  assert.deepEqual(JSON.parse(seenBody), { publishPorts: [3000, 8080] });
  assert.deepEqual(sb.publishPorts, [3000, 8080]);
  assert.deepEqual(sb.ports, [3000, 8080]);

  await sb.addPublishPort(9000);
  assert.deepEqual(JSON.parse(seenBody), { publishPorts: [3000, 8080, 9000] });
  assert.deepEqual(sb.publishPorts, [3000, 8080, 9000]);

  await sb.removePublishPort(8080);
  assert.deepEqual(JSON.parse(seenBody), { publishPorts: [3000, 9000] });
  assert.deepEqual(sb.publishPorts, [3000, 9000]);
  assert.deepEqual(sb.ports, [3000, 9000]);

  await sb.updatePublishPorts([]);
  assert.deepEqual(JSON.parse(seenBody), { publishPorts: [] });
  assert.deepEqual(sb.publishPorts, []);
  assert.deepEqual(sb.ports, []);
});

test('addPublishPort validates port range and skips duplicates', async () => {
  let calls = 0;
  const sb = makeSandbox(async () => {
    calls += 1;
    return new Response(JSON.stringify({ status: 'success' }), { status: 200 });
  });

  await assert.rejects(() => sb.addPublishPort(0), RangeError);
  await assert.rejects(() => sb.addPublishPort(70000), RangeError);
  await sb.addPublishPort(8080);
  await sb.addPublishPort(8080);
  assert.equal(calls, 1);
  assert.deepEqual(sb.publishPorts, [8080]);
});
