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

  await sb.updatePublishPorts([]);
  assert.deepEqual(JSON.parse(seenBody), { publishPorts: [] });
});
