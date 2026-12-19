/*
 * Significance of a difference between two sets of repetitions.
 *
 * A two-sided Mann-Whitney (rank-sum) test, with the p-value found by
 * permutation instead of the normal approximation: no assumption on the shape
 * of the distribution, exact with ties and small samples (5 against 5 can reach
 * p ≈ 0.008). The random generator is seeded, so the same results files always
 * give the same report.
 */

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Midranks (1-based) of `values`; tied values share the mean of their ranks. */
function midranks(values) {
  const order = values.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]);
  const ranks = new Array(values.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[order[k][1]] = rank;
    i = j + 1;
  }
  return ranks;
}

/**
 * Two-sided p-value for "a and b come from different distributions" (Mann-Whitney U, by permutation).
 * @param {number[]} a
 * @param {number[]} b
 * @param {number} [iterations=10000]
 * @returns {number|null} p in (0, 1], or null when a side has fewer than 2 values
 * @example rankSumPValue([10, 11, 12], [20, 21, 22]) // ≈ 0.1: 3 against 3 cannot go lower
 */
export function rankSumPValue(a, b, iterations = 10000) {
  if (a.length < 2 || b.length < 2) return null;
  const ranks = midranks([...a, ...b]);
  const expected = (a.length * (ranks.length + 1)) / 2;
  const rankSum = (idx) => idx.reduce((acc, i) => acc + ranks[i], 0);
  const indices = ranks.map((_, i) => i);
  const observed = Math.abs(rankSum(indices.slice(0, a.length)) - expected);
  if (observed === 0) return 1;
  const rand = mulberry32(0x6b1d);
  let extreme = 0;
  for (let i = 0; i < iterations; i++) {
    for (let j = indices.length - 1; j > 0; j--) {
      const k = Math.floor(rand() * (j + 1));
      [indices[j], indices[k]] = [indices[k], indices[j]];
    }
    if (Math.abs(rankSum(indices.slice(0, a.length)) - expected) >= observed - 1e-9) extreme++;
  }
  return (extreme + 1) / (iterations + 1);
}
