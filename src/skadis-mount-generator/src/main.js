import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import opencascade from "replicad-opencascadejs";
import { setOC, measureVolume } from "replicad";
import { BOARD, DEFAULTS, PRESETS, layout, check, buildMount, buildBoard, totalDepth } from "./geometry.js";

const $ = (id) => document.getElementById(id);
const FIELDS = [
  // id, label, min, max, step, unit, group
  ["hooks", "Hooks", 1, 6, 1, "", "layout"], ["rows", "Rows below hooks", 0, 5, 1, "", "layout"],
  ["extraW", "Extra width", 0, 80, 1, "mm", "layout"], ["extraH", "Extra height", 0, 80, 1, "mm", "layout"],
  ["plateT", "Plate thickness", 2, 8, 0.5, "mm", "plate"], ["cornerR", "Corner radius", 0.5, 10, 0.5, "mm", "plate"],
  ["hookW", "Hook width", 4, 4.95, 0.05, "mm", "fit"], ["gap", "Board gap", 5, 6.5, 0.05, "mm", "fit"],
  ["neckH", "Neck height", 5, 12, 0.5, "mm", "hook"], ["drop", "Drop behind board", 2, 6, 0.5, "mm", "hook"],
  ["angle", "Overhang angle", 40, 65, 1, "°", "hook"],
  ["tipT", "Tip thickness", 0.6, 3, 0.1, "mm", "hook"],
  ["pegH", "Peg height", 4, 11, 0.5, "mm", "peg"], ["pegLift", "Peg lift", 0, 2, 0.1, "mm", "peg"],
];
const HINTS = {
  hooks: "Hooks in the top row, 40 mm apart. These carry the load.",
  rows: "Rows of slots the plate covers below the hooks, 20 mm each. Pegs fill them and stop the plate swinging.",
  extraW: "Widens the plate past the slots, split evenly left and right.",
  extraH: "Makes the plate taller, split evenly top and bottom.",
  plateT: "Thickness of the flat plate your own part attaches to.",
  cornerR: "Rounding on the plate's four outer corners.",
  hookW: "Width of every hook and peg. Slots are 5 mm wide, so smaller is looser.",
  gap: "Space between the plate and the hook's underside, where the board sits. The board is 5 mm, so larger is looser.",
  neckH: "Height of the stem that passes through the slot. Taller is stronger but leaves less room to hang the plate.",
  drop: "How far the hook tip reaches down behind the board. More grips better. Neck height plus drop must stay under the 15 mm slot.",
  angle: "Slope of the hook's underside, measured from the print bed. Higher prints cleaner but makes the hook stick out further.",
  tipT: "Flat material on top of the slope, at the very back of the hook. Thicker is stiffer and sticks out further.",
  pegH: "Height of each peg inside its slot. Pegs are plain stubs with no hook.",
  pegLift: "Gap left under each peg, so the hooks take the weight and the pegs only stop sideways movement.",
};
const KEY = "skadis-mount-params-v1";
let params = { ...DEFAULTS };
try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s) for (const k in DEFAULTS) if (typeof s[k] === "number") params[k] = s[k]; } catch (e) {}

// ---------- controls ----------
for (const [id, label, min, max, step, unit, group] of FIELDS) {
  const row = document.createElement("div"); row.className = "field";
  row.innerHTML = `<label for="f-${id}">${label}</label><small class="hint" id="h-${id}">${HINTS[id]}</small>
    <input type="range" id="r-${id}" min="${min}" max="${max}" step="${step}" aria-label="${label} slider">
    <span class="num"><input type="number" id="f-${id}" aria-describedby="h-${id}" min="${min}" max="${max}" step="${step}" inputmode="decimal">${unit ? `<i>${unit}</i>` : ""}</span>`;
  $("g-" + group).appendChild(row);
  const set = (v) => {
    v = Math.min(max, Math.max(min, Number(v))); if (!isFinite(v)) return;
    params[id] = v; syncInputs(); markPreset(); schedule(id === "hooks" || id === "rows");
  };
  row.querySelector(`#r-${id}`).addEventListener("input", (e) => set(e.target.value));
  row.querySelector(`#f-${id}`).addEventListener("change", (e) => set(e.target.value));
}
function syncInputs() { for (const [id] of FIELDS) { $("r-" + id).value = params[id]; if (document.activeElement !== $("f-" + id)) $("f-" + id).value = params[id]; } }
const presetBox = $("presets");
for (const name of Object.keys(PRESETS)) {
  const b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.textContent = name; b.dataset.name = name;
  b.addEventListener("click", () => { params = { ...DEFAULTS, ...PRESETS[name] }; syncInputs(); markPreset(); schedule(true); });
  presetBox.appendChild(b);
}
function markPreset() {
  for (const b of presetBox.children) {
    const t = { ...DEFAULTS, ...PRESETS[b.dataset.name] };
    b.setAttribute("aria-pressed", Object.keys(t).every((k) => Math.abs(t[k] - params[k]) < 1e-9));
  }
}

