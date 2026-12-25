/**
 * The smooth surface that best fits `samples` (each `[u, v, value]`) by least squares, as a function of `u` and `v`:
 * curved across `u` and straight along `v` (`value = a + b u + c v + d u² + e uv`), as a machined plate is, rather than
 * domed over a muscle. It takes at least five samples.
 */
export function plateFit(samples) {
  const terms = (u, v) => [1, u, v, u * u, u * v];
  const n = 5;
  const system = Array.from({ length: n }, () => new Array(n + 1).fill(0));
  for (const [u, v, value] of samples) {
    const t = terms(u, v);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) system[i][j] += t[i] * t[j];
      system[i][n] += t[i] * value;
    }
  }
  // A touch of damping, so samples lying along a line still give a surface rather than a singular system.
  for (let i = 0; i < n; i++) system[i][i] += 1e-9 * samples.length;
  for (let col = 0; col < n; col++) {
    const pivot = system.slice(col).reduce((best, row, k) => (Math.abs(row[col]) > Math.abs(system[best][col]) ? col + k : best), col);
    [system[col], system[pivot]] = [system[pivot], system[col]];
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const by = system[row][col] / system[col][col];
      for (let k = col; k <= n; k++) system[row][k] -= by * system[col][k];
    }
  }
  const coefficients = system.map((row, i) => row[n] / row[i]);
  return (u, v) => terms(u, v).reduce((sum, t, i) => sum + t * coefficients[i], 0);
}
