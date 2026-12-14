// Skadis mount geometry. Units: mm. Front (glue) face is z=0; board sits on z=plateT.
import { draw, drawRoundedRectangle } from "replicad";

export const BOARD = { slotW: 5, slotH: 15, t: 5, pitchX: 40, pitchY: 20 };

export const DEFAULTS = {
  hooks: 2, rows: 1, plateT: 3, extraW: 0, extraH: 0, cornerR: 4,
  hookW: 4.6, gap: 5.3, neckH: 9, drop: 3.5, angle: 45, tipT: 1, pegH: 9, pegLift: 0.5,
};

export const PRESETS = {
  "1 hook": { hooks: 1, rows: 2 },
  "2 hook": { hooks: 2, rows: 1 },
  "3 hook": { hooks: 3, rows: 1 },
  "4 hook": { hooks: 4, rows: 1 },
  "Heavy duty": { hooks: 3, rows: 3, plateT: 4, neckH: 10.5, tipT: 1.5, pegH: 9.5 },
};

export function layout(p) {
  const n = p.hooks, rows = p.rows;
  const W = (n - 1) * BOARD.pitchX + 20 + p.extraW;
  const H = rows * BOARD.pitchY + 24 + p.extraH;
  const yTop = (rows * BOARD.pitchY) / 2;
  const row = (count, y) => Array.from({ length: count }, (_, i) => [(i - (count - 1) / 2) * BOARD.pitchX, y]);
  const hooks = row(n, yTop);
  let pegs = [];
  for (let k = 1; k <= rows; k++) pegs = pegs.concat(row(k % 2 ? n - 1 : n, yTop - k * BOARD.pitchY));
  return { W, H, hooks, pegs };
}

export function check(p) {
  const out = [];
  const clr = BOARD.slotH - (p.neckH + p.drop);
  if (clr < 0) out.push({ level: "bad", text: `Hook is ${(-clr).toFixed(1)} mm too tall to pass through a 15 mm slot. Reduce neck height or drop.` });
  else if (clr < 1) out.push({ level: "warn", text: `Only ${clr.toFixed(1)} mm of insertion clearance in the slot. 1 mm or more is easier to hang.` });
  if (p.hookW >= BOARD.slotW) out.push({ level: "bad", text: "Hook width must be under the 5 mm slot width." });
  else if (p.hookW > 4.8) out.push({ level: "warn", text: "Hook width over 4.8 mm will be a tight fit on most printers." });
  if (p.gap < BOARD.t) out.push({ level: "bad", text: "Board gap is thinner than the 5 mm board." });
  const pegClr = BOARD.slotH - (p.pegLift + p.drop + p.pegH);
  if (pegClr < 0) out.push({ level: "bad", text: `Pegs are ${(-pegClr).toFixed(1)} mm too tall to clear the slot while hanging. Reduce peg height.` });
  const l = layout(p);
  if (l.pegs.length === 0) out.push({ level: "warn", text: "No pegs in this layout, so nothing stops the plate swinging. Add a row." });
  if (2 * p.cornerR > Math.min(l.W, l.H)) out.push({ level: "bad", text: "Corner radius is too large for this plate." });
  return out;
}

const stadium = (w, len, cx, cy) => drawRoundedRectangle(w, len, w / 2 - 1e-4).translate(cx, cy);

// Height of the sloped underside. angle is measured from the bed: higher prints easier.
export const wedgeH = (p) => p.drop * Math.tan((p.angle * Math.PI) / 180);
export const totalDepth = (p) => p.plateT + p.gap + wedgeH(p) + p.tipT;

function hook(p, cx, cy) {
  const yb = cy - BOARD.slotH / 2, z0 = p.plateT, zg = z0 + p.gap, hz = wedgeH(p);
  const total = p.neckH + p.drop;
  const neck = stadium(p.hookW, p.neckH, cx, yb + p.neckH / 2).sketchOnPlane("XY", z0).extrude(p.gap);
  // Every layer is the one below it, stretched toward the tip: the rounded end leans out at
  // the overhang angle and nothing starts in mid-air.
  const wedge = stadium(p.hookW, p.neckH, cx, yb + p.neckH / 2).sketchOnPlane("XY", zg)
    .loftWith(stadium(p.hookW, total, cx, yb - p.drop + total / 2).sketchOnPlane("XY", zg + hz), { ruled: true });
  const tip = stadium(p.hookW, total, cx, yb - p.drop + total / 2).sketchOnPlane("XY", zg + hz).extrude(p.tipT);
  return neck.fuse(wedge).fuse(tip);
}

function peg(p, cx, cy) {
  const yb = cy - BOARD.slotH / 2 + p.pegLift, zt = p.plateT + BOARD.t;
  return stadium(p.hookW, p.pegH, cx, yb + p.pegH / 2).sketchOnPlane("XY", p.plateT).extrude(BOARD.t)
    .chamfer(0.5, (e) => e.inPlane("XY", zt));
}

export function buildMount(p) {
  const l = layout(p);
  let part = drawRoundedRectangle(l.W, l.H, p.cornerR).sketchOnPlane("XY").extrude(p.plateT);
  for (const [x, y] of l.hooks) part = part.fuse(hook(p, x, y));
  for (const [x, y] of l.pegs) part = part.fuse(peg(p, x, y));
  return part;
}

// A patch of board with the full staggered slot pattern, for the preview and fit check.
export function buildBoard(p, margin = 30) {
  const l = layout(p);
  const yTop = (p.rows * BOARD.pitchY) / 2;
  const W = l.W + 2 * margin, H = l.H + 2 * margin;
  let d = drawRoundedRectangle(W, H, 0);
  const x0 = l.hooks[0][0];
  for (let j = -6; j <= 12; j++) {
    const y = yTop - j * BOARD.pitchY;
    if (Math.abs(y) + BOARD.slotH / 2 > H / 2 - 4) continue;
    for (let i = -8; i <= 8; i++) {
      const x = x0 + i * BOARD.pitchX + (j % 2 ? BOARD.pitchX / 2 : 0);
      if (Math.abs(x) + BOARD.slotW / 2 > W / 2 - 4) continue;
      d = d.cut(stadium(BOARD.slotW, BOARD.slotH, x, y));
    }
  }
  return d.sketchOnPlane("XY", p.plateT + 0.01).extrude(BOARD.t);
}