// ---------- three ----------
const canvas = $("view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 1, 4000); camera.up.set(0, 0, 1);
const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.dampingFactor = 0.12;
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.5));
const key = new THREE.DirectionalLight(0xffffff, 1.9); scene.add(key);
const partMat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
const edgeMat = new THREE.LineBasicMaterial();
const boardMat = new THREE.MeshStandardMaterial({ roughness: 0.9, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
const boardEdgeMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.5 });
const partGroup = new THREE.Group(), boardGroup = new THREE.Group(); scene.add(partGroup, boardGroup);
let dirty = true;
controls.addEventListener("change", () => (dirty = true));
function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
function applyTheme() {
  partMat.color.set(css("--part")); edgeMat.color.set(css("--part-edge"));
  boardMat.color.set(css("--board")); boardEdgeMat.color.set(css("--part-edge")); dirty = true;
}
applyTheme();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
function resize() {
  const r = canvas.parentElement.getBoundingClientRect(); if (!r.width || !r.height) return;
  renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); dirty = true;
}
new ResizeObserver(resize).observe(canvas.parentElement); resize();
(function loop() { requestAnimationFrame(loop); if (controls.update() || dirty) { key.position.copy(camera.position).add(new THREE.Vector3(40, -30, 120)); renderer.render(scene, camera); dirty = false; } })();

function toThree(shape, mat, lineMat, tol) {
  const m = shape.mesh({ tolerance: tol, angularTolerance: 12 });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(m.vertices, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(m.normals, 3));
  g.setIndex(m.triangles);
  const out = [new THREE.Mesh(g, mat)];
  const e = shape.meshEdges({ tolerance: tol, angularTolerance: 12 });
  const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(e.lines, 3));
  out.push(new THREE.LineSegments(lg, lineMat));
  return out;
}
function fill(group, objs) { for (const o of [...group.children]) { o.geometry.dispose(); group.remove(o); } for (const o of objs) group.add(o); dirty = true; }
function frame() {
  const l = layout(params), depth = totalDepth(params);
  const r = Math.hypot(l.W, l.H, depth) / 2;
  const d = (r / Math.sin((camera.fov * Math.PI) / 360)) * (camera.aspect < 1 ? 1 / camera.aspect : 1) * 1.02;
  controls.target.set(0, 0, depth / 2);
  camera.position.copy(new THREE.Vector3(0.5, -0.72, 0.62).normalize().multiplyScalar(d)).add(controls.target);
  camera.near = d / 50; camera.far = d * 20; camera.updateProjectionMatrix(); dirty = true;
}
$("reset-view").addEventListener("click", frame);

