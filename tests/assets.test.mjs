import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import path from 'node:path';

test('all 3D module dependencies are available locally, without a CDN', async () => {
  const seen = new Set();
  async function visit(file) {
    if (seen.has(file)) return;
    seen.add(file); await access(file);
    const code = (await readFile(file, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of code.matchAll(/(?:from\s*|import\s*)['"]([^'"]+)['"]/g)) {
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
