import { animalCoats, normalizeAvatarSpecies } from './animal-resident.js';

// Input colors and label are sanitized by the caller or persisted account data.
function animalFace(species, coat) {
  const ears = species === 'fox'
    ? `<path fill="${coat.ear}" d="M20 36 17 10 39 28M45 28 68 10 65 36"/><path fill="${coat.lining}" d="M23 30 21 17 33 27M51 27 64 17 61 30"/>`
    : `<ellipse fill="${coat.fur}" cx="29" cy="19" rx="7" ry="17" transform="rotate(-11 29 19)"/><ellipse fill="${coat.fur}" cx="54" cy="19" rx="7" ry="17" transform="rotate(11 54 19)"/><ellipse fill="${coat.lining}" cx="29" cy="18" rx="3" ry="12" transform="rotate(-11 29 18)"/><ellipse fill="${coat.lining}" cx="54" cy="18" rx="3" ry="12" transform="rotate(11 54 18)"/>`;
  return `<g shape-rendering="geometricPrecision">${ears}
    <path fill="${coat.fur}" d="M17 39c0-11 9-16 25-16s25 5 25 16c0 14-11 23-25 23S17 53 17 39Z"/>
    <path fill="${coat.cream}" d="M19 44c12-3 17 5 23 5 6 0 11-8 23-5-3 10-11 17-23 17s-20-7-23-17Z"/>
    <circle fill="#382b29" cx="31" cy="40" r="3"/><circle fill="#382b29" cx="53" cy="40" r="3"/>
    <path fill="#382b29" d="M38 48q4-3 8 0l-4 4Z"/>
  </g>`;
}

export function avatarIcon(a, label) {
  const species = normalizeAvatarSpecies(a.species);
  const animal = animalCoats[species];
  const hand = animal?.fur ?? a.skin;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 122" role="img" aria-label="${label}" shape-rendering="crispEdges">
    <path fill="#382c2b" d="M26 86h32v7h2v17h2v10H44v-5h-4v5H22v-10h3V93h1z"/>
    <path fill="#44525c" d="M28 90h28v16h-3v6h-9V99h-4v13h-9v-6h-3z"/>
    <path fill="#9d7152" d="M25 113h13v5H25zm21 0h13v5H46z"/>
    <path fill="#382c2b" d="M28 54h28v4h7v5h5v9h2v14h-6v10H20V86h-6V72h2v-9h5v-5h7z"/>
    <path fill="${a.outfit}" d="M29 57h26v4h6v5h4v9h2v8h-8v10H25V83h-8v-8h2v-9h4v-5h6z"/>
    <path fill="#302d2a" fill-opacity=".24" d="M25 73h3v15h28V73h3v20H25z"/>
    <path fill="#f3e6cd" d="M37 57h10v4h-3v3h-4v-3h-3zm-9 30h28v3H28z"/>
    <path fill="#382c2b" d="M15 82h12v9h-3v4h-8v-3h-2z"/><path fill="${hand}" d="M17 85h7v6h-3v2h-4z"/>
    <g class="avatar-gesture-arm">
      <path fill="#382c2b" d="M60 62h5v4h4v8h3v18h-3v3h-8v-3h-3V78h2z"/>
      <path fill="${a.outfit}" d="M61 65h4v4h2v7h3v9h-9z"/>
      <path fill="${hand}" d="M61 86h8v5h-2v2h-5z"/>
      <g class="avatar-coffee" visibility="hidden">
        <path fill="#f5ead2" d="M57 76h16l-2 20H59z"/><path fill="#ad7646" d="M58 83h14l-1 7H59z"/><path fill="#603b25" d="M59 75h12v2H59z"/>
      </g>
    </g>
    ${animal ? animalFace(species, animal) : `
    ${a.style !== 'short' ? `<path fill="#382c2b" d="M13 28h58v${a.style === 'long' ? 39 : 23}h-9V44H22v${a.style === 'long' ? 23 : 7}h-9z"/><path fill="${a.hair}" d="M16 29h52v${a.style === 'long' ? 35 : 19}h-4V40H20v${a.style === 'long' ? 24 : 8}h-4z"/>` : ''}
    <path fill="#382c2b" d="M36 5h10v3h5v4h10v4h7v5h5v7h3v14h-4v12h-5v5h-8v4H25v-4h-8v-5h-5V42H8V30h3v-9h4v-5h8v-4h13z"/>
    <path fill="${a.skin}" d="M20 31h44v9h6v11h-5v5h-8v4H27v-4h-8v-5h-5V40h6z"/>
    <path fill="${a.hair}" d="M37 8h8v3h4v4h11v4h7v5h4v7h2v10h-6v-5h-9v-7h-6v-6h-5v6h-6v5h-9v5H21v4h-9V31h3v-8h4v-4h6v-4h16v-3h-4z"/>
    <path fill="#fff3e4" fill-opacity=".37" d="M24 22h10v3h-5v5H19v-4h5zm9-3h9v5h-9zm22 1h7v3h4v5h-7v-3h-4z"/>
    <path fill="#3a2d2a" d="M26 41h6v6h-6zm26 0h6v6h-6z"/><path fill="#fff7e8" d="M26 41h2v2h-2zm26 0h2v2h-2z"/>
    <path fill="#df9a80" d="M20 48h8v4h-8zm36 0h8v4h-8z"/><path fill="#9d5446" d="M39 51h7v2h-7z"/>
    ${a.accessory === 'glasses' ? '<path fill-rule="evenodd" fill="#282825" d="M21 37h17v2h2v4h5v-4h2v-2h16v2h2v11h-2v2H47v-2h-2v-4h-5v4h-2v2H21v-2h-2V39h2zm1 3v9h15v-9zm26 0v9h14v-9z"/>' : ''}
    ${a.accessory === 'flower' ? '<path fill="#e7a2b3" d="M56 18h5v13h-5zm-4 4h13v5H52z"/><path fill="#ecc56c" d="M56 22h5v5h-5z"/>' : ''}
    `}
  </svg>`;
}
