import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import path from 'node:path';

test('all 3D module dependencies are available locally, without a CDN', async () => {
  const seen = new Set();
  async function visit(file) {
    if (seen.has(file)) return;
    seen.add(file); await access(file);
    const code = (await readFile(file, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const match of code.matchAll(/^\s*(?:import\s+(?:[^;]*?\bfrom\s+)?|export\s+(?:\*|\{[^}]*\})\s*from\s*)['"]([^'"]+)['"]/gm)) {
      const name = match[1];
      assert.ok(name.startsWith('.'), `unresolved browser import ${name} in ${file}`);
      await visit(path.resolve(path.dirname(file), name));
    }
  }
  await visit(path.resolve('public/world3d.js'));
  assert.ok(seen.size >= 7);
  const html = await readFile('public/play.html', 'utf8');
  assert.doesNotMatch(html, /type="importmap"/);
  assert.match(html, /voxel.css/);
});

test('the main-world limestone model is served and fits the bridge deck', async () => {
  const { createApp } = await import('../server.mjs');
  const { once } = await import('node:events');
  const { Box3, Vector3 } = await import('../public/vendor/three.module.js');
  const { GLTFLoader } = await import('../public/vendor/addons/loaders/GLTFLoader.js');
  const server = createApp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/assets/models/limestone-bridge.glb`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'model/gltf-binary');
    const { scene } = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
    const bounds = new Box3().setFromObject(scene);
    const size = bounds.getSize(new Vector3());
    assert.ok(size.x > 13 && size.x <= 13.2, 'span fits the deck');
    assert.ok(size.z > 5 && size.z <= 5.2, 'width fits the deck');
    assert.ok(bounds.min.y < -.3 && bounds.max.y < 1.18, 'masonry reaches below water without crossing the deck crest');
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
