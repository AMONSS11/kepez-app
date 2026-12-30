// Draws QR codes on the phone itself, so a ticket still shows with no signal at the gate.
// Covers what ticket codes need: byte mode, error correction level M, versions 1 to 6.

/** Per version: error-correction bytes per block, number of blocks, data bytes per block. */
const LEVEL_M = [
  [10, 1, 16],
  [16, 1, 28],
  [26, 1, 44],
  [18, 2, 32],
  [24, 2, 43],
  [16, 4, 27],
] as const;

// Multiplication tables for the 256-element field that QR error correction works in.
const EXP = new Uint8Array(512),
  LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);

function errorCorrection(data: number[], count: number): number[] {
  let generator = [1];
  for (let i = 0; i < count; i++) {
    const next = new Array<number>(generator.length + 1).fill(0);
    generator.forEach((g, j) => {
      next[j]! ^= g;
      next[j + 1]! ^= mul(g, EXP[i]!);
    });
    generator = next;
  }
  const rest = [...data, ...new Array<number>(count).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i]!;
    if (lead)
      generator.forEach((g, j) => {
        rest[i + j]! ^= mul(g, lead);
      });
  }
  return rest.slice(data.length);
}

function codewords(text: string): { version: number; bytes: number[] } {
  const input = [...new TextEncoder().encode(text)];
  const version = LEVEL_M.findIndex(([, blocks, size]) => input.length + 2 <= blocks * size) + 1;
  if (!version) throw new Error("Text is too long for a ticket QR code");
  const [ecCount, blockCount, blockSize] = LEVEL_M[version - 1]!;

  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  push(0b0100, 4);
  push(input.length, 8);
  input.forEach((b) => push(b, 8));
  push(0, 4);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8)
    data.push(
      parseInt(
        bits
          .slice(i, i + 8)
          .join("")
          .padEnd(8, "0"),
        2,
      ),
    );
  for (let pad = 0xec; data.length < blockCount * blockSize; pad ^= 0xec ^ 0x11) data.push(pad);

  const blocks = Array.from({ length: blockCount }, (_, i) => data.slice(i * blockSize, (i + 1) * blockSize));
  const ec = blocks.map((b) => errorCorrection(b, ecCount));
  const interleave = (parts: number[][]) => parts[0]!.flatMap((_, i) => parts.map((p) => p[i]!));
  return { version, bytes: [...interleave(blocks), ...interleave(ec)] };
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** The standard's score for how hard a pattern is to scan. Lower is better. */
function penalty(m: boolean[][]): number {
  const n = m.length;
  let score = 0,
    dark = 0;
  const lines = [...m, ...m.map((_, c) => m.map((row) => row[c]!))];
  for (const line of lines) {
    for (let i = 0, run = 1; i < n; i++, run++) {
      if (line[i] !== line[i + 1]) {
        if (run >= 5) score += run - 2;
        run = 0;
      }
    }
    const text = line.map(Number).join("");
    for (let i = 0; i + 11 <= n; i++) if (["10111010000", "00001011101"].includes(text.slice(i, i + 11))) score += 40;
  }
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      if (m[r]![c]) dark++;
      if (r && c && m[r]![c] === m[r - 1]![c] && m[r]![c] === m[r]![c - 1] && m[r]![c] === m[r - 1]![c - 1]) score += 3;
    }
  return score + Math.floor(Math.abs((dark * 20) / (n * n) - 10)) * 10;
}

/** Returns the QR code for `text` as rows of dark (true) and light (false) squares, without the white border. */
export function qrMatrix(text: string): boolean[][] {
  const { version, bytes } = codewords(text);
  const n = 17 + version * 4;
  const grid = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const fixed = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const set = (r: number, c: number, dark: boolean) => {
    grid[r]![c] = dark;
    fixed[r]![c] = true;
  };

  // Rings of a square pattern around a centre: three corner markers and one alignment marker.
  const rings = (row: number, col: number, reach: number, isDark: (ring: number) => boolean) => {
    for (let r = row - reach; r <= row + reach; r++)
      for (let c = col - reach; c <= col + reach; c++) {
        if (r >= 0 && c >= 0 && r < n && c < n) set(r, c, isDark(Math.max(Math.abs(r - row), Math.abs(c - col))));
      }
  };
  for (let i = 0; i < n; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [r, c] of [
    [3, 3],
    [3, n - 4],
    [n - 4, 3],
  ] as const)
    rings(r, c, 4, (ring) => ring !== 2 && ring !== 4);
  if (version > 1) rings(n - 7, n - 7, 2, (ring) => ring !== 1);

  const format = (mask: number) => {
    let rest = mask;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
    const bits = ((mask << 10) | rest) ^ 0x5412;
    const bit = (i: number) => ((bits >> i) & 1) === 1;
    for (let i = 0; i < 6; i++) set(i, 8, bit(i));
    set(7, 8, bit(6));
    set(8, 8, bit(7));
    set(8, 7, bit(8));
    for (let i = 9; i < 15; i++) set(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) set(8, n - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) set(n - 15 + i, 8, bit(i));
    set(n - 8, 8, true);
  };
  format(0); // Reserves the squares; the real value is written once the mask is chosen.

  // Data runs in two-column strips from the right edge, up and down in turn.
  let index = 0;
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let step = 0; step < n; step++)
      for (const c of [right, right - 1]) {
        const r = upward ? n - 1 - step : step;
        if (fixed[r]![c]) continue;
        grid[r]![c] = index < bytes.length * 8 && ((bytes[index >> 3]! >> (7 - (index & 7))) & 1) === 1;
        index++;
      }
  }

  const flip = (mask: number) => {
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) if (!fixed[r]![c] && MASKS[mask]!(r, c)) grid[r]![c] = !grid[r]![c];
  };
  let best = 0,
    bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    flip(mask);
    format(mask);
    const score = penalty(grid);
    if (score < bestScore) {
      best = mask;
      bestScore = score;
    }
    flip(mask);
  }
  flip(best);
  format(best);
  return grid;
}
