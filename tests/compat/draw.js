// Draws one test in the page, and compares it with the expected pictures, or what is in a place of it with the expected answer.
// The settings are in `metadata.test` of its style.

import pixelmatch from "/pixelmatch/index.js";
import { compareAnswer } from "./answer.js";
import { readMap, readPicture, showPixels } from "./picture.js";

// The test fonts are on the page of the picture tests only. A missing font must not stop a page.
await Promise.all([document.fonts.load('48px "MapLibre Test CJK Serif"'), document.fonts.load('48px "MapLibre Test CJK Layer"')]).catch(() => {});

const LIMIT = 15_000; // milliseconds for one test
// Settings of a test that go to the map as they are.
const OPTIONS = ["maxPitch", "maxZoom", "fadeDuration", "localIdeographFontFamily", "crossSourceCollisions", "terrainSkirtLength"];
// Settings that switch on something of the map after it is made.
const SWITCHES = { debug: "showTileBoundaries", showOverdrawInspector: "showOverdrawInspector", showPadding: "showPadding",
  collisionDebug: "showCollisionBoxes" };

/** Something that our library does not have yet. */
class Missing extends Error {}

export async function draw({ style: text, expected, answer, ours, entry }) {
  const style = JSON.parse(text.replaceAll("local://", `${location.origin}/assets/`));
  const library = await import(entry);
  const test = { width: 512, height: 512, pixelRatio: 1, allowed: 0.00025, threshold: 0.1285, ...style.metadata?.test };
  const missing = [];
  const { warn } = console;
  console.warn = (text, ...rest) => {
    const found = /^Rhumb Map: not supported yet: (.*)/.exec(text);
    if (found) missing.push(found[1]); else warn(text, ...rest);
  };
  let map;
  try {
    const drawing = (async () => {
      if (test.addFakeCanvas) await paint(document.body.appendChild(Object.assign(document.createElement("canvas"), { id: test.addFakeCanvas.id })), test.addFakeCanvas.image);
      map = start(library, style, test, ours);
      // MapLibre's own runner does not listen to map "error" events: tests that expect one still draw and compare.
      await finish(map, test, ours, answer);
      return answer ? ask(map, style, test) : readMap(map, test);
    })();
    const late = new Promise((_, reject) => setTimeout(() => reject(new Error("took too long")), LIMIT));
    const got = await Promise.race([drawing, late]);
    if (missing.length > 0) throw new Missing(missing[0]);
    return answer ? compareAnswer(got, answer) : await compare(got, expected, test);
  } catch (error) {
    if (missing.length > 0) return { result: "missing", why: missing[0] };
    if (error instanceof Missing) return { result: "missing", why: error.message };
    return { result: "error", why: String(error?.message ?? error) };
  } finally {
    console.warn = warn;
    map?.remove();
    document.getElementById(test.addFakeCanvas?.id)?.remove();
  }
}

function start(library, style, test, ours) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = `width: ${test.width}px; height: ${test.height}px`;
  const options = { container, style, interactive: false, attributionControl: false, pixelRatio: test.pixelRatio };
  for (const name of OPTIONS) if (name in test) options[name] = test[name];
  const drawing = { antialias: test.antialias ?? false, preserveDrawingBuffer: true };
  if (ours) return new library.Map({ fadeDuration: 0, localIdeographFontFamily: false, ...options, ...drawing });
  library.setWorkerUrl?.("/library/dist/maplibre-gl-worker.mjs");
  return new library.Map({ fadeDuration: 0, localIdeographFontFamily: false, maxCanvasSize: [8192, 8192], ...options,
    canvasContextAttributes: drawing });
}

