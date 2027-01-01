// An error from a download that a server answered with an HTTP error.

export class AJAXError extends Error {
  #status;
  #statusText;
  #url;
  #body;

  constructor(message, status, statusText, url, body) {
    super(message);
    this.name = "AJAXError";
    this.#status = status;
    this.#statusText = statusText;
    this.#url = url;
    this.#body = body;
  }

  get status() { return this.#status; }
  get statusText() { return this.#statusText; }
  get url() { return this.#url; }
  get body() { return this.#body; }
}
