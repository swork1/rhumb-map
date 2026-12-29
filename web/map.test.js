import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const plain = (color) => JSON.stringify({
  version: 8, sources: {}, layers: [{ id: "back", type: "background", paint: { "background-color": color } }],
});
const browser = await openBrowser({ files: { "/green.json": plain("#00ff0080"), "/broken.json": "{" } });
after(() => browser.close());

// Every function below runs in the page, so each has to bring all it needs.

test("a page can ask the map something while it goes, and after that", async () => {
  const seen = await browser.run(({ Map, Popup }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 100px";
    const map = new Map({ container, center: [0, 0], zoom: 1 });
    const seen = [];
    const look = () => { map.remove(); seen.push(map.getSource("a") === undefined, map.getZoom()); };
    new Popup().setLngLat([0, 0]).setText("a").addTo(map).on("close", look);
    map.on("remove", () => seen.push("gone"));
    map.remove();
    look();
    return seen;
  });
  assert.deepEqual(seen, [true, 1, "gone", true, 1]);
});

test("a map fills its container with the background, and tells when it is done", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.id = "map";
    container.style.cssText = "width: 300px; height: 200px";
    const style = { version: 8, sources: {}, layers: [{ id: "a", type: "background", paint: { "background-color": "hsl(30, 100%, 50%)" } }] };
    const map = new Map({ container: "map", style, preserveDrawingBuffer: true });
    const events = [];
    for (const type of ["style.load", "render", "load", "idle"]) map.on(type, (event) => events.push(event.type));
    await map.once("idle");
    const canvas = map.getCanvas();
    const gl = canvas.getContext("webgl2");
    const pixels = new Uint8Array(4 * canvas.width * canvas.height);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const colors = new Set();
    for (let i = 0; i < pixels.length; i += 4) colors.add(pixels.slice(i, i + 4).join());
    const { width, height } = canvas.getBoundingClientRect();
    const result = { events, colors: [...colors], width, height, loaded: map.loaded() };
    map.remove();
    return { ...result, left: container.childElementCount };
  });
  assert.deepEqual(seen, {
    events: ["style.load", "render", "load", "idle"], colors: ["255,128,0,255"], width: 300, height: 200, loaded: true, left: 0,
  });
});

test("a style can come from an address, and another can take its place", async () => {
  const seen = await browser.run(async ({ default: rhumb }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 10px; height: 10px";
    const map = new rhumb.Map({ container, style: "/green.json", preserveDrawingBuffer: true });
    const pixel = () => {
      const gl = map.getCanvas().getContext("webgl2");
      const one = new Uint8Array(4);
      gl.readPixels(5, 5, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
      return [...one];
    };
    await map.once("load");
    const first = pixel();
    map.setStyle("/green.json"); // The next line stops this one.
    map.setStyle({ version: 8, sources: {}, layers: [{ id: "b", type: "background" }] });
    await map.once("idle");
    const second = pixel();
    map.remove();
    return { first, second };
  });
  assert.deepEqual(seen, { first: [0, 128, 0, 128], second: [0, 0, 0, 255] });
});

test("a map follows the size of its container", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 100px; height: 50px";
    const map = new Map({ container, style: { version: 8, sources: {}, layers: [] } });
    await map.once("load");
    container.style.width = "160px";
    await map.once("resize");
    const { width, height } = map.getCanvas();
    map.remove();
    return [width, height];
  });
  assert.deepEqual(seen, [160, 50]);
});

test("what goes wrong is told, and what is missing is warned about", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const warnings = [];
    const { warn } = console;
    console.warn = (text) => warnings.push(text);
    const container = document.body.appendChild(document.createElement("div"));
    const errors = [];
    for (const style of ["/broken.json", "/gone.json", { version: 7 }]) {
      const map = new Map({ container, style });
      errors.push((await map.once("error")).error.message);
      map.remove();
    }
    const map = new Map({ container, roll: 3, style: { version: 8, sources: {}, layers: [{ id: "w", type: "color-relief", source: "s" }] } });
    await map.once("load");
    map.remove();
    console.warn = warn;
    let missing;
    try { new Map({ container: "nowhere" }); } catch (error) { missing = error.message; }
    return { warnings, errors, missing };
  });
  assert.match(seen.errors[0], /^cannot use this style: the style is not JSON/);
  assert.deepEqual(seen.errors.slice(1), [
    "cannot download the style /gone.json: 404", "cannot use this style: version must be 8",
  ]);
  assert.deepEqual(seen.warnings, [
    'Rhumb Map: not supported yet: the option "roll"', 'Rhumb Map: not supported yet: layer "w": type "color-relief"',
  ]);
  assert.equal(seen.missing, 'there is no container "nowhere" on the page');
});

test("a removed map no longer draws, and says so only once", async () => {
  const events = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    const map = new Map({ container, style: { version: 8, sources: {}, layers: [] } });
    const events = [];
    for (const type of ["style.load", "render", "error", "remove"]) map.on(type, (event) => events.push(event.type));
    map.remove();
    map.remove();
    map.setStyle({ version: 8, sources: {}, layers: [] }).resize().triggerRepaint();
    await new Promise((resolve) => setTimeout(resolve, 50));
    return events;
  });
  assert.deepEqual(events, ["remove"]);
});

test("memory that the WebAssembly lends is given back", async () => {
  const [before, afterwards] = await browser.run(async () => {
    let memory;
    const { instantiate } = WebAssembly;
    WebAssembly.instantiate = async (bytes) => {
      const started = await instantiate(bytes);
      memory = started.instance.exports.memory;
      return started;
    };
    const { Engine } = await import("/web/engine.js?again"); // A copy of its own, to see its memory.
    const layers = Array.from({ length: 5000 }, (_, i) => ({ id: `layer ${i}`, type: "fill" }));
    const style = JSON.stringify({ version: 8, sources: {}, layers });
    const use = () => {
      const engine = new Engine();
      engine.setStyle(style);
      engine.draw({ width: 300, height: 200 });
      engine.news();
      engine.setStyle("{");
      engine.remove({ width: 300, height: 200 });
    };
    for (let i = 0; i < 3; i++) use();
    const size = memory.buffer.byteLength;
    for (let i = 0; i < 30; i++) use();
    return [size, memory.buffer.byteLength];
  });
  // Free memory gets scattered, which costs a little at first. Losing only the text of each style would cost 6 MB.
  assert.ok(afterwards - before < 1_000_000, `grew by ${afterwards - before} bytes`);
});
