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

const MAX_ELEMENTS = 150; // upper limit; small screens get fewer (see maxElements)

// ── State ────────────────────────────────────────────────────────────────────
const elements = [];       // { body, text, color, width, height, sprite }
let gravityState = "down"; // "down" | "up" | "zero"
let pieces = [];           // page parts while fallen: { el, body, home, width, height }

// ── Canvas & Context ─────────────────────────────────────────────────────────
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const controls = document.getElementById("controls");
const view = { width: 0, height: 0, floor: 0 }; // CSS pixels; floor sits above the buttons

function resizeCanvas() {
  const dpr   = window.devicePixelRatio || 1;
  view.width  = canvas.clientWidth;
  view.height = canvas.clientHeight;
  view.floor  = pieces.length ? view.height : controls.offsetTop - 12;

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

// Fit the canvas, walls and everything inside them to the current window
function updateLayout() {
  resizeCanvas();
  syncMouseScale();
  Composite.remove(engine.world, walls);
  walls = buildWalls();
  Composite.add(engine.world, walls);
  trimElements();
  measurePieces();
  [...elements, ...pieces].forEach(item => keepInside(item.body));
}
window.addEventListener("resize", updateLayout);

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

function addElement(x, y, text = randomItem(WORDS), color = randomItem(COLORS)) {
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
  trimElements();
}

// How many pills fit: about half the screen area, at roughly 3600 px² each
function maxElements() {
  return Math.min(MAX_ELEMENTS, Math.floor(view.width * view.height * 0.5 / 3600));
}

// Over the limit, drop the oldest pills (but never the one being dragged)
function trimElements() {
  while (elements.length > maxElements()) {
    const i = elements.findIndex(el => el.body !== mouseConstraint.body);
    Composite.remove(engine.world, elements[i].body);
    elements.splice(i, 1);
  }
  updateCounter();
}

function clearAll() {
  elements.forEach(el => Composite.remove(engine.world, el.body));
  elements.length = 0;
  updateCounter();
}

// Blast everything away from the center: closer means faster. Anything that would
// be pushed into the surface it rests on is launched off that surface instead.
function explode() {
  const cx = view.width / 2;
  const cy = view.floor / 2;
  const reach = Math.hypot(cx, cy);
  const g = engine.gravity.y;
  [...elements, ...pieces].forEach(({ body }) => {
    const dx    = body.position.x - cx;
    const dy    = body.position.y - cy;
    const dist  = Math.hypot(dx, dy) || 1;
    const speed = 28 - 14 * Math.min(dist / reach, 1);
    const dirY  = g === 0 ? dy / dist : -g * Math.abs(dy / dist);
    Body.setVelocity(body, { x: (dx / dist) * speed, y: dirY * speed - g * 6 });
    Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.4);
  });
}

function updateCounter() {
  const full = elements.length >= maxElements() ? " (max)" : "";
  document.getElementById("counter").textContent =
    `${elements.length} element${elements.length !== 1 ? "s" : ""}${full}`;
}

// ── Gravity toggle ────────────────────────────────────────────────────────────
const btnGravity = document.getElementById("btn-gravity");

function cycleGravity() {
  if (gravityState === "down")  gravityState = "up";
  else if (gravityState === "up") gravityState = "zero";
  else gravityState = "down";

  const labels = { down: "⬇ Gravity Down", up: "⬆ Gravity Up", zero: "⬟ Zero Gravity" };
  btnGravity.textContent = labels[gravityState];
  measurePieces(); // the new label changes the button's size
}
btnGravity.addEventListener("click", cycleGravity);

// ── Falling page ──────────────────────────────────────────────────────────────
// The real title, word box and buttons become physics bodies. Each keeps its
// place in the page layout and is moved with a CSS transform, so buttons still work.
const btnDrop = document.getElementById("btn-drop");
const pageParts = document.querySelectorAll("#title-overlay > *, #controls > button");
let returnTimer;

function dropPage() {
  clearTimeout(returnTimer);
  document.body.classList.remove("returning");
  document.body.classList.add("fallen");
  btnDrop.textContent = "↺ Restore Page";

  pieces = [...pageParts].map(el => {
    el.style.transform = "none"; // measure at rest, without hover or return motion
    return { el };
  });
  pieces.forEach(piece => {
    const { left, top, width, height } = piece.el.getBoundingClientRect();
    const home = { x: left + width / 2, y: top + height / 2 };
    const body = Bodies.rectangle(home.x, home.y, width, height, {
      restitution: 0.4,
      friction:    0.1,
      frictionAir: 0.02,
      // buttons and the word box are pill-shaped; text blocks are plain boxes
      ...(piece.el.matches("button, form") && { chamfer: { radius: height / 2 } }),
    });
    Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.08);
    Object.assign(piece, { body, home, width, height });
  });
  Composite.add(engine.world, pieces.map(p => p.body));
  updateLayout(); // the floor drops to the bottom of the window
}

function restorePage() {
  Composite.remove(engine.world, pieces.map(p => p.body));
  releaseDrag();
  document.body.classList.replace("fallen", "returning");
  btnDrop.textContent = "⤵ Drop Page";
  pieces.forEach(p => { p.el.style.transform = ""; }); // CSS animates it home
  pieces = [];
  returnTimer = setTimeout(() => document.body.classList.remove("returning"), 700);
  updateLayout();
}

