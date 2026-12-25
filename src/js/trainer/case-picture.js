// The top of the cube seen from above, with the stickers of the sides around it
const CORNERS = ["URF", "UFL", "ULB", "UBR"];
const EDGES = ["UR", "UF", "UL", "UB"];

// Left and top of each sticker in a 5 x 5 picture; sides are thin strips
const SPOTS = {
  URF: { U: [3, 3], R: [4, 3], F: [3, 4] },
  UFL: { U: [1, 3], F: [1, 4], L: [0, 3] },
  ULB: { U: [1, 1], L: [0, 1], B: [1, 0] },
  UBR: { U: [3, 1], B: [3, 0], R: [4, 1] },
  UR: { U: [3, 2], R: [4, 2] },
  UF: { U: [2, 3], F: [2, 4] },
  UL: { U: [1, 2], L: [0, 2] },
  UB: { U: [2, 1], B: [2, 0] },
};
const FACE_COLORS = { U: "up", R: "right", F: "front", L: "left", B: "back" };

const sticker = ([left, top], color) => {
  const edge = 0.45;
  const x = left === 0 ? 1 - edge : left;
  const y = top === 0 ? 1 - edge : top;
  const width = left === 0 || left === 4 ? edge : 1;
  const height = top === 0 || top === 4 ? edge : 1;
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${color}"/>`;
};

// [name of the place, side of the place, colour that shows there] for every sticker
export const topStickers = (type, { corners, edges }) => {
  const read = (names, text) =>
    names.flatMap((name, i) => {
      const digit = Number(text[i]);
      const piece = type === "PLL" ? names[digit] : name;
      const turned = type === "PLL" ? 0 : digit;
      return [...piece].map((color, k) => [name, name[(k + turned) % name.length], color]);
    });
  return [...read(CORNERS, corners), ...read(EDGES, edges)];
};

// OLL is about where the top colour is, so the other stickers stay grey
export const casePicture = (type, item) => {
  const colorOf = (face) =>
    type === "OLL" && face !== "U" ? "var(--case-other)" : `var(--face-${FACE_COLORS[face]})`;
  const stickers = topStickers(type, item).map(([name, side, color]) =>
    sticker(SPOTS[name][side], colorOf(color))
  );
  return `<svg class="case-picture" viewBox="0.45 0.45 4.1 4.1" aria-hidden="true">${stickers.join("")}${sticker([2, 2], colorOf("U"))}</svg>`;
};
