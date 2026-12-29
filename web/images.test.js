import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

// Four by two pixels: red, red, blue and green, in both rows.
const picture = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAAFElEQVR4nGP4z8DwH4TBFASiCgAACScP8R7enZAAAAAASUVORK5CYII=", "base64");
const sheet = JSON.stringify({
  red: { x: 0, y: 0, width: 2, height: 2, pixelRatio: 1 }, end: { x: 2, y: 1, width: 2, height: 1, pixelRatio: 2, sdf: true },
});
const TWICE = "@2x"; // It ends the names of files for sharp screens.
const browser = await openBrowser({ files: {
  "/icons.json": sheet, "/icons.png": picture, [`/sharp${TWICE}.json`]: sheet, [`/sharp${TWICE}.png`]: picture,
  "/wide.json": JSON.stringify({ a: { x: 3, y: 0, width: 2, height: 2 } }), "/wide.png": picture, "/alone.json": sheet, "/text.json": sheet, "/text.png": "text",
} });
after(() => browser.close());

// Every function below runs in the page, so each has to bring all it needs.

test("the icons of a style are there when the map has loaded", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    const open = async (sprite, pixelRatio = 1) => {
      const map = new Map({ container, pixelRatio, style: { version: 8, sprite, sources: {}, layers: [] } });
      await map.once("load");
      return map;
    };
    const map = await open("/icons");
    const { data, ...rest } = map.getImage("end");
    const one = { names: map.listImages(), end: { ...rest, width: data.width, height: data.height, pixels: [...data.data] }, none: map.getImage("x") };
    map.remove();
    const many = await open([{ id: "default", url: "/sharp" }, { id: "more", url: "/sharp?key=1" }], 2);
    const names = many.listImages().sort(); // Either sheet can come first.
    many.setStyle({ version: 8, sources: {}, layers: [] });
    await many.once("idle");
    const later = many.listImages();
    many.remove();
    return { one, names, later };
  });
  assert.deepEqual(seen, {
    one: { names: ["red", "end"], end: { pixelRatio: 2, sdf: true, width: 2, height: 1, pixels: [0, 0, 255, 255, 0, 255, 0, 255] } },
    names: ["end", "more:end", "more:red", "red"], later: [],
  });
});

test("a map goes on without icons that cannot be had", async () => {
  const errors = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    const errors = [];
    for (const sprite of ["/gone", "/alone", "/wide", "/text"]) {
      const map = new Map({ container, pixelRatio: 1, style: { version: 8, sprite, sources: {}, layers: [] } });
      map.on("error", ({ error }) => errors.push(error.message));
      await map.once("load");
      map.remove();
    }
    return errors;
  });
  assert.deepEqual(errors.slice(0, 3), [
    "the icons at /gone: the server answered 404", "the icons at /alone: the server answered 404",
    'the icons at /wide: the sheet has "a", which is not inside the picture of 4 by 2 pixels',
  ]);
  assert.equal(errors.length, 4);
  assert.match(errors[3], /^the icons at \/text: /);
});

test("a page adds, changes and removes images", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    const map = new Map({ container, style: { version: 8, sources: {}, layers: [] } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    // It belongs to the style that is on its way.
    map.addImage("early", new ImageData(1, 1));
    await map.once("load");
    const { data: loaded } = await map.loadImage("/icons.png");
    map.addImage("file", loaded, { pixelRatio: 2 });
    const called = await new Promise((resolve) => map.loadImage("/icons.png", (error, image) => resolve([error, image.width])));
    const failed = await new Promise((resolve) => map.loadImage("/gone.png", (error) => resolve(error.message)));
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    map.addImage("canvas", canvas);
    map.addImage("plain", { width: 1, height: 1, data: new Uint8Array([1, 2, 3, 4]) });
    const names = map.listImages();
    map.updateImage("plain", { width: 1, height: 1, data: new Uint8Array([5, 6, 7, 8]) });
    await map.once("idle");
    const plain = [...map.getImage("plain").data.data];
    const file = map.getImage("file");
    map.removeImage("canvas");
    const has = [map.hasImage("canvas"), map.hasImage("plain")];
    map.addImage("plain", new ImageData(1, 1)).updateImage("plain", new ImageData(2, 1)).updateImage("x", new ImageData(1, 1)).removeImage("x")
      .addImage("short", { width: 2, height: 1, data: new Uint8Array(4) }).addImage("bad", new ImageData(1, 1), { stretchX: [[0, 2]] });
    map.setStyle({ version: 8, sources: {}, layers: [] });
    map.addImage("plain", new ImageData(3, 1));
    await map.once("idle");
    const later = map.listImages();
    map.remove();
    return { called, failed, names, plain, file: [file.pixelRatio, file.data.width, file.data.data.length], has, later, errors };
  });
  assert.deepEqual(seen, {
    called: [null, 4], failed: "cannot load the image /gone.png: the server answered 404", names: ["early", "file", "canvas", "plain"],
    plain: [5, 6, 7, 8], file: [2, 4, 32], has: [false, true], later: ["plain"],
    errors: [
      'the image "plain" is there already', 'the image "plain" is 1 by 1 pixels, and cannot become 2 by 1', 'the image "x" is not there', 'the image "x" is not there',
      "2 by 1 pixels need 8 bytes, not 4", 'the image "bad" has a stretchX that is not inside it, or not in order',
    ],
  });
});

test("setSprite, getSprite, addSprite and removeSprite keep page-added images", async () => {
  const seen = await browser.run(async ({ Map }) => {
    const container = document.body.appendChild(document.createElement("div"));
    const map = new Map({ container, pixelRatio: 1, style: { version: 8, sprite: "/icons", sources: {}, layers: [] } });
    const errors = [];
    map.on("error", ({ error }) => errors.push(error.message));
    await map.once("load");
    map.addImage("own", new ImageData(1, 1));
    const start = { sprite: map.getSprite(), images: map.listImages().sort() };
    map.addSprite("more", "/icons?v=2");
    await map.once("idle");
    const added = { sprite: map.getSprite(), images: map.listImages().sort() };
    map.removeSprite("default");
    await map.once("idle");
    const removed = { sprite: map.getSprite(), images: map.listImages().sort() };
    map.setSprite(null);
    await map.once("idle");
    const cleared = { sprite: map.getSprite(), images: map.listImages().sort() };
    map.addSprite("more", "/icons").removeSprite("nope").setSprite(5);
    map.remove();
    return { start, added, removed, cleared, errors };
  });
  assert.deepEqual(seen, {
    start: { sprite: [{ id: "default", url: "/icons" }], images: ["end", "own", "red"] },
    added: { sprite: [{ id: "default", url: "/icons" }, { id: "more", url: "/icons?v=2" }], images: ["end", "more:end", "more:red", "own", "red"] },
    removed: { sprite: [{ id: "more", url: "/icons?v=2" }], images: ["more:end", "more:red", "own"] },
    cleared: { sprite: [], images: ["own"] },
    errors: [
      'removeSprite: sprite "nope" is not in the style',
      "setSprite: sprite must be an address or a list",
    ],
  });
});