// Re-read resting places and sizes after the layout changes under fallen parts
function measurePieces() {
  pieces.forEach(p => { p.el.style.transform = "none"; });
  pieces.forEach(p => {
    const { left, top, width, height } = p.el.getBoundingClientRect();
    p.home = { x: left + width / 2, y: top + height / 2 };
    if (width !== p.width || height !== p.height) {
      const angle = p.body.angle;
      Body.setAngle(p.body, 0);
      Body.scale(p.body, width / p.width, height / p.height);
      Body.setAngle(p.body, angle);
      Object.assign(p, { width, height });
    }
  });
  drawPieces();
}

function drawPieces() {
  for (const { el, body, home } of pieces) {
    el.style.transform =
      `translate(${body.position.x - home.x}px, ${body.position.y - home.y}px) rotate(${body.angle}rad)`;
  }
}

btnDrop.addEventListener("click", () => pieces.length ? restorePage() : dropPage());
window.addEventListener("keydown", e => {
  if (e.key === "Escape" && pieces.length) restorePage();
});

// Fallen parts sit above the canvas, so pass their presses on to Matter.js
let partPress = null; // where a press on a fallen part began
let partDragged = false;

pageParts.forEach(el => el.addEventListener("pointerdown", e => {
  partDragged = false;
  if (!pieces.length || !e.isPrimary || e.button !== 0) return;
  partPress = { x: e.clientX, y: e.clientY };
  moveMouse(e);
  mouse.button = 0;
}));

function moveMouse(e) {
  mouse.position.x = e.clientX;
  mouse.position.y = e.clientY;
}

// Follow the pointer everywhere, so a drag doesn't stall while over the page parts
window.addEventListener("pointermove", e => {
  if (!e.isPrimary || mouse.button !== 0) return;
  moveMouse(e);
  if (partPress && Math.hypot(e.clientX - partPress.x, e.clientY - partPress.y) > TAP_DISTANCE) {
    partDragged = true;
  }
});

// Throwing a button shouldn't also press it (detail is 0 for keyboard presses)
window.addEventListener("click", e => {
  if (partDragged && e.detail !== 0) {
    e.preventDefault();
    e.stopPropagation();
  }
  partDragged = false;
}, true);

// ── Word box ──────────────────────────────────────────────────────────────────
const wordInput = document.getElementById("word-input");
document.getElementById("word-form").addEventListener("submit", e => {
  e.preventDefault();
  const word = wordInput.value.trim();
  if (word) addElement(undefined, undefined, word);
  wordInput.value = "";
});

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
  partPress = null;
}
window.addEventListener("pointerup", releaseDrag);
window.addEventListener("pointercancel", () => {
  press = null;
  releaseDrag();
});

// ── Seed initial elements ─────────────────────────────────────────────────────
for (let i = 0; i < 12; i++) {
  addElement(
    Math.random() * view.width,
    Math.random() * (view.floor * 0.6) + 50,
    WORDS[i % WORDS.length],
    COLORS[i % COLORS.length],
  );
}

// ── Render loop ───────────────────────────────────────────────────────────────
const SPRITE_PAD = 16; // room around the pill for its shadow

// Draw a pill once to its own small canvas. Shadows are slow to draw, so each
// frame reuses this image instead of drawing every pill from scratch.
function makeSprite({ text, color, width: w, height: h }, dpr) {
  const sprite = document.createElement("canvas");
  sprite.width  = Math.ceil((w + SPRITE_PAD * 2) * dpr);
  sprite.height = Math.ceil((h + SPRITE_PAD * 2) * dpr);
  sprite.dpr = dpr;

  const c = sprite.getContext("2d");
  c.scale(dpr, dpr);
  c.translate(SPRITE_PAD + w / 2, SPRITE_PAD + h / 2);

  // pill shape
  const r = h / 2;
  c.beginPath();
  c.arc( w / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2);
  c.arc(-w / 2 + r, 0, r,  Math.PI / 2, 3 * Math.PI / 2);
  c.closePath();

  // shadow then fill (shadow sizes ignore scale(), so apply dpr here)
  c.shadowColor   = "rgba(0,0,0,0.3)";
  c.shadowBlur    = 8 * dpr;
  c.shadowOffsetY = 3 * dpr;
  c.fillStyle     = color;
  c.fill();

  // label
  c.shadowColor  = "transparent";
  c.font         = "bold 16px Inter, sans-serif";
  c.fillStyle    = "#ffffff";
  c.textAlign    = "center";
  c.textBaseline = "middle";
  c.fillText(text, 0, 0);
  return sprite;
}

function drawPill(el) {
  const dpr = window.devicePixelRatio || 1;
  if (el.sprite?.dpr !== dpr) el.sprite = makeSprite(el, dpr);

  const { position, angle } = el.body;
  ctx.save();
  ctx.translate(position.x, position.y);
  ctx.rotate(angle);
  ctx.drawImage(el.sprite, -el.width / 2 - SPRITE_PAD, -el.height / 2 - SPRITE_PAD,
    el.sprite.width / dpr, el.sprite.height / dpr);
  ctx.restore();
}

function render() {
  // sync gravity
  engine.gravity.y = gravityState === "down" ? 1 : gravityState === "up" ? -1 : 0;

  // clear
  ctx.clearRect(0, 0, view.width, view.height);

  // draw each element
  elements.forEach(drawPill);
  drawPieces();

  requestAnimationFrame(render);
}

Runner.run(runner, engine);
render();
