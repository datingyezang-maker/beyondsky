import * as THREE from './vendor/three.module.js';

// Original silhouette: short limbs, layered crossed-collar robe, cloud cuffs and jade pendant.
export function createOrientalCharacter(a = {}) {
  const root = new THREE.Group();
  const material = c => new THREE.MeshLambertMaterial({ color: c });
  const cloth = material(a.outfit || '#71958b'), skin = material(a.skin || '#f7d6bd'), hair = material(a.hair || '#464445');
  const ivory = material('#eee5cf'), jade = material('#81b4a4'), ink = material('#4e5155'), rouge = material('#d7a19a'), soles = material('#64605c');
  function piece(group, mat, x, y, z, w, h, d, name) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; if (name) m.name = name; group.add(m); return m; }
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(s * .17, .55, 0); root.add(leg); legs.push(leg);
    piece(leg, ivory, 0, -.2, 0, .21, .4, .26); piece(leg, soles, 0, -.46, .05, .25, .13, .38);
    const arm = new THREE.Group(); arm.position.set(s * .36, 1.3, 0); root.add(arm); arms.push(arm);
    piece(arm, cloth, s * .045, -.18, 0, .29, .36, .37, 'wide-sleeve');
    piece(arm, cloth, s * .08, -.36, 0, .35, .2, .43);
    piece(arm, ivory, s * .08, -.44, .015, .36, .055, .44, 'cloud-cuff');
    piece(arm, skin, s * .08, -.51, .04, .14, .1, .17);
    for (let i = 0; i < 3; i++) piece(arm, jade, s * (.03 + i * .065), -.36 + (i % 2) * .045, .224, .07, .04, .012);
  }
  for (const [y, w, h, d] of [[.53, .84, .18, .5], [.72, .77, .22, .46], [.94, .69, .23, .42], [1.21, .62, .33, .37]]) piece(root, cloth, 0, y, 0, w, h, d, 'robe-layer');
  piece(root, ivory, 0, .45, 0, .85, .055, .51);
  // Pixel stepped crossing collar and sash, without a rectangular shirt silhouette.
  for (let i = 0; i < 5; i++) piece(root, ivory, -.21 + i * .071, 1.4 - i * .067, .2, .1, .07, .025);
  for (let i = 0; i < 3; i++) piece(root, ivory, .21 - i * .07, 1.4 - i * .067, .205, .1, .07, .025);
  piece(root, jade, 0, .96, .01, .71, .075, .44, 'jade-sash');
  piece(root, ivory, .18, .83, .255, .018, .24, .018);
  piece(root, jade, .18, .7, .27, .11, .11, .035, 'cloud-jade');
  piece(root, ivory, .18, .7, .292, .035, .035, .012);
  for (let i = 0; i < 3; i++) piece(root, jade, .145 + i * .035, .56 - i % 2 * .025, .26, .017, .14, .017);
  const head = new THREE.Group(); head.position.set(0, 1.8, 0); root.add(head);
  // Stepped oval face instead of the uniform cube used in many voxel avatars.
  piece(head, skin, 0, .03, 0, .62, .48, .45, 'face-center'); piece(head, skin, 0, -.22, .01, .46, .12, .41);
  piece(head, skin, 0, .3, -.01, .5, .1, .43); piece(head, skin, 0, -.3, .01, .29, .06, .35);
  for (const s of [-1, 1]) { piece(head, skin, s * .33, -.01, 0, .07, .13, .15); piece(head, ink, s * .13, .015, .237, .035, .075, .013); piece(head, rouge, s * .22, -.08, .236, .08, .025, .014); }
  piece(head, rouge, 0, -.17, .237, .045, .018, .015);
  piece(head, hair, 0, .31, -.03, .59, .13, .5); piece(head, hair, 0, .22, -.24, .64, .22, .1);
  for (let i = 0; i < 4; i++) piece(head, hair, -.25 + i * .09, .21 - i * .045, .24, .095, .13, .045);
  if (a.style === 'short') piece(head, hair, .27, .09, -.02, .1, .27, .4);
  else for (const s of [-1, 1]) { piece(head, hair, s * .285, -.02, -.13, .1, .43, .31); if (a.style === 'long') { piece(head, hair, s * .255, -.4, -.2, .11, .4, .19); piece(head, hair, s * .24, -.65, -.2, .09, .15, .16); } }
  const bun = piece(head, hair, 0, .46, -.13, .28, .18, .25, 'cloud-bun');
  piece(head, hair, 0, .56, -.13, .19, .07, .2); piece(head, jade, 0, .46, .015, .3, .045, .035); piece(head, ivory, .03, .52, -.1, .48, .025, .025, 'jade-hairpin');
  if (a.accessory === 'flower') { for (const [x, y] of [[-.06, 0], [.06, 0], [0, -.06], [0, .06]]) piece(head, rouge, .25 + x, .31 + y, .19, .07, .07, .035); piece(head, ivory, .25, .31, .215, .04, .04, .02); }
  if (a.accessory === 'glasses') { for (const s of [-1, 1]) { for (const y of [-.04, .08]) piece(head, ink, s * .13, y, .265, .18, .018, .018); for (const x of [s * .13 - .09, s * .13 + .09]) piece(head, ink, x, .02, .265, .018, .12, .018); } piece(head, ink, 0, .03, .265, .08, .018, .018); }
  root.userData = { arms, legs, head, bun, appearance: JSON.stringify(a), design: 'cloud-robed-traveler-v1' };
  return root;
}
