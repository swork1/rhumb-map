// Runs functions of a test inside a real browser, on a page that has the map library.
// It uses the Chrome, Edge or Chromium that is there, or the one in BROWSER_PATH.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = fileURLToPath(new URL("../../web/", import.meta.url));
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png", ".wasm": "application/wasm" };

// The page asks for the next function, runs it, and sends back what it returned.
const PAGE = `<!doctype html><meta charset="utf-8"><title>Test</title><style>body { margin: 0 }</style>
<script type="module">
  while (true) {
    const { code, given } = await (await fetch("/next")).json();
    let result;
    try {
      const rhumb = await import("/web/index.js");
      result = { value: await (0, eval)("(" + code + ")")(rhumb, given) };
    } catch (error) {
      result = { error: String(error?.stack ?? error) };
    }
    document.body.replaceChildren();
    await fetch("/result", { method: "POST", body: JSON.stringify(result) });
  }
</script>`;

/** Sends a file, or the part of it that was asked for. An address that ends in `?whole` always gets the whole file. */
function send(request, response, content) {
  const bytes = Buffer.from(content);
  const [, from, to] = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range) ?? [];
  if (from === undefined || request.url.endsWith("?whole")) return response.end(bytes);
  if (Number(from) >= bytes.length) return response.writeHead(416).end();
  const part = bytes.subarray(Number(from), Number(to) + 1);
  const range = `bytes ${from}-${Number(from) + part.length - 1}/${bytes.length}`;
  response.writeHead(206, { "content-range": range }).end(part);
}

function findBrowser() {
  const { BROWSER_PATH, PATH = "" } = process.env;
  if (BROWSER_PATH) return BROWSER_PATH;
  const places = process.platform === "win32"
    ? [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA].filter(Boolean)
      .flatMap((base) => [join(base, "Google/Chrome/Application/chrome.exe"), join(base, "Microsoft/Edge/Application/msedge.exe")])
    : ["google-chrome", "chromium", "chromium-browser", "microsoft-edge"]
      .flatMap((name) => PATH.split(delimiter).map((folder) => join(folder, name)));
  const found = places.find(existsSync);
  if (!found) throw new Error("no Chrome, Edge or Chromium found. Install one, or set BROWSER_PATH.");
  return found;
}

/**
 * Opens a browser. `files` maps addresses, such as "/style.json", to the text that is there, and `folders` maps the start
 * of addresses, such as "/tests/", to folders. `edit` can change the text of a JSON file in one, given the server's address.
 */
export async function openBrowser({ files = {}, folders = {}, edit = (text) => text } = {}) {
  const roots = Object.entries({ "/web/": WEB, ...folders });
  const waiting = []; // functions the page has not asked for yet
  let ask; // the page, when it waits for a function
  let answer; // the test, when it waits for a result
  const give = () => { if (ask && waiting.length) { ask.end(waiting.shift()); ask = undefined; } };

  const server = createServer(async (request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    if (pathname === "/") return response.setHeader("content-type", "text/html").end(PAGE);
    if (pathname === "/next") { ask = response; return give(); }
    if (pathname === "/result") {
      let text = "";
      for await (const piece of request) text += piece;
      response.end();
      return answer(JSON.parse(text));
    }
    if (Object.hasOwn(files, pathname)) return send(request, response, files[pathname]);
    const [start, folder] = roots.find(([start]) => pathname.startsWith(start)) ?? [];
    const path = folder && resolve(folder, pathname.slice(start.length));
    if (path?.startsWith(resolve(folder) + sep)) {
      let bytes = await readFile(path).catch(() => undefined);
      if (bytes && path.endsWith(".json")) bytes = edit(bytes.toString(), `http://${request.headers.host}`);
      if (bytes) return send(request, response.setHeader("content-type", TYPES[extname(path)] ?? "application/octet-stream"), bytes);
    }
    // MapLibre's tests use addresses like this for tiles that are empty.
    response.writeHead(pathname.includes("/sparse204/1-") ? 204 : 404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  const profile = await mkdtemp(join(tmpdir(), "rhumb-map-browser-"));
  const browser = spawn(findBrowser(), [
    "--headless=new", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--mute-audio",
    "--no-sandbox", // GitHub's Linux machines do not allow the sandbox. The page is only our own code.
    "--use-angle=swiftshader", "--enable-unsafe-swiftshader", // Draws without a graphics card, the same everywhere.
    "--force-device-scale-factor=1", "--window-size=800,600",
    `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/`,
  ], { stdio: "ignore" });
  const gone = new Promise((resolve) => browser.once("exit", resolve));

  return {
    /** Runs `code` in the page with the library and `given`. It must not use anything from outside itself. */
    run(code, given) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("the browser did not answer within 30 seconds")), 30_000);
        answer = ({ error, value }) => {
          clearTimeout(timer);
          if (error) reject(new Error(`in the browser: ${error}`)); else resolve(value);
        };
        waiting.push(JSON.stringify({ code: code.toString(), given }));
        give();
      });
    },
    async close() {
      server.closeAllConnections();
      server.close();
      browser.kill();
      await gone;
      // Windows can hold on to the files a little longer.
      await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    },
  };
}
