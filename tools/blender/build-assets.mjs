import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const [source, collection, output, ...options] = process.argv.slice(2);
if (!source || !collection || !output) {
  throw new Error('Usage: npm run assets:build -- <source.blend> <collection> <output.glb> [--draco] [--webp]');
}
const script = fileURLToPath(new URL('./export_assets.py', import.meta.url));
const result = spawnSync(process.env.BLENDER_EXE || 'blender', [
  '--background', '--factory-startup', '--disable-autoexec', path.resolve(source),
  '--python-exit-code', '1', '--python', script, '--', collection, path.resolve(output), ...options,
], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
