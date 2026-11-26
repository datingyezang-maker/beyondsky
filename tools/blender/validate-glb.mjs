import { readFile } from 'node:fs/promises';

if (process.argv.length < 3) throw new Error('Usage: npm run assets:validate -- <model.glb>');

for (const file of process.argv.slice(2)) {
  const bytes = await readFile(file);
  if (bytes.length < 20 || bytes.toString('ascii', 0, 4) !== 'glTF'
      || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) {
    throw new Error(file + ': invalid GLB header');
  }
  const jsonEnd = 20 + bytes.readUInt32LE(12);
  if (jsonEnd > bytes.length || bytes.toString('ascii', 16, 20) !== 'JSON') {
    throw new Error(file + ': invalid JSON chunk');
  }
  const model = JSON.parse(bytes.toString('utf8', 20, jsonEnd));
  let triangles = 0;
  for (const mesh of model.meshes ?? []) {
    for (const primitive of mesh.primitives) {
      const positions = model.accessors?.[primitive.attributes.POSITION];
      const indices = model.accessors?.[primitive.indices];
      if ((primitive.mode ?? 4) === 4 && positions?.type === 'VEC3') {
        triangles += Math.floor((indices?.count ?? positions.count) / 3);
      }
    }
  }
  if (!triangles) throw new Error(file + ': no triangle mesh');
  console.log(JSON.stringify({ file, bytes: bytes.length, meshes: model.meshes.length, triangles,
    materials: model.materials?.length ?? 0, skins: model.skins?.length ?? 0,
    animations: model.animations?.length ?? 0 }));
}
