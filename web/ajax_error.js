// An error from a download that a server answered with an HTTP error.

export class AJAXError extends Error {
  constructor(status, statusText, url, body, message = `AJAXError: ${statusText} (${status}): ${url}`) {
    super(message);
    this.name = "AJAXError";
    this.status = status;
    this.statusText = statusText;
    this.url = url;
    this.body = body;
  }
}
