import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

const SQUARE = { type: "Polygon", coordinates: [[[-10, -10], [-10, 10], [10, 10], [10, -10], [-10, -10]]] };

/** A program in the page that fills the whole target with one color. */
const FULLSCREEN = `#version 300 es
precision mediump float;
uniform vec4 tint;
out vec4 color;
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
  color = tint;
}`;

test("a custom layer draws in its place, in 3d, and leaves the graphics card as it was", async () => {
  const got = await browser.run(async ({ Map }, { square, source }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const style = { version: 8, sources: { s: { type: "geojson", data: square } }, layers: [
      { id: "bg", type: "background", paint: { "background-color": "white" } },
      { id: "fill", type: "fill", source: "s", paint: { "fill-color": "rgba(0, 255, 0, 0.5)" } }] };
    const map = new Map({ container, style, center: [0, 0], zoom: 0, pixelRatio: 1, fadeDuration: 0, interactive: false, attributionControl: false, preserveDrawingBuffer: true });
    await map.once("load");
    const gl = map.getCanvas().getContext("webgl2");
    const pixel = (x, y) => { const p = new Uint8Array(4); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return [...p]; };
    const events = [];
    const layer = {
      id: "mine", type: "custom", renderingMode: "3d",
      onAdd(owner, context) {
        events.push(["add", owner === map, context === gl]);
        const made = context.createProgram();
        for (const [kind, text] of [[context.VERTEX_SHADER, source], [context.FRAGMENT_SHADER, `#version 300 es
precision mediump float;
out vec4 color;
void main() { color = vec4(1.0, 0.0, 0.0, 1.0); }`]]) {
          const shader = context.createShader(kind);
          context.shaderSource(shader, text);
          context.compileShader(shader);
          context.attachShader(made, shader);
        }
        context.linkProgram(made);
        this.program = made;
      },
      render(context, options) {
        events.push(["render", options.modelViewProjectionMatrix.length, context.isEnabled(context.DEPTH_TEST)]);
        context.useProgram(this.program);
        context.drawArrays(context.TRIANGLES, 0, 3);
        // Leave the graphics card in a state that would break the next layer.
        context.colorMask(false, false, false, false);
        context.disable(context.BLEND);
        context.bindFramebuffer(context.FRAMEBUFFER, null);
        context.viewport(0, 0, 1, 1);
      },
      onRemove(owner, context) { events.push(["remove", owner === map, context === gl]); },
    };
    map.addLayer(layer, "fill");
    await map.once("idle");
    const drawn = [pixel(2, 2), pixel(32, 32)];
    map.removeLayer("mine");
    await map.once("idle");
    const removed = [pixel(2, 2), pixel(32, 32)];
    map.remove();
    return { events, drawn, removed };
  }, { square: SQUARE, source: FULLSCREEN });
  assert.deepEqual(got.events, [["add", true, true], ["render", 16, true], ["remove", true, true]]);
  assert.deepEqual(got.drawn[0], [255, 0, 0, 255]);
  assert.ok(got.drawn[1][0] > 100 && got.drawn[1][1] > 100 && got.drawn[1][2] < 50, `${got.drawn[1]}`);
  assert.deepEqual(got.removed[0], [255, 255, 255, 255]);
  assert.ok(got.removed[1][1] > 200 && got.removed[1][2] > 100, `${got.removed[1]}`);
});

test("a custom layer is told when its style goes, and a bad add is refused", async () => {
  const got = await browser.run(async ({ Map }, { source }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const style = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "white" } }] };
    const map = new Map({ container, style, center: [0, 0], zoom: 0, pixelRatio: 1, fadeDuration: 0, interactive: false, attributionControl: false, preserveDrawingBuffer: true });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("load");
    const seen = [];
    const layer = {
      id: "mine", type: "custom",
      onAdd() { seen.push("add"); },
      render(context) {
        const made = context.createProgram();
        for (const [kind, text] of [[context.VERTEX_SHADER, source], [context.FRAGMENT_SHADER, `#version 300 es
precision mediump float;
out vec4 color;
void main() { color = vec4(0.0, 0.0, 1.0, 1.0); }`]]) {
          const shader = context.createShader(kind);
          context.shaderSource(shader, text);
          context.compileShader(shader);
          context.attachShader(made, shader);
        }
        context.linkProgram(made);
        context.useProgram(made);
        context.drawArrays(context.TRIANGLES, 0, 3);
      },
      onRemove() { seen.push("remove"); },
    };
    map.addLayer(layer);
    await map.once("idle");
    map.addLayer({ ...layer });
    await map.once("idle");
    map.setStyle({ version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "white" } }] });
    await map.once("idle");
    map.addLayer(layer);
    await map.once("idle");
    map.remove();
    return { seen, errors };
  }, { source: FULLSCREEN });
  assert.deepEqual(got.seen, ["add", "remove", "add", "remove"]);
  assert.equal(got.errors.length, 1);
  assert.ok(got.errors[0].includes("already"), got.errors[0]);
});

