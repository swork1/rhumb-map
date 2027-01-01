import assert from "node:assert/strict";
import { test } from "node:test";
import clearStorage from "./page_settings.js";
import * as page from "./page_settings.js";

const later = () => new Promise((resolve) => setTimeout(resolve, 5));

test("values that have nothing to read them keep what a page sets", () => {
  assert.equal(page.EXTENT, 8192);
  assert.deepEqual(page.config, { MAX_PARALLEL_IMAGE_REQUESTS: 16, MAX_PARALLEL_IMAGE_REQUESTS_PER_FRAME: 8, MAX_TILE_CACHE_ZOOM_LEVELS: 5, WORKER_URL: "" });
  assert.equal(page.getVersion(), "0.1.0");
  assert.equal(page.getWorkerCount(), 1);
  page.setWorkerCount(3);
  assert.equal(page.getWorkerCount(), 3);
  page.setWorkerUrl("/worker.js");
  assert.equal(page.getWorkerUrl(), "/worker.js");
  assert.equal(page.config.WORKER_URL, "/worker.js");
  page.setMaxParallelImageRequests(4);
  assert.equal(page.getMaxParallelImageRequests(), 4);
  assert.equal(page.config.MAX_PARALLEL_IMAGE_REQUESTS, 4);
  page.setWorkerUrl("");
  page.setMaxParallelImageRequests(16);
});

test("unsupported calls warn once and settle", async () => {
  const warnings = [];
  const original = console.warn;
  console.warn = (...all) => warnings.push(all.join(" "));
  try {
    assert.equal(await page.importScriptInWorkers("/x.js"), undefined);
    await page.importScriptInWorkers("/x.js");
    assert.equal(warnings.filter((one) => one.includes("importScriptInWorkers")).length, 1);
    page.addProjection("globe");
    page.addProjection("globe");
    page.removeProjection("globe");
    assert.equal(warnings.filter((one) => one.includes("addProjection")).length, 1);
    assert.equal(warnings.filter((one) => one.includes("removeProjection")).length, 1);
    let called;
    assert.equal(await page.setRTLTextPlugin("plugin.js", (error) => { called = error; }), undefined);
    await page.setRTLTextPlugin("plugin.js", true);
    assert.equal(page.getRTLTextPluginStatus(), "deferred");
    await later();
    assert.equal(called, null);
    assert.equal(warnings.filter((one) => one.includes("right-to-left")).length, 1);
    await assert.rejects(page.addSourceType("mine", class {}), /custom source types are not supported yet/);
  } finally {
    console.warn = original;
  }
});

test("clearStorage calls back later with no error", async () => {
  let called = "not yet";
  clearStorage((error) => { called = error; });
  assert.equal(called, "not yet");
  await later();
  assert.equal(called, null);
});