async function finish(map, test, ours, answer) {
  let idle = false;
  map.on("idle", () => { idle = true; });
  if (!ours) map.repaint = test.continuesRepaint ?? true;
  for (const [setting, name] of Object.entries(SWITCHES)) {
    if (!test[setting] || answer) continue; // They do not change what is in a place.
    if (!(name in map)) throw new Missing(`map.${name}`);
    if (setting !== "collisionDebug") map[name] = true;
  }
  await map.once("load");
  const operations = [...(test.operations ?? [])];
  // The others wait until nothing fades any more.
  const clock = operations.every(([name, time]) => name !== "idle" && (name !== "wait" || typeof time === "number")) && new Clock();
  try { await follow(map, test, ours, answer, operations, clock, () => idle); } finally { if (clock) clock.stop(); }
}

/** Time for the pictures of a map, which only goes on when a test says so. So a slow computer draws the same. What the map asked for comes meanwhile. */
class Clock {
  #real = window.requestAnimationFrame;
  #now = performance.now();
  constructor() { window.requestAnimationFrame = (run) => this.#real.call(window, () => run(this.#now)); }
  add(time) { this.#now += time; }
  stop() { window.requestAnimationFrame = this.#real; }
}

async function follow(map, test, ours, answer, operations, clock, isIdle) {
  if (test.collisionDebug) {
    map.showCollisionBoxes = true;
    operations.push(["wait"]);
  }
  for (const [name, ...given] of operations) {
    if (name === "wait" && given.length === 0) while (!map.loaded()) await map.once("render");
    else if (name === "wait" && typeof given[0] === "string") await map.once(given[0]);
    else if (name === "wait") { await sleep(given[0]); if (clock) clock.add(given[0]); await render(map); }
    else if (name === "sleep") await sleep(given[0]);
    else if (name === "idle") { map.repaint = false; if (!isIdle()) await map.once("idle"); }
    else if (name === "setStyle") map.setStyle(await styleAt(given[0]), ours ? undefined : { localIdeographFontFamily: false });
    else if (name === "updateFakeCanvas") {
      // What the canvas has when it pauses is drawn, and what comes later is not.
      const [canvas, source] = [document.getElementById(test.addFakeCanvas.id), map.getSource(given[0])];
      source.play();
      await paint(canvas, given[1]);
      source.pause();
      await paint(canvas, given[2]);
      await render(map);
    } else if (name === "addImage") await addImage(map, ...given);
    else if (name === "addCustomLayer") { map.addLayer(customLayer(given[0]), given[1]); await render(map); }
    else if (name === "pauseTiles" || name === "resumeTiles") {
      const on = name === "pauseTiles";
      if (map._pauseTiles) map._pauseTiles(given[0], on);
      else (on ? map.style.tileManagers[given[0]].pause() : map.style.tileManagers[given[0]].resume());
    } else if (typeof map[name] === "function") map[name](...given);
    else throw new Missing(`${name}()`);
  }
}

function ask(map, { metadata }, test) {
  if (!test.queryGeometry) return [];
  return map.queryRenderedFeatures(test.queryGeometry, test.queryOptions ?? {}).map((feature) => {
    const { layer, ...rest } = JSON.parse(JSON.stringify(feature.toJSON?.() ?? feature));
    return metadata.skipLayerDelete ? { layer, ...rest } : rest;
  });
}

/** The tests go on as if the style is there at once, so download it first. */
const styleAt = async (style) => typeof style === "string" ? (await fetch(style)).json() : style;

const sleep = (time) => new Promise((resolve) => setTimeout(resolve, time));

async function render(map) {
  const done = map.once("render");
  map.triggerRepaint();
  await done;
}

async function addImage(map, name, address, options = {}) {
  if (!map.addImage) throw new Missing("addImage()");
  map.addImage(name, await loadImage(address), options);
}

async function loadImage(address) {
  const image = new Image();
  image.src = `/assets/${address.replace(/^\.?\//, "")}`;
  await image.decode();
  return image;
}

async function paint(canvas, address) {
  const image = await loadImage(address);
  Object.assign(canvas, { width: image.width, height: image.height });
  canvas.getContext("2d").drawImage(image, 0, 0);
}

const RED = `#version 300 es
precision mediump float;
out vec4 color;
void main() { color = vec4(1.0, 0.0, 0.0, 1.0); }`;

function program(gl, place, paint) {
  const made = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, place], [gl.FRAGMENT_SHADER, paint]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  return made;
}

class NullIsland {
  id = "null-island";
  type = "custom";
  renderingMode = "2d";
  onAdd(map, gl) {
    this.screen = program(gl, `#version 300 es
uniform mat4 matrix;
void main() { gl_Position = matrix * vec4(0.5, 0.5, 0.0, 1.0); gl_PointSize = 20.0; }`, RED);
    this.tile = program(gl, `#version 300 es
uniform float size;
void main() { gl_Position = vec4(0.0, 0.0, 0.0, 1.0); gl_PointSize = size; }`, RED);
  }
  render(gl, options) {
    gl.useProgram(this.screen);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.screen, "matrix"), false, options.defaultProjectionData.mainMatrix);
    gl.drawArrays(gl.POINTS, 0, 1);
  }
  renderToTerrainTile(gl, options) {
    gl.useProgram(this.tile);
    gl.uniform1f(gl.getUniformLocation(this.tile, "size"), options.width * 5 / 256);
    gl.drawArrays(gl.POINTS, 0, 1);
  }
}

