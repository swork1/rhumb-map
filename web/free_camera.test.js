import assert from "node:assert/strict";
import { after, test } from "node:test";
import { openBrowser } from "../tests/browser/open_browser.js";

const browser = await openBrowser();
after(() => browser.close());

async function use({ Map, MercatorCoordinate }) {
  const container = document.body.appendChild(document.createElement("div"));
  container.style.cssText = "width: 400px; height: 300px";
  const map = new Map({ container, style: { version: 8, sources: {}, layers: [] }, center: [10, 40], zoom: 12, bearing: 30, pitch: 50 });
  const heard = [];
  map.on("moveend", ({ by }) => heard.push(by));
  const look = () => [...map.getCenter().toArray(), map.getZoom(), map.getBearing(), map.getPitch()];
  const seen = [look()];
  const camera = map.getFreeCameraOptions();
  const { orientation } = camera;
  map.jumpTo({ center: [0, 0], zoom: 3, bearing: 0, pitch: 0 });
  seen.push(map.setFreeCameraOptions(camera, { by: "me" }) === map && look());
  camera.position = MercatorCoordinate.fromLngLat([10, 40], 5000);
  camera.lookAtPoint([10.05, 40]);
  map.setFreeCameraOptions(camera);
  seen.push(look());
  camera.lookAtPoint([10, 40], [1, 0, 0]);
  map.setFreeCameraOptions(camera);
  seen.push(look());
  camera.position.z = -1;
  map.setFreeCameraOptions(camera);
  seen.push(look());
  const at = MercatorCoordinate.fromLngLat({ lng: 10, lat: 40 }, 100);
  map.remove();
  return { seen, heard, orientation, back: [...at.toLngLat().toArray(), at.toAltitude()], zero: MercatorCoordinate.fromLngLat([0, 0]) };
}

const near = (got, wanted) => wanted.forEach((n, i) => assert.ok(Math.abs(got[i] - n) < 1e-6, `${got} is not ${wanted}`));

test("a page moves the camera itself, and turns it to a place", async () => {
  const { seen, heard, orientation, back, zero } = await browser.run(use);
  near(seen[1], seen[0]);
  assert.equal(Math.round(Math.hypot(...orientation) * 1e9), 1e9);
  assert.equal(heard[1], "me");
  near(seen[2], [10.05, 40]);
  near(seen[2].slice(3), [90]);
  near(seen[3], [10, 40]);
  near(seen[3].slice(3), [90, 0]);
  // Below the ground there is nothing to see, so the map stays.
  near(seen[4], seen[3]);
  near(back, [10, 40, 100]);
  assert.deepEqual(zero, { x: 0.5, y: 0.5, z: 0 });
});
