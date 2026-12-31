// Sends files to a browser, as the servers of the tests and of the page to try need it.

export const TYPES = { ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png", ".wasm": "application/wasm" };

/** Sends a file, or the part of it that was asked for. An address that ends in `?whole` always gets the whole file. */
export function send(request, response, content) {
  const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content);
  const [, from, to] = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range) ?? [];
  if (from === undefined || request.url.endsWith("?whole")) return response.end(bytes);
  if (Number(from) >= bytes.length) return response.writeHead(416).end();
  const part = bytes.subarray(Number(from), Number(to) + 1);
  const range = `bytes ${from}-${Number(from) + part.length - 1}/${bytes.length}`;
  response.writeHead(206, { "content-range": range }).end(part);
}
