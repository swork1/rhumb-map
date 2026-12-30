import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

const FULLSCREEN = `#version 300 es
precision mediump float;
uniform vec4 tint;
out vec4 color;
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
  color = tint;
}`;

test("a custom layer gets f64 matrices and the fields of its camera", async () => {
  const got = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const map = new Map({ container, style: { version: 8, sources: {}, layers: [] }, center: [0, 0], zoom: 0, pixelRatio: 1, interactive: false, attributionControl: false });
    await map.once("load");
    class Matrix4 { fromArray(array) { this.elements = new Float32Array(array); return this; } }
    let seen, uniform, error, copied;
    map.addLayer({
      id: "mine", type: "custom",
      render(gl, second) {
        seen = second;
        if (!this.program) {
          const program = gl.createProgram();
          for (const [kind, text] of [[gl.VERTEX_SHADER, `#version 300 es
uniform mat4 matrix;
void main() { gl_Position = matrix * vec4(0.0, 0.0, 0.0, 1.0); }`], [gl.FRAGMENT_SHADER, `#version 300 es
precision mediump float;
out vec4 color;
void main() { color = vec4(1.0); }`]]) {
            const shader = gl.createShader(kind);
            gl.shaderSource(shader, text); gl.compileShader(shader); gl.attachShader(program, shader);
          }
          gl.linkProgram(program);
          this.program = program;
          this.at = gl.getUniformLocation(program, "matrix");
        }
        gl.useProgram(this.program);
        gl.uniformMatrix4fv(this.at, false, second);
        uniform = [...gl.getUniform(this.program, this.at)];
        error = gl.getError();
        copied = [...new Matrix4().fromArray(second).elements];
      },
    });
    await map.once("idle");
    const project = (m, x, y, z) => [0, 1, 2, 3].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
    const center = project(seen.defaultProjectionData.mainMatrix, 0.5, 0.5, 0);
    const high = project(seen.defaultProjectionData.mainMatrix, 0.5, 0.5, 0.01);
    const side = project(seen.defaultProjectionData.mainMatrix, 0.6, 0.5, 0);
    const above = project(seen.defaultProjectionData.mainMatrix, 0.6, 0.5, 0.01);
    const world = project(seen.modelViewProjectionMatrix, 256, 256, 0);
    const result = {
      arrays: [seen, seen.modelViewProjectionMatrix, seen.projectionMatrix, seen.defaultProjectionData.mainMatrix, seen.defaultProjectionData.fallbackMatrix].map((m) => [Array.isArray(m), m.length, m.every(Number.isFinite)]),
      fallback: seen.defaultProjectionData.fallbackMatrix.every((v, i) => v === seen.defaultProjectionData.mainMatrix[i]),
      same: seen.defaultProjectionData.mainMatrix === seen && uniform.every((v, i) => v === Math.fround(seen[i])) && copied.every((v, i) => v === Math.fround(seen[i])) && error === 0,
      fields: [seen.nearZ, seen.farZ, seen.fov],
      omitted: ["shaderData", "getProjectionData", "renderTerrainHeightMap"].filter((name) => name in seen),
      center: [center[0] / center[3], center[1] / center[3]],
      up: high[3] < center[3] && Math.abs(above[0] / above[3]) > Math.abs(side[0] / side[3]),
      world: [world[0] / world[3], world[1] / world[3]],
    };
    map.remove();
    return result;
  });
  assert.deepEqual(got.arrays, [[true, 16, true], [true, 16, true], [true, 16, true], [true, 16, true], [true, 16, true]]);
  assert.equal(got.fallback, true);
  assert.equal(got.same, true);
  assert.ok(got.fields[0] > 0 && got.fields[1] > got.fields[0] && got.fields[2] > 0.1 && got.fields[2] < 2, `${got.fields}`);
  assert.deepEqual(got.omitted, []);
  assert.ok(Math.abs(got.center[0]) < 1e-6 && Math.abs(got.center[1]) < 1e-6, `${got.center}`);
  assert.equal(got.up, true);
  assert.ok(Math.abs(got.world[0]) < 1e-6 && Math.abs(got.world[1]) < 1e-6, `${got.world}`);
});

