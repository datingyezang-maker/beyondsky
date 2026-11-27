import { readFile } from 'node:fs/promises';

const animationOption = '--require-animation=';
const options = process.argv.slice(2);
const required = options.filter(value => value.startsWith(animationOption)).map(value => value.slice(animationOption.length));
const files = options.filter(value => !value.startsWith(animationOption));
if (!files.length || required.some(name => !name)) {
  throw new Error('Usage: npm run assets:validate -- <model.glb> [--require-animation=Name]');
}

for (const file of files) {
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
  if (required.length) {
    const skinned = model.nodes?.filter(node => node.skin !== undefined) ?? [];
    if (!skinned.length) throw new Error(file + ': no skinned mesh nodes');
    for (const node of skinned) {
      const skin = model.skins?.[node.skin];
      const primitives = model.meshes?.[node.mesh]?.primitives;
      if (!skin?.joints?.length || !primitives?.length || primitives.some(({attributes}) =>
        attributes.JOINTS_0 === undefined || attributes.WEIGHTS_0 === undefined)) {
        throw new Error(file + ': invalid skin binding for ' + node.name);
      }
    }
    for (const name of required) {
      if (!model.animations?.some(animation => animation.name === name && animation.channels?.length)) {
        throw new Error(file + ': missing animation ' + name);
      }
    }
  }
  console.log(JSON.stringify({ file, bytes: bytes.length, meshes: model.meshes.length, triangles,
    materials: model.materials?.length ?? 0, skins: model.skins?.length ?? 0,
    animations: model.animations?.length ?? 0 }));
}
