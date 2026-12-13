// The colours of the ticket ribbons: soft but not washed out, handed out in
// turn so tickets next to each other differ. The writing on them is black.

export const RIBBON_INK = "#0A0A0A";

export const RIBBONS = [
  "#FFB3A1", // coral
  "#A9CBFF", // sky
  "#FFD27A", // apricot
  "#A6E5B0", // mint
  "#CDB7FF", // lavender
  "#97E0E6", // aqua
  "#FFB5D8", // pink
  "#F4E17A", // butter
];

export const ribbonFor = (index: number) => RIBBONS[((index % RIBBONS.length) + RIBBONS.length) % RIBBONS.length]!;
