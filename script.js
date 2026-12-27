const { Engine, Runner, Bodies, Body, Composite, Mouse, MouseConstraint, Query } = Matter;

// ── Config ──────────────────────────────────────────────────────────────────
const WORDS = [
  "Hello!", "Physics", "Gravity", "Drag Me", "Matter.js",
  "Woah!", "Fun!", "Bounce", "Anti", "Gravity",
  "Click", "Play", "Oops!", "Zoom!", "Spin",
  "React", "Vite", "Code", "Build", "Create",
];

const COLORS = [
  "#4285F4", "#EA4335", "#FBBC05", "#34A853",
  "#9B59B6", "#E67E22", "#1ABC9C", "#E91E63",
  "#00BCD4", "#FF5722", "#607D8B", "#795548",
];

// ── State ────────────────────────────────────────────────────────────────────
const elements = [];       // { body, text, color, width, height }
let gravityState = "down"; // "down" | "up" | "zero"

// ── Canvas & Context ─────────────────────────────────────────────────────────
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const controls = document.getElementById("controls");
const view = { width: 0, height: 0, floor: 0 }; // CSS pixels; floor sits above the buttons

function resizeCanvas() {
  const dpr   = window.devicePixelRatio || 1;
  view.width  = canvas.clientWidth;
  view.height = canvas.clientHeight;
  view.floor  = controls.offsetTop - 12;

  // Back the canvas with real device pixels so it stays sharp, but draw in CSS pixels
  canvas.width  = Math.round(view.width  * dpr);
  canvas.height = Math.round(view.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resizeCanvas();

// ── Matter.js Engine ─────────────────────────────────────────────────────────
const engine = Engine.create({ gravity: { x: 0, y: 1 } });
const runner  = Runner.create();

function buildWalls() {
  const W = view.width;
  const H = view.floor;
  const T = 200; // thick, so fast elements can't pass through
  const opts = { isStatic: true, restitution: 0.6, friction: 0.1 };
  return [
    Bodies.rectangle(W / 2,     H + T / 2, W * 2, T, opts),   // ground
    Bodies.rectangle(W / 2,     -T / 2,    W * 2, T, opts),   // ceiling
    Bodies.rectangle(-T / 2,    H / 2,     T, H * 2, opts),   // left wall
    Bodies.rectangle(W + T / 2, H / 2,     T, H * 2, opts),   // right wall
  ];
}
let walls = buildWalls();
Composite.add(engine.world, walls);

// Move a body back inside the walls if any part of it is outside
function keepInside(body) {
  const { min, max } = body.bounds;
  const dx = min.x < 0 ? -min.x : Math.min(0, view.width - max.x);
  const dy = min.y < 0 ? -min.y : Math.min(0, view.floor - max.y);
  Body.translate(body, { x: dx, y: dy });
}

// ── Mouse Drag ───────────────────────────────────────────────────────────────
const mouse           = Mouse.create(canvas);
const mouseConstraint = MouseConstraint.create(engine, {
  mouse,
  constraint: { stiffness: 0.2, render: { visible: false } },
});
Composite.add(engine.world, mouseConstraint);

// Matter.js reads canvas pixels; this converts them back to CSS pixels
function syncMouseScale() {
  mouse.pixelRatio = canvas.width / view.width;
}
syncMouseScale();

window.addEventListener("resize", () => {
  resizeCanvas();
  syncMouseScale();
  Composite.remove(engine.world, walls);
  walls = buildWalls();
  Composite.add(engine.world, walls);
  elements.forEach(el => keepInside(el.body));
});

// ── Helpers ───────────────────────────────────────────────────────────────────
function measureText(text) {
  const tmp = document.createElement("canvas");
  const c   = tmp.getContext("2d");
  c.font    = "bold 16px Inter, sans-serif";
  return {
    width:  c.measureText(text).width + 32,
    height: 42,
  };
}

function randomItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function addElement(x, y) {
  const text  = randomItem(WORDS);
  const color = randomItem(COLORS);
  const { width, height } = measureText(text);

  const px = x  ?? Math.random() * (view.width - width) + width / 2;
  const py = y  ?? 0; // keepInside() moves it just below the ceiling

  const body = Bodies.rectangle(px, py, width, height, {
    restitution: 0.6,
    friction:    0.1,
    frictionAir: 0.02,
    chamfer:     { radius: height / 2 },
    angle:       (Math.random() - 0.5) * 0.4,
  });

  keepInside(body);
  Composite.add(engine.world, body);
  elements.push({ body, text, color, width, height });
  updateCounter();
}

function clearAll() {
  elements.forEach(el => Composite.remove(engine.world, el.body));
  elements.length = 0;
  updateCounter();
}

function explode() {
  const cx = view.width / 2;
  const cy = view.floor / 2;
  elements.forEach(el => {
    const dx   = el.body.position.x - cx;
    const dy   = el.body.position.y - cy;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;
    const f    = 0.08 / dist;
    Body.applyForce(el.body, el.body.position, { x: dx * f, y: dy * f });
  });
}

function updateCounter() {
  document.getElementById("counter").textContent =
    `${elements.length} element${elements.length !== 1 ? "s" : ""}`;
}

// ── Gravity toggle ────────────────────────────────────────────────────────────
const btnGravity = document.getElementById("btn-gravity");

function cycleGravity() {
  if (gravityState === "down")  gravityState = "up";
  else if (gravityState === "up") gravityState = "zero";
  else gravityState = "down";

  const labels = { down: "⬇ Gravity Down", up: "⬆ Gravity Up", zero: "⬟ Zero Gravity" };
  btnGravity.textContent = labels[gravityState];
}
btnGravity.addEventListener("click", cycleGravity);

// ── Button bindings ───────────────────────────────────────────────────────────
document.getElementById("btn-explode").addEventListener("click", explode);
document.getElementById("btn-add").addEventListener("click", () => addElement());
document.getElementById("btn-clear").addEventListener("click", clearAll);

// ── Click / tap empty space to spawn ──────────────────────────────────────────
// Pointer events cover mouse, touch and pen. (Matter.js cancels touch events on
// the canvas, so "click" never fires for taps.)
const TAP_DISTANCE = 10; // px the pointer may move and still count as a tap
let press = null;        // where the current press began, or null if it hit a pill

canvas.addEventListener("pointerdown", e => {
  if (!e.isPrimary || e.button !== 0) return;
  const point = { x: e.clientX, y: e.clientY };
  const onPill = Query.point(elements.map(el => el.body), point).length > 0;
  press = onPill ? null : point;
});

canvas.addEventListener("pointerup", e => {
  if (!e.isPrimary || !press) return;
  const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y);
  press = null;
  if (moved <= TAP_DISTANCE) addElement(e.clientX, e.clientY);
});

// Let go of a dragged pill even when released outside the canvas
function releaseDrag() {
  mouse.button = -1;
}
window.addEventListener("pointerup", releaseDrag);
window.addEventListener("pointercancel", () => {
  press = null;
  releaseDrag();
});

// ── Seed initial elements ─────────────────────────────────────────────────────
for (let i = 0; i < 12; i++) {
  const text  = WORDS[i % WORDS.length];
  const color = COLORS[i % COLORS.length];
  const { width, height } = measureText(text);
  const x = Math.random() * (view.width - width) + width / 2;
  const y = Math.random() * (view.floor * 0.6) + 50;

  const body = Bodies.rectangle(x, y, width, height, {
    restitution: 0.6,
    friction:    0.1,
    frictionAir: 0.02,
    chamfer:     { radius: height / 2 },
    angle:       (Math.random() - 0.5) * 0.6,
  });
  keepInside(body);
  Composite.add(engine.world, body);
  elements.push({ body, text, color, width, height });
}
updateCounter();

// ── Render loop ───────────────────────────────────────────────────────────────
function drawPill(ctx, x, y, angle, w, h, color, text) {
  const r = h / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // pill shape
  ctx.beginPath();
  ctx.moveTo(-w / 2 + r, -h / 2);
  ctx.lineTo( w / 2 - r, -h / 2);
  ctx.arc(    w / 2 - r,  0, r, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(-w / 2 + r,  h / 2);
  ctx.arc(   -w / 2 + r,  0, r,  Math.PI / 2, 3 * Math.PI / 2);
  ctx.closePath();

  // shadow then fill
  ctx.shadowColor   = "rgba(0,0,0,0.3)";
  ctx.shadowBlur    = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle     = color;
  ctx.fill();

  // label
  ctx.shadowColor = "transparent";
  ctx.font        = "bold 16px Inter, sans-serif";
  ctx.fillStyle   = "#ffffff";
  ctx.textAlign   = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, 0);

  ctx.restore();
}

function render() {
  // sync gravity
  engine.gravity.y = gravityState === "down" ? 1 : gravityState === "up" ? -1 : 0;

  // clear
  ctx.clearRect(0, 0, view.width, view.height);

  // draw each element
  for (const el of elements) {
    const { x, y } = el.body.position;
    drawPill(ctx, x, y, el.body.angle, el.width, el.height, el.color, el.text);
  }

  requestAnimationFrame(render);
}

Runner.run(runner, engine);
render();
