// Fits a w x h rectangle onto a screen-space quad with a CSS matrix3d (a 2D homography).
// Used to lay the SPACE-JUMP iframe exactly over the right-hand screen as the camera sees it.

// 3x3 matrix helpers, row-major
const adj = (m) => [
  m[4] * m[8] - m[5] * m[7], m[2] * m[7] - m[1] * m[8], m[1] * m[5] - m[2] * m[4],
  m[5] * m[6] - m[3] * m[8], m[0] * m[8] - m[2] * m[6], m[2] * m[3] - m[0] * m[5],
  m[3] * m[7] - m[4] * m[6], m[1] * m[6] - m[0] * m[7], m[0] * m[4] - m[1] * m[3],
];
const mulmm = (a, b) => {
  const c = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    let v = 0;
    for (let k = 0; k < 3; k++) v += a[3 * i + k] * b[3 * k + j];
    c[3 * i + j] = v;
  }
  return c;
};
const mulmv = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const basis = (p) => {
  const m = [p[0][0], p[1][0], p[2][0], p[0][1], p[1][1], p[2][1], 1, 1, 1];
  const v = mulmv(adj(m), [p[3][0], p[3][1], 1]);
  return mulmm(m, [v[0], 0, 0, 0, v[1], 0, 0, 0, v[2]]);
};
/** q: target corners [tl, tr, bl, br] in px. */
export function quadMatrix(w, h, q) {
  // source corners in the order tl, tr, bl, br
  const src = [[0, 0], [w, 0], [0, h], [w, h]];
  const t = mulmm(basis(q), adj(basis(src)));
  for (let i = 0; i < 9; i++) t[i] /= t[8];
  return `matrix3d(${t[0]},${t[3]},0,${t[6]},${t[1]},${t[4]},0,${t[7]},0,0,1,0,${t[2]},${t[5]},0,${t[8]})`;
}
