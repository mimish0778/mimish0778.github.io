// Canvas-drawn textures: left screen (next station), right screen (while the game loads),
// station name boards. Everything is drawn in code; no image assets.

const ACCENT = '#0f1ed3';
const ACCENT_HI = '#8f9bff';
const EDGE = 'rgba(120, 140, 255, 0.75)';
const WHITE = '#eeeffa';
const MUTED = '#7f88c8';

const DISPLAY = '"Saira Condensed", "Zen Kaku Gothic New", sans-serif';
const UI = '"Saira", "Zen Kaku Gothic New", sans-serif';
const HEAVY = '"Zen Kaku Gothic New", sans-serif';

/** Rectangle with the top-left and bottom-right corners cut off (the UI's panel shape). */
function chamfer(ctx, x, y, w, h, c) {
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}

/** Dark glass background with a thin edge, shared by the screen and the station board. */
function glassPanel(ctx, W, H, inset, cut) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0b1240');
  g.addColorStop(1, '#03040f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // faint stars
  ctx.fillStyle = 'rgba(200, 210, 255, 0.35)';
  for (let i = 0; i < 40; i++) {
    const x = (i * 97.3) % W;
    const y = (i * 53.7 + (i % 7) * 31) % H;
    ctx.fillRect(x, y, 1.5, 1.5);
  }
  chamfer(ctx, inset, inset, W - inset * 2, H - inset * 2, cut);
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function fitText(ctx, text, maxW, size, font) {
  let s = size;
  ctx.font = `${s}px ${font}`;
  while (ctx.measureText(text).width > maxW && s > 10) {
    s -= 2;
    ctx.font = `${s}px ${font}`;
  }
  return s;
}

/** Left screen: "Next ... RESEARCH" with a 3-stop route line. */
export function drawLeftScreen(ctx, W, H, { stations, index, mode, labels, blink }) {
  const st = stations[index];
  glassPanel(ctx, W, H, 10, 22);

  // header: label with a small orbit mark, and a status light that breathes
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = ACCENT_HI;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(46, 46, 11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.arc(46, 46, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = ACCENT_HI;
  ctx.font = `700 26px ${HEAVY}`;
  ctx.fillText(mode === 'now' ? labels.nowAt : labels.next, 70, 47);
  ctx.save();
  ctx.shadowColor = '#5d6dff';
  ctx.shadowBlur = blink ? 14 : 4;
  ctx.fillStyle = blink ? '#9aa6ff' : '#3a46a8';
  ctx.beginPath();
  ctx.arc(W - 42, 46, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // code chip: an outlined panel
  chamfer(ctx, 30, 96, 110, 62, 12);
  ctx.fillStyle = 'rgba(15, 30, 211, 0.35)';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = WHITE;
  ctx.font = `40px ${DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.fillText(st.code, 85, 128);
  ctx.textAlign = 'left';

  // station name
  ctx.save();
  ctx.shadowColor = 'rgba(80, 100, 255, 0.6)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = WHITE;
  fitText(ctx, st.name, W - 200, 96, DISPLAY);
  ctx.fillText(st.name, 160, 130);
  ctx.restore();
  ctx.fillStyle = MUTED;
  ctx.font = `500 24px ${HEAVY}`;
  ctx.fillText(st.sub, 162, 186);

  // route line, travelling to the right
  const y = H - 56;
  const x0 = 80;
  const x1 = W - 80;
  const line = ctx.createLinearGradient(x0 - 40, 0, x1 + 50, 0);
  line.addColorStop(0, 'rgba(90, 108, 255, 0.15)');
  line.addColorStop(1, 'rgba(120, 140, 255, 0.8)');
  ctx.strokeStyle = line;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x0 - 40, y);
  ctx.lineTo(x1 + 44, y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x1 + 36, y - 8);
  ctx.lineTo(x1 + 46, y);
  ctx.lineTo(x1 + 36, y + 8);
  ctx.stroke();

  stations.forEach((s, i) => {
    const x = x0 + ((x1 - x0) * i) / (stations.length - 1);
    const active = i === index;
    ctx.save();
    if (active) {
      ctx.shadowColor = '#5d6dff';
      ctx.shadowBlur = 16;
    }
    ctx.beginPath();
    ctx.arc(x, y, active ? 12 : 8, 0, Math.PI * 2);
    ctx.fillStyle = active ? ACCENT : '#060a26';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = active ? WHITE : 'rgba(120, 140, 255, 0.6)';
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = active ? WHITE : MUTED;
    ctx.font = `600 20px ${UI}`;
    ctx.textAlign = 'center';
    ctx.fillText(s.code, x, y - 30);
    ctx.textAlign = 'left';
  });
  ctx.textBaseline = 'alphabetic';
}

/** Right screen until the game has loaded: a quiet panel with a pulsing light. */
export function drawGameLoading(ctx, W, H, t, label) {
  glassPanel(ctx, W, H, 10, 22);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = WHITE;
  ctx.font = `600 30px ${UI}`;
  ctx.fillText('SPACE-JUMP', W / 2, H / 2 - 22);
  const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.4));
  ctx.save();
  ctx.globalAlpha = a;
  ctx.shadowColor = '#5d6dff';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#9aa6ff';
  ctx.beginPath();
  ctx.arc(W / 2 - ctx.measureText(label).width / 2 - 4, H / 2 + 26, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = MUTED;
  ctx.font = `500 18px ${UI}`;
  ctx.fillText(label, W / 2 + 10, H / 2 + 26);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

/** Station name board on the platform wall. */
export function drawStationSign(ctx, W, H, st, nextSt) {
  glassPanel(ctx, W, H, 12, 30);
  ctx.textBaseline = 'middle';

  // code chip
  chamfer(ctx, 44, 52, 160, 96, 18);
  ctx.fillStyle = 'rgba(15, 30, 211, 0.55)';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = WHITE;
  ctx.font = `68px ${DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.fillText(st.code, 124, 102);

  ctx.save();
  ctx.shadowColor = 'rgba(80, 100, 255, 0.7)';
  ctx.shadowBlur = 24;
  fitText(ctx, st.name, W - 360, 130, DISPLAY);
  ctx.fillText(st.name, W / 2 + 90, 92);
  ctx.restore();
  ctx.font = `500 30px ${HEAVY}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(st.sub, W / 2 + 90, 160);

  // next station along a thin rule
  ctx.strokeStyle = 'rgba(120, 140, 255, 0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(40, H - 58);
  ctx.lineTo(W - 40, H - 58);
  ctx.stroke();
  ctx.textAlign = 'right';
  ctx.fillStyle = ACCENT_HI;
  ctx.font = `600 28px ${UI}`;
  const t = `${nextSt.code}  ${nextSt.name}`;
  ctx.fillText(t, W - 44, H - 30);
  const ax = W - 44 - ctx.measureText(t).width - 28;
  ctx.strokeStyle = ACCENT_HI;
  ctx.beginPath();
  ctx.moveTo(ax, H - 38);
  ctx.lineTo(ax + 9, H - 30);
  ctx.lineTo(ax, H - 22);
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

/** Tile pattern for the platform wall. */
export function drawTiles(ctx, W, H) {
  ctx.fillStyle = '#0a0b1a';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#10122b';
  ctx.lineWidth = 3;
  const s = W / 4;
  for (let y = 0; y <= H; y += s / 2) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  for (let x = 0; x <= W; x += s) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  // accent band
  ctx.fillStyle = '#0a137a';
  ctx.fillRect(0, H * 0.62, W, H * 0.06);
}
