// Serves a page to try the map on, for this computer and others in the same network. `scripts/try.sh` starts it.
// Usage: node serve.js SAMPLES PORT

import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { send, TYPES } from "../browser/send.js";

const [samples, port] = process.argv.slice(2);
const web = fileURLToPath(new URL("../../web/", import.meta.url));

/** Only the page, the library and two sample maps. Names have no slashes, so nothing else can be reached. */
function find(path) {
  if (path === "/") return fileURLToPath(new URL("index.html", import.meta.url));
  const [, file] = /^\/web\/(\w[\w-]*\.(?:css|js|wasm))$/.exec(path) ?? [];
  if (file) return web + file;
  const [, sample] = /^\/samples\/(island|streets)\.rhumb$/.exec(path) ?? [];
  return sample && `${samples}/${sample}.rhumb`;
}

createServer(async (request, response) => {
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