class UnbindUniformBuffers {
  id = "unbind-uniform-buffers";
  type = "custom";
  renderingMode = "2d";
  render(gl) {
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, null);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  }
}

class Tent3d {
  id = "tent-3d";
  type = "custom";
  renderingMode = "3d";
  onAdd(map, gl) {
    this.program = program(gl, `#version 300 es
uniform mat4 matrix;
layout(location = 0) in vec3 point;
void main() { gl_Position = matrix * vec4(point, 1.0); }`, RED);
    const [x0, x1, south, north, middle, height] = [0.485, 0.495, 0.51, 0.49, 0.50, 400000 / 40030228.884];
    const a = [x0, south, 0], b = [x1, south, 0], c = [x1, north, 0], d = [x0, north, 0];
    const r0 = [x0, middle, height], r1 = [x1, middle, height];
    const faces = [[a, b, r1], [a, r1, r0], [d, c, r1], [d, r1, r0]];
    this.vertices = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(faces.flat(2)), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }
  render(gl, options) {
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.program, "matrix"), false, options.defaultProjectionData.mainMatrix);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 12);
  }
}

function customLayer(name) {
  if (name === "null-island") return new NullIsland();
  if (name === "unbind-uniform-buffers") return new UnbindUniformBuffers();
  if (name === "tent-3d") return new Tent3d();
  throw new Missing(`custom layer "${name}"`);
}

/** Close enough to one of the pictures is enough: some have several, for different computers. */
async function compare(got, expected, test) {
  const width = Math.floor(test.reportWidth ?? test.width * test.pixelRatio);
  const height = Math.floor(test.reportHeight ?? test.height * test.pixelRatio);
  if (got.width !== width || got.height !== height) {
    return { result: "error", why: `the picture is ${got.width} by ${got.height}, not ${width} by ${height}` };
  }
  let best;
  for (const address of expected) {
    const wanted = await readPicture(address);
    if (wanted.width !== width || wanted.height !== height) continue;
    const differs = new Uint8Array(got.data.length);
    const part = pixelmatch(got.data, wanted.data, differs, width, height, { threshold: test.threshold }) / (width * height);
    if (!best || part < best.part) best = { part, wanted, differs };
  }
  if (!best) return { result: "error", why: "there is no expected picture of this size" };
  if (best.part <= test.allowed) return { result: "pass" };
  return {
    result: "differs",
    why: `${(100 * best.part).toFixed(3)}% of the pixels, and ${(100 * test.allowed).toFixed(3)}% is allowed`,
    pictures: { wanted: showPixels(best.wanted), got: showPixels(got), differs: showPixels({ ...got, data: best.differs }) },
  };
}
