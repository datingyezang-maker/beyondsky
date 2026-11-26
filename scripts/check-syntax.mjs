import { spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import path from 'node:path';

async function checkDirectory(directory, recursive) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory() && recursive) await checkDirectory(file, true);
    if (!entry.isFile() || !/\.(?:mjs|js)$/.test(entry.name)) continue;
    const result = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exitCode = 1;
  }
}

for (const directory of ['.', 'public', 'scripts', 'tests']) await checkDirectory(directory, false);
await checkDirectory('tools/blender', true);