test("prerender runs before anything is drawn and puts the graphics card back", async () => {
  const got = await browser.run(async ({ Map }, { source }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const map = new Map({ container, style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "white" } }] }, center: [0, 0], zoom: 0, pixelRatio: 1, fadeDuration: 0, interactive: false, attributionControl: false, preserveDrawingBuffer: true });
    await map.once("load");
    const gl = map.getCanvas().getContext("webgl2");
    const pixel = () => { const p = new Uint8Array(4); gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return [...p]; };
    const order = [];
    let draw;
    const make = (context) => {
      const program = context.createProgram();
      for (const [kind, text] of [[context.VERTEX_SHADER, source], [context.FRAGMENT_SHADER, `#version 300 es
precision mediump float;
out vec4 color;
void main() { color = vec4(1.0, 0.0, 0.0, 1.0); }`]]) {
        const shader = context.createShader(kind);
        context.shaderSource(shader, text); context.compileShader(shader); context.attachShader(program, shader);
      }
      context.linkProgram(program);
      return program;
    };
    const realDraw = gl.drawArrays.bind(gl), realClear = gl.clear.bind(gl);
    const layer = {
      id: "mine", type: "custom",
      onAdd(owner, context) { this.program = make(context); },
      prerender(context) {
        order.push("prerender");
        context.colorMask(false, false, false, false);
        context.disable(context.BLEND);
        context.enable(context.SCISSOR_TEST);
        context.enable(context.CULL_FACE);
        context.cullFace(context.FRONT);
        context.frontFace(context.CW);
        context.enable(context.STENCIL_TEST);
        context.stencilMask(0);
        context.enable(context.SAMPLE_ALPHA_TO_COVERAGE);
        context.enable(context.POLYGON_OFFSET_FILL);
        context.blendFuncSeparate(context.ZERO, context.ZERO, context.ZERO, context.ZERO);
        const sampler = context.createSampler();
        context.bindSampler(0, sampler);
        const buffer = context.createBuffer();
        context.bindBuffer(context.ARRAY_BUFFER, buffer);
        context.bindBuffer(context.PIXEL_UNPACK_BUFFER, buffer);
      },
      render(context) {
        order.push("render");
        context.useProgram(this.program);
        context.drawArrays(context.TRIANGLES, 0, 3);
        context.colorMask(false, false, false, false);
        context.disable(context.BLEND);
        context.enable(context.SCISSOR_TEST);
      },
    };
    map.addLayer(layer);
    gl.drawArrays = (...args) => { if (!draw) draw = order.length; return realDraw(...args); };
    gl.clear = (...args) => { if (!draw) draw = order.length; return realClear(...args); };
    await map.once("idle");
    const seen = { order, drawBeforeRender: draw <= order.indexOf("render"), color: pixel(), errors: [] };
    map.on("error", ({ error }) => seen.errors.push(error.message));
    map.triggerRepaint();
    await map.once("idle");
    seen.again = pixel();
    gl.drawArrays = realDraw; gl.clear = realClear;
    map.remove();
    return seen;
  }, { source: FULLSCREEN });
  assert.ok(got.order.indexOf("prerender") < got.order.indexOf("render"), `${got.order}`);
  assert.equal(got.drawBeforeRender, true);
  assert.deepEqual(got.color, [255, 0, 0, 255]);
  assert.deepEqual(got.again, [255, 0, 0, 255]);
  assert.deepEqual(got.errors, []);
});

test("a throwing custom layer tells the map and the frame goes on", async () => {
  const got = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const map = new Map({ container, style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "white" } }] }, center: [0, 0], zoom: 0, pixelRatio: 1, fadeDuration: 0, interactive: false, attributionControl: false, preserveDrawingBuffer: true });
    await map.once("load");
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    const gl = map.getCanvas().getContext("webgl2");
    const pixel = () => { const p = new Uint8Array(4); gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return [...p]; };
    const layer = {
      id: "bad", type: "custom",
      onAdd() { throw new Error("add failed"); },
      prerender() { throw new Error("prerender failed"); },
      render(context) { context.colorMask(false, false, false, false); context.enable(context.SCISSOR_TEST); throw new Error("render failed"); },
      onRemove() { throw new Error("remove failed"); },
    };
    map.addLayer(layer);
    await map.once("idle");
    const drawn = pixel();
    map.removeLayer("bad");
    await map.once("idle");
    const after = pixel();
    map.remove();
    return { errors, drawn, after };
  });
  assert.ok(got.errors.some((m) => m.includes("add failed")), `${got.errors}`);
  assert.ok(got.errors.some((m) => m.includes("prerender failed")), `${got.errors}`);
  assert.ok(got.errors.some((m) => m.includes("render failed")), `${got.errors}`);
  assert.ok(got.errors.some((m) => m.includes("remove failed")), `${got.errors}`);
  assert.deepEqual(got.drawn, [255, 255, 255, 255]);
  assert.deepEqual(got.after, [255, 255, 255, 255]);
});

