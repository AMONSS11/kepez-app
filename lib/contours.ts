// The club is named after Mount Kəpəz, and a mountain's contour lines and a
// stadium's rows of seats are the same shape. These lines are both.

/**
 * Contour lines around the stands, in the same coordinates as the sector map.
 * Each line is the one before it pushed outward, so they never cross.
 */
export function contourLines(count: number, points = 32): string[] {
  const angles = Array.from({ length: points }, (_, i) => (i / points) * Math.PI * 2);
  const reach = angles.map(() => 16);
  return Array.from({ length: count }, (_, k) => {
    const loose = Math.min(0.72, k * 0.11); // tight like terraces near the pitch, freer like slopes further out
    const roundness = 2 + 3.2 / (1 + k * 0.5);
    const outline = angles.map((a, i): [number, number] => {
      reach[i]! +=
        27 *
        (1 +
          loose * (0.45 * Math.sin(a + 2.5) + 0.42 * Math.sin(2 * a + 0.8) + 0.33 * Math.sin(3 * a - 0.7 + k * 0.1)));
      const c = Math.cos(a),
        s = Math.sin(a);
      const x = Math.sign(c) * Math.abs(c) ** (2 / roundness),
        y = Math.sign(s) * Math.abs(s) ** (2 / roundness);
      return [500 + (480 + reach[i]!) * x, 350 + (330 + reach[i]! * 0.92) * y];
    });
    return smoothLoop(outline);
  });
}

/** A closed curve through every point. */
function smoothLoop(pts: [number, number][]): string {
  const at = (i: number) => pts[(i + pts.length) % pts.length]!;
  const n = (v: number) => Math.round(v);
  let d = `M${n(at(0)[0])} ${n(at(0)[1])}`;
  for (let i = 0; i < pts.length; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${n(p1[0] + (p2[0] - p0[0]) / 6)} ${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)} ${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])} ${n(p2[1])}`;
  }
  return `${d}Z`;
}