// ---------- build ----------
let ready = false, current = null, timer = 0, pendingFrame = true;
const status = (t, cls = "") => { $("status").textContent = t; $("status").className = "status " + cls; };
function schedule(reframe) {
  try { localStorage.setItem(KEY, JSON.stringify(params)); } catch (e) {}
  pendingFrame = pendingFrame || !!reframe; renderInfo();
  if (!ready) return;
  clearTimeout(timer); status("Building…", "busy"); timer = setTimeout(rebuild, 180);
}
function renderInfo() {
  const l = layout(params), depth = totalDepth(params);
  $("o-plate").textContent = `${fmt(l.W)} × ${fmt(l.H)} × ${fmt(params.plateT)} mm`;
  $("o-count").textContent = `${l.hooks.length} hook${l.hooks.length > 1 ? "s" : ""}, ${l.pegs.length} peg${l.pegs.length === 1 ? "" : "s"}`;
  $("o-depth").textContent = `${fmt(depth)} mm`;
  $("o-behind").textContent = `${fmt(depth - params.plateT - BOARD.t)} mm`;
  $("o-clear").textContent = `${fmt(BOARD.slotH - params.neckH - params.drop)} mm`;
  const msgs = check(params), box = $("checks"); box.textContent = "";
  for (const m of msgs) { const li = document.createElement("li"); li.className = m.level; li.textContent = m.text; box.appendChild(li); }
  box.hidden = msgs.length === 0;
  const blocked = msgs.some((m) => m.level === "bad");
  for (const b of document.querySelectorAll("[data-export]")) b.disabled = blocked || !current || !canSave;
  return blocked;
}
const fmt = (n) => (Math.round(n * 100) / 100).toString();
function rebuild() {
  if (renderInfo()) { status("Fix the settings marked below to build.", "bad"); return; }
  const t0 = performance.now();
  try {
    const shape = buildMount(params);
    fill(partGroup, toThree(shape, partMat, edgeMat, 0.02));
    current = shape;
    const vol = measureVolume(shape) / 1000;
    $("o-vol").textContent = `${vol.toFixed(1)} cm³`;
    let fit = "";
    try {
      const board = buildBoard(params);
      fill(boardGroup, toThree(board, boardMat, boardEdgeMat, 0.05));
      let v = 0; try { v = measureVolume(shape.clone().intersect(board)); } catch (e) { v = 0; }
      $("o-fit").textContent = v > 0.01 ? `Collides with board (${v.toFixed(1)} mm³)` : "Clear when seated";
      $("o-fit").className = v > 0.01 ? "pill bad" : "pill good";
    } catch (e) { $("o-fit").textContent = "Not checked"; $("o-fit").className = "pill"; }
    if (pendingFrame) { frame(); pendingFrame = false; }
    status(`Built in ${Math.round(performance.now() - t0)} ms`, "ok");
  } catch (e) {
    console.error(e); status("These settings do not produce a valid solid. Try a preset, then change one value at a time.", "bad");
  }
  renderInfo();
}
$("show-board").addEventListener("change", (e) => { boardGroup.visible = e.target.checked; dirty = true; });

// ---------- export ----------
let canSave = false, downloads = null;
// Self-hosted (no claude runtime): save with an ordinary browser download.
const browserSave = { save: async ({ filename, data }) => {
  const url = URL.createObjectURL(new Blob([data], { type: "application/octet-stream" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
} };
const usePromise = window.claude && window.claude.use ? window.claude.use("downloads").catch(() => null) : Promise.resolve(browserSave);
usePromise.then((d) => {
  downloads = d; canSave = !!d;
  $("save-note").textContent = d ? "STEP keeps true faces and cylinders, so Fusion imports it as a solid body you can Join or Combine." :
    "Saving files is not available in this view. Open this page in claude.ai on a computer to export.";
  renderInfo();
});
function fileName(ext) {
  const l = layout(params);
  return `skadis-mount-${params.hooks}hook-${fmt(l.W)}x${fmt(l.H)}x${fmt(params.plateT)}.${ext}`.replace(/(\d)\.(\d)/g, "$1p$2").replace(/p(step|stl)$/, ".$1");
}
for (const b of document.querySelectorAll("[data-export]")) b.addEventListener("click", async () => {
  if (!current || !downloads) return;
  const ext = b.dataset.export;
  try {
    const blob = ext === "step" ? current.blobSTEP() : current.blobSTL({ binary: true, tolerance: 0.01, angularTolerance: 5 });
    await downloads.save({ filename: fileName(ext), data: blob });
    status(`Saved ${fileName(ext)}`, "ok");
  } catch (e) {
    const c = e && e.code;
    if (c === "declined") status("Save cancelled.");
    else if (c === "rate_limited") status("A save prompt is already open. Answer it, then try again.", "bad");
    else if (c === "host_unavailable") status("This app cannot save files. Open the page in a browser on a computer.", "bad");
    else if (c === "rejected_extension" || c === "extension_not_enabled") status(`${ext.toUpperCase()} files cannot be saved from this view.`, "bad");
    else { console.error(e); status("Could not save the file. Try again.", "bad"); }
  }
});

// ---------- boot ----------
syncInputs(); markPreset(); renderInfo();
status("Loading CAD kernel (about 23 MB, first load is slowest)…", "busy");
opencascade({ locateFile: () => new URL("replicad_single.wasm", document.baseURI).href })
  .then((OC) => { setOC(OC); ready = true; $("stage").classList.add("ready"); rebuild(); })
  .catch((e) => { console.error(e); status("The CAD kernel failed to load. Reload the page to try again.", "bad"); });
window.__skadis = { params: () => params, built: () => !!current };
