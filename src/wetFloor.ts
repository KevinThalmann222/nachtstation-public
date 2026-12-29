export const wardPuddles = [
  [.15, -2.62, 1.48, .67],
  [-1.3, -1.30, .60, .99],
  [-1.48, .81, .83, .56],
  [1.86, .34, .77, 1.08],
] as const;

const fract = (value: number) => value - Math.floor(value);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const fade = (t: number) => t * t * (3 - 2 * t);

function hash(x: number, z: number) {
  x = fract(x * .1031);
  z = fract(z * .11369);
  const jitter = x * (z + 19.19) + z * (x + 19.19);
  return fract((x + jitter) * (z + jitter));
}

function surfaceNoise(x: number, z: number) {
  const tileX = Math.floor(x);
  const tileZ = Math.floor(z);
  const blendX = fade(fract(x));
  return mix(
    mix(hash(tileX, tileZ), hash(tileX + 1, tileZ), blendX),
    mix(hash(tileX, tileZ + 1), hash(tileX + 1, tileZ + 1), blendX),
    fade(fract(z)),
  );
}

export function isWetFootfall(x: number, z: number, wardX: number, wardZ: number) {
  if (z >= -28) {
    if (Math.abs(x) > 1.67 || z > 1.9) return false;
    return surfaceNoise(x * 1.7, z * .61) * .7 + surfaceNoise(x * 4, z * 4) * .3 > .57;
  }
  const localX = x - wardX;
  const localZ = z - wardZ;
  const fringe = (surfaceNoise(localX * 4.7, localZ * 4.7) - .5) * .32 +
    (surfaceNoise(localX * 17, localZ * 17) - .5) * .12;
  return wardPuddles.some(([centerX, centerZ, width, length]) =>
    Math.hypot((localX - centerX) / width, (localZ - centerZ) / length) + fringe < .94);
}
