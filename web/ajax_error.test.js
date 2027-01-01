import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser({});
after(() => browser.close());

test("a missing style or sprite is an error event with an AJAXError", async () => {
  const got = await browser.run(async ({ Map, AJAXError }) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.style.cssText = "width: 64px; height: 64px";
    const look = async (style) => {
      const map = new Map({ container, style });
      const event = await map.once("error");
      map.remove();
      const { error } = event;
      return {
        mine: error instanceof AJAXError,
        name: error.name,
        status: error.status,
        statusText: error.statusText,
        url: error.url,
        body: error.body instanceof Blob,
        message: error.message,
      };
    };
    const style = await look("/missing-style.json");
    const sprite = await look({ version: 8, sprite: "/missing-sprite", sources: {}, layers: [] });
    return { style, sprite };
  });
  assert.equal(got.style.mine, true);
  assert.equal(got.style.name, "AJAXError");
  assert.equal(got.style.status, 404);
  assert.equal(got.style.url, "/missing-style.json");
  assert.equal(got.style.body, true);
  assert.equal(got.style.message, "cannot download the style /missing-style.json: 404");
  assert.equal(got.sprite.mine, true);
  assert.equal(got.sprite.status, 404);
  assert.equal(got.sprite.message, "the icons at /missing-sprite: the server answered 404");
});
