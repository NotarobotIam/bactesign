// What a saved result has to look like. Shared by the API route and the client so the
// rules are stated once; the demo's service worker keeps its own copy because it is
// bundled on its own.

export const PLATE_METHODS = ['Disk diffusion', 'Dilution MIC', 'Keyhole gradient MIC'];
export const EIS_METHOD = 'Impedance spectroscopy';
export const EIS_MEASURES = ['real_impedance', 'imaginary_impedance', 'phase', 'capacitance'];
export const RESULT_METHODS = [...PLATE_METHODS, EIS_METHOD];

// An impedance reading records a value that may legitimately be negative (imaginary
// impedance, phase) and names no molecule, so it cannot share the plate assays' checks.
export function validateResult(p: any): string | null {
  if (!p || typeof p !== 'object') return 'Valid result required.';
  if (typeof p.sample !== 'string' || !p.sample.trim()) return 'Add a sample ID.';
  if (JSON.stringify(p).length > 200000) return 'This result is too large to save.';

  if (p.method === EIS_METHOD) {
    if (!EIS_MEASURES.includes(p.measure)) return 'Choose which impedance measure was recorded.';
    if (!Number.isFinite(p.frequencyHz) || p.frequencyHz <= 0) return 'Enter the measurement frequency in hertz.';
    if (!Array.isArray(p.points) || p.points.length < 1 || p.points.length > 400)
      return 'Add at least one reading (and no more than 400).';
    for (const pt of p.points) {
      if (!pt || typeof pt !== 'object') return 'Each reading needs a time in hours and a value.';
      if (!Number.isFinite(pt.t) || pt.t < 0 || pt.t > 10000) return 'Each reading needs a time in hours.';
      if (!Number.isFinite(pt.v)) return 'Each reading needs a numeric value.';
      if (pt.sd != null && (!Number.isFinite(pt.sd) || pt.sd < 0)) return 'A standard deviation must be a positive number.';
    }
    return null;
  }

  if (!PLATE_METHODS.includes(p.method)) return 'Choose a valid assay method.';
  if (typeof p.molecule !== 'string' || !p.molecule.trim()) return 'Add the molecule tested.';
  if (!Number.isFinite(p.value) || p.value <= 0) return 'Add a valid positive measurement.';
  return null;
}
