export const animalCoats = {
  fox: { fur: '#b9673d', cream: '#ead6ad', ear: '#703f34', lining: '#ac7764' },
  rabbit: { fur: '#c8b7a4', cream: '#eee1cc', ear: '#a59280', lining: '#b9878b' },
};

export const overgrownSpecies = ['raccoon', 'hedgehog'];

export function normalizeAvatarSpecies(value) {
  return typeof value === 'string' && (overgrownSpecies.includes(value) || Object.hasOwn(animalCoats, value)) ? value : 'human';
}

export function addAnimalHead(piece, head, species, coat, color) {
  const fox = species === 'fox';
  const fur = color(coat.fur), cheek = color(coat.cream), ear = color(coat.ear);
  const inner = color(coat.lining), ink = color('#382b29');
  const model = (tint, x, y, z, w, h, d, shape = 'oval', tilt = 0) =>
    piece(head, tint, x, y, z, w, h, d, shape, tilt);
  model(fur, 0, .018, -.016, fox ? .91 : .82, .74, .68);
  for (const side of [-1, 1]) {
    model(cheek, side * .25, -.122, .212, .38, .246, .31, 'oval', side * -.25);
    model(ink, side * .189, .014, .296, .084, .096, .051, 'oval', side * -.14);
    model(cheek, side * .178, .039, .319, .025, .024, .014);
    const x = side * (fox ? .29 : .192);
    const y = fox ? .37 : .52;
    const h = fox ? .51 : .76;
    const shape = fox ? 'ear' : 'oval';
    model(ear, x, y, -.06, fox ? .38 : .23, h, .20, shape, -side * .26);
    model(inner, x, y - .03, .024, fox ? .21 : .108, h * .70, .052, shape, -side * .26);
  }
  model(cheek, 0, -.145, fox ? .325 : .285, fox ? .42 : .34, .216, fox ? .45 : .25);
  model(ink, 0, -.105, fox ? .53 : .413, fox ? .135 : .08, .073, .068);
}