test("custom layer objects can be circular, stay out of getStyle, and come back from getLayer", async () => {
  const got = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const style = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "white" } }] };
    const map = new Map({ container, style, center: [0, 0], zoom: 0, pixelRatio: 1, interactive: false, attributionControl: false });
    await map.once("load");
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    const layer = { id: "mine", type: "custom", slot: "middle", metadata: { a: 1 }, render() {} };
    layer.self = layer;
    const metadata = { a: 1 }; metadata.self = metadata; layer.metadata = metadata;
    map.addLayer(layer);
    await map.once("idle");
    const before = { same: map.getLayer("mine") === layer, inStyle: map.getStyle().layers.some((one) => one.id === "mine"), order: map.getLayersOrder().includes("mine") };
    map.setStyle(style);
    await map.once("idle");
    const gone = map.getLayer("mine") === undefined;
    map.addLayer(layer);
    await map.once("idle");
    const again = map.getLayer("mine") === layer && !map.getStyle().layers.some((one) => one.id === "mine");
    map.remove();
    return { before, gone, again, errors };
  });
  assert.deepEqual(got.before, { same: true, inStyle: false, order: true });
  assert.equal(got.gone, true);
  assert.equal(got.again, true);
  assert.deepEqual(got.errors, []);
});

test("without custom layers the graphics card gets no extra state calls", async () => {
  const got = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const map = new Map({ container, style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "white" } }] }, center: [0, 0], zoom: 0, pixelRatio: 1, fadeDuration: 0, interactive: false, attributionControl: false });
    await map.once("load");
    const gl = map.getCanvas().getContext("webgl2");
    const names = ["bindSampler", "frontFace", "stencilMask", "polygonOffset", "scissor", "bindBuffer"];
    const counts = Object.fromEntries(names.map((name) => [name, 0]));
    const saved = {};
    for (const name of names) { saved[name] = gl[name].bind(gl); gl[name] = (...args) => { counts[name]++; return saved[name](...args); }; }
    map.triggerRepaint();
    await map.once("idle");
    const before = { ...counts };
    map.addLayer({ id: "mine", type: "custom", render() {} });
    map.triggerRepaint();
    await map.once("idle");
    const after = { ...counts };
    for (const name of names) gl[name] = saved[name];
    map.remove();
    return { before, after };
  });
  assert.ok(Object.values(got.before).every((n) => n === 0), `${JSON.stringify(got.before)}`);
  assert.ok(got.after.bindSampler > 0 && got.after.frontFace > 0 && got.after.stencilMask > 0, `${JSON.stringify(got.after)}`);
});

test("a lost and restored graphics card tells the map and draws again", async () => {
  const got = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const map = new Map({ container, style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "white" } }] }, center: [0, 0], zoom: 0, pixelRatio: 1, fadeDuration: 0, interactive: false, attributionControl: false, preserveDrawingBuffer: true });
    await map.once("load");
    const gl = map.getCanvas().getContext("webgl2");
    const events = [];
    map.on("webglcontextlost", ({ originalEvent }) => events.push(["lost", originalEvent?.type]));
    map.on("webglcontextrestored", ({ originalEvent }) => events.push(["restored", originalEvent?.type]));
    const loss = gl.getExtension("WEBGL_lose_context");
    loss.loseContext();
    await new Promise((resolve) => setTimeout(resolve, 50));
    loss.restoreContext();
    await map.once("idle");
    const pixel = new Uint8Array(4);
    gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    const drawn = [...pixel];
    map.remove();
    loss.loseContext();
    await new Promise((resolve) => setTimeout(resolve, 50));
    return { events, drawn };
  });
  assert.deepEqual(got.events, [["lost", "webglcontextlost"], ["restored", "webglcontextrestored"]]);
  assert.deepEqual(got.drawn, [255, 255, 255, 255]);
});

test("a custom layer matrix follows roll and elevation like map.project", async () => {
  const got = await browser.run(async ({ Map, MercatorCoordinate }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const map = new Map({ container, style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "white" } }] },
      center: [10, 20], zoom: 6, pitch: 45, roll: 35, elevation: 500, centerClampedToGround: false, maxPitch: 180, pixelRatio: 1, interactive: false, attributionControl: false });
    await map.once("load");
    let seen;
    map.addLayer({ id: "mine", type: "custom", render(gl, second) { seen = second; } });
    await map.once("idle");
    const at = MercatorCoordinate.fromLngLat([12, 21], 500);
    const m = seen.defaultProjectionData.mainMatrix;
    const [x, y, , w] = [0, 1, 2, 3].map((row) => m[row] * at.x + m[4 + row] * at.y + m[8 + row] * at.z + m[12 + row]);
    const projected = [(x / w + 1) * 32, (1 - y / w) * 32];
    const point = map.project([12, 21]);
    const result = { projected, point: [point.x, point.y], elevation: map.getCenterElevation(), roll: map.getRoll() };
    map.remove();
    return result;
  });
  assert.ok(Math.hypot(got.projected[0] - got.point[0], got.projected[1] - got.point[1]) < 0.02, `${got.projected} ${got.point}`);
  assert.equal(got.elevation, 500);
  assert.equal(got.roll, 35);
});
