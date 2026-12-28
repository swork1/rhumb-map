// Serves a page to try the map on, for this computer and others in the same network. `scripts/try.sh` starts it.
// Usage: node serve.js SAMPLES PORT

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { send, TYPES } from "../browser/send.js";

const [samples, port] = process.argv.slice(2);
const speeds = fileURLToPath(new URL("../../.cache/speed", import.meta.url));
const web = fileURLToPath(new URL("../../web/", import.meta.url));

/** Only the page, the library and two sample maps. Names have no slashes, so nothing else can be reached. */
function find(path) {
  if (path === "/speed.js") return fileURLToPath(new URL("speed.js", import.meta.url));
  if (path === "/") return fileURLToPath(new URL("index.html", import.meta.url));
  const [, file] = /^\/web\/(\w[\w-]*\.(?:css|js|wasm))$/.exec(path) ?? [];
  if (file) return web + file;
  const [, sample] = /^\/samples\/(island|streets)\.rhumb$/.exec(path) ?? [];
  return sample && `${samples}/${sample}.rhumb`;
}

/** Keeps what the page measured, for whoever works on the map. */
async function keep(request, response) {
  const pieces = [];
  let size = 0;
  for await (const piece of request) {
    size += piece.length;
    if (size > 2e6) return response.writeHead(413).end();
    pieces.push(piece);
  }
  await mkdir(speeds, { recursive: true });
  await writeFile(`${speeds}/${new Date().toISOString().replaceAll(":", "-")}.json`, Buffer.concat(pieces));
  response.end();
}

createServer(async (request, response) => {
  if (request.method === "POST" && request.url === "/speed") return keep(request, response).catch(() => response.destroy());
  const path = find(request.url.replace(/\?.*/, ""));
  const bytes = path && await readFile(path).catch(() => undefined);
  if (!bytes) return response.writeHead(404).end();
  response.setHeader("content-type", path.endsWith(".html") ? "text/html" : TYPES[extname(path)] ?? "application/octet-stream");
  response.setHeader("cache-control", "no-cache");
  send(request, response, bytes);
}).listen(Number(port), () => {
  console.log(`On this computer: http://localhost:${port}/`);
  for (const { address, family, internal } of Object.values(networkInterfaces()).flat()) {
    if (family === "IPv4" && !internal) console.log(`On a phone in the same Wi-Fi: http://${address}:${port}/`);
  }
  console.log("Stop it with Ctrl+C.");
});
