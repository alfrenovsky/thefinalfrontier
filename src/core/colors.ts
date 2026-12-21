export interface SpectralColor {
  r: number;
  g: number;
  b: number;
}

/**
 * Converts a star's B-V color index (roughly -0.4 to +2.0) to an sRGB color
 * approximating blackbody spectral emission (O/B blue-white -> G yellow-white -> M red-orange).
 */
export function bvToRgb(bv: number): SpectralColor {
  let t = Math.max(-0.4, Math.min(2.0, Number.isFinite(bv) ? bv : 0.65));
  let r = 0;
  let g = 0;
  let b = 0;

  if (t >= -0.4 && t < 0.0) {
    const k = (t + 0.4) / 0.4;
    r = 0.61 + 0.11 * k + 0.1 * k * k;
  } else if (t >= 0.0 && t < 0.4) {
    const k = t / 0.4;
    r = 0.83 + 0.17 * k;
  } else {
    r = 1.0;
  }

  if (t >= -0.4 && t < 0.0) {
    const k = (t + 0.4) / 0.4;
    g = 0.7 + 0.07 * k + 0.1 * k * k;
  } else if (t >= 0.0 && t < 0.4) {
    const k = t / 0.4;
    g = 0.87 + 0.11 * k;
  } else if (t >= 0.4 && t < 1.6) {
    const k = (t - 0.4) / 1.2;
    g = 0.98 - 0.36 * k;
  } else {
    const k = (t - 1.6) / 0.4;
    g = 0.62 - 0.3 * k;
  }

  if (t >= -0.4 && t < 0.4) {
    b = 1.0;
  } else if (t >= 0.4 && t < 1.5) {
    const k = (t - 0.4) / 1.1;
    b = 1.0 - 0.58 * k;
  } else if (t >= 1.5 && t < 1.94) {
    const k = (t - 1.5) / 0.44;
    b = 0.42 - 0.34 * k;
  } else {
    b = 0.08;
  }

  // Slight perceptual saturation boost so stars read vividly in VR headsets
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const boost = 1.25;
  r = Math.min(1, Math.max(0, luma + (r - luma) * boost));
  g = Math.min(1, Math.max(0, luma + (g - luma) * boost));
  b = Math.min(1, Math.max(0, luma + (b - luma) * boost));

  return { r, g, b };
}
