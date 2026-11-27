import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
const base = path.resolve('node_modules/three');
const dest = path.resolve('public/vendor');
await mkdir(dest, { recursive: true });
const engine = await readFile(path.join(base, 'build', 'three.module.min.js'), 'utf8');
await writeFile(path.join(dest, 'three.module.js'), engine.replaceAll('./three.core.min.js', './three.core.js'));
await copyFile(path.join(base, 'build', 'three.core.min.js'), path.join(dest, 'three.core.js'));
await copyFile(path.join(base, 'LICENSE'), path.join(dest, 'THREE-LICENSE.txt'));
const visited = new Set();
async function collect(relative) {
  if (visited.has(relative)) return;
  visited.add(relative);
  const input = path.join(base, 'examples/jsm', relative), output = path.join(dest, 'addons', relative);
  const source = await readFile(input, 'utf8');
  const threeImport = path.relative(path.dirname(output), path.join(dest, 'three.module.js')).split(path.sep).join('/');
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, source.replace(/(from\s*|import\s*)['"]three['"]/g, `$1'${threeImport}'`));
  for (const match of source.matchAll(/(?:from\s*|import\s*)['"]([^'"]+)['"]/g)) if (match[1].startsWith('.')) await collect(path.normalize(path.join(path.dirname(relative), match[1])));
}
for (const name of ['controls/OrbitControls.js', 'geometries/RoundedBoxGeometry.js', 'loaders/GLTFLoader.js', 'loaders/DRACOLoader.js', 'utils/SkeletonUtils.js']) await collect(name);
const draco = path.join(dest, 'draco');
await mkdir(draco, { recursive: true });
for (const file of ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js']) {
  await copyFile(path.join(base, 'examples/jsm/libs/draco/gltf', file), path.join(draco, file));
}
await copyFile(new URL('../tools/blender/DRACO-LICENSE.txt', import.meta.url), path.join(draco, 'LICENSE.txt'));
console.log(`3D resources ready (${visited.size} local modules).`);

