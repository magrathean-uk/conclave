/** Shared floor height keeps leaf litter and small plants grounded. */
export function groundHeight(x: number, z: number): number {
  const edge = Math.max(0, Math.min(1, (Math.hypot(x, z + 1) - 3.3) / 2));
  return edge * (.05 + .045 * Math.sin(x * 2.18) * Math.cos(z * 1.32) + .025 * Math.sin(z * 5.7 + x)) - .008;
}