test("a custom layer with terrain draws into the tile, not the screen", async () => {
  const got = await browser.run(async ({ Map }, { source }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const picture = document.createElement("canvas");
    picture.width = picture.height = 4;
    const drawing = picture.getContext("2d");
    drawing.fillStyle = "rgb(1, 134, 160)";
    drawing.fillRect(0, 0, 4, 4);
    const style = { version: 8, sources: { heights: { type: "raster-dem", tiles: [picture.toDataURL()], maxzoom: 0 } },
      layers: [{ id: "bg", type: "background", paint: { "background-color": "white" } }] };
    const map = new Map({ container, style, center: [0, 0], zoom: 0, pixelRatio: 1, fadeDuration: 0, interactive: false, attributionControl: false, preserveDrawingBuffer: true });
    await map.once("load");
    const gl = map.getCanvas().getContext("webgl2");
    const pixel = () => { const p = new Uint8Array(4); gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return [...p]; };
    const fullscreen = (context, tint) => {
      const made = context.createProgram();
      for (const [kind, text] of [[context.VERTEX_SHADER, source], [context.FRAGMENT_SHADER, `#version 300 es
precision mediump float;
uniform vec4 tint;
out vec4 color;
void main() { color = tint; }`]]) {
        const shader = context.createShader(kind);
        context.shaderSource(shader, text);
        context.compileShader(shader);
        context.attachShader(made, shader);
      }
      context.linkProgram(made);
      return made;
    };
    const screens = [], tiles = [];
    const onTile = {
      id: "on-tile", type: "custom",
      onAdd(owner, context) { this.gl = context; this.program = fullscreen(context, [1, 0, 0, 1]); },
      render(context, options) {
        screens.push(["tile-layer", options.modelViewProjectionMatrix.length]);
        context.useProgram(this.program);
        context.uniform4f(context.getUniformLocation(this.program, "tint"), 0, 0, 1, 1);
        context.drawArrays(context.TRIANGLES, 0, 3);
      },
      renderToTerrainTile(context, options) {
        tiles.push([options.tileID.canonical.z, options.tileID.canonical.x, options.tileID.canonical.y, options.tileID.wrap, options.width, options.height]);
        context.useProgram(this.program);
        context.uniform4f(context.getUniformLocation(this.program, "tint"), 1, 0, 0, 1);
        context.drawArrays(context.TRIANGLES, 0, 3);
      },
    };
    map.addLayer(onTile);
    await map.once("idle");
    screens.length = 0;
    map.setTerrain({ source: "heights", exaggeration: 0 });
    await map.once("idle");
    const onGround = { screens: screens.length, tiles: tiles.length, color: pixel() };
    const onScreen = {
      id: "on-screen", type: "custom",
      onAdd(owner, context) { this.program = fullscreen(context, [0, 0, 1, 1]); },
      render(context, options) {
        screens.push(["screen-layer", options.modelViewProjectionMatrix.length]);
        context.useProgram(this.program);
        context.uniform4f(context.getUniformLocation(this.program, "tint"), 0, 0, 1, 1);
        context.drawArrays(context.TRIANGLES, 0, 3);
      },
    };
    map.addLayer(onScreen);
    await map.once("idle");
    const both = { screens: screens.length, color: pixel() };
    map.remove();
    return { onGround, tiles, both };
  }, { source: FULLSCREEN });
  assert.equal(got.onGround.screens, 0);
  assert.ok(got.onGround.tiles > 0, `${got.onGround.tiles}`);
  assert.deepEqual(got.onGround.color, [255, 0, 0, 255]);
  assert.deepEqual(got.tiles[0], [0, 0, 0, 0, 1024, 1024]);
  assert.ok(got.both.screens >= 1, `${got.both.screens}`);
  assert.deepEqual(got.both.color, [0, 0, 255, 255]);
});

test(" a custom layer gets f64 matrices and the fields of its camera,
