export const landForms = {
  cat:      { body: [.37, .42, .72], leg: .33, head: .31, ear: .14, muzzle: .09, tail: .58 },
  dog:      { body: [.49, .53, .92], leg: .40, head: .35, ear: .24, muzzle: .22, tail: .45 },
  rabbit:   { body: [.35, .38, .54], leg: .20, head: .26, ear: .32, muzzle: .07, tail: .15 },
  deer:     { body: [.61, .78, 1.25], leg: .82, head: .35, ear: .25, muzzle: .19, tail: .22 },
  squirrel: { body: [.27, .33, .48], leg: .17, head: .23, ear: .12, muzzle: .07, tail: .53 },
  frog:     { body: [.36, .22, .36], leg: .08, head: .29, ear: 0, muzzle: .04, tail: 0 },
};

export function drawLandAnimal(entity, base, accent, time, part) {
  const form = landForms[entity.type];
  const [width, depth, length] = form.body;
  const resting = entity.state === 'sleep';
  const leg = resting ? form.leg * .25 : form.leg;
  const bodyY = leg + depth * .29;
  const breathe = 1 + .033 * Math.sin(time * 2.4 + entity.seed);
  const nod = entity.state === 'eat' ? -.15 + Math.sin(time * 12) * .045
    : entity.state === 'interact' ? .055 * Math.sin(time * 8) : 0;
  const deer = entity.type === 'deer', dog = entity.type === 'dog', frog = entity.type === 'frog';
  const headY = bodyY + depth * (resting ? .1 : deer ? .62 : .36) + nod;
  const headZ = length * .43;
  part(base, 0, bodyY, -.035, width, depth * breathe, length);
  part(accent, 0, bodyY - depth * .17, length * .16, width * .82, depth * .63, length * .62);
  if (deer) part(base, 0, bodyY + .19, length * .35, .29, .66, .39);
  part(base, 0, headY, headZ, form.head, form.head * .92, form.head);
  part(accent, 0, headY - form.head * .18, headZ + form.head * .35,
    form.head * .69, form.head * .46, form.muzzle + .10);
  if (!frog) part('#302a28', 0, headY - form.head * .09, headZ + form.head * .35 + form.muzzle * .52 + .046,
    form.head * .27, form.head * .16, .061);

  for (const side of [-1, 1]) {
    const eyeY = headY + form.head * (frog ? .38 : .14);
    const eyeZ = headZ + form.head * .34;
    if (frog) part(accent, side * form.head * .30, eyeY, eyeZ - .028, .09, .092, .10);
    part('#302a28', side * form.head * .29, eyeY, eyeZ, .043, resting ? .012 : .045, .045);
    if (!frog) {
      const earY = headY + form.head * (dog ? .09 : .37) + (dog ? 0 : form.ear * .29);
      part(base, side * form.head * .38, earY, headZ - .027,
        dog ? .105 : .086, form.ear, dog ? .15 : .074, side * (dog ? -.24 : -.27));
      if (!dog) part('#c99884', side * form.head * .38, earY, headZ + .007,
        .047, form.ear * .71, .039, side * -.27);
      if (deer) {
        part('#80684b', side * .071, headY + .31, headZ - .058, .05, .39, .064, side * -.24);
        part('#80684b', side * .14, headY + .39, headZ - .035, .043, .21, .052, side * -.56);
      }
    }
    for (const end of [-1, 1]) {
      const stride = entity.stride ? Math.sin(entity.stride * 9 + (side === end ? 0 : Math.PI)) : 0;
      part(base, side * width * .33, leg * .44 + Math.max(0, stride) * leg * .15,
        end * length * .29 + stride * leg * .55, width * (frog ? .47 : .29), leg * 1.04, width * .39,
        0, 0, stride * .39);
    }
  }
  if (!form.tail) return;
  const bushy = entity.type === 'squirrel';
  const sway = Math.sin(time * 3.6 + entity.seed) * (resting ? .035 : .17);
  part(base, sway * form.tail, bodyY + (bushy ? .17 : .02), -length * .46 - form.tail * .13,
    bushy ? .25 : form.tail < .24 ? .12 : .102, bushy ? .49 : .13, form.tail,
    .10, sway * 2, bushy ? -.71 : -.30);
}
