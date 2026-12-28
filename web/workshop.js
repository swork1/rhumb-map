// Starts another thread to make shapes in, for all maps of the page, and stops it when there was nothing to do for a while: that is the
// only way to get its memory back. `pkg/workshop/` says what a job is.

const REST = 10000; // milliseconds

let thread;
let rest;
let waiting = []; // for the answers, which come in order

/** Gets ready for jobs that will come soon. */
export function openWorkshop(module) {
  if (thread) return;
  const address = new URL("./workshop_thread.js", import.meta.url).href;
  // A page may only start threads from its own server, but those can load the rest from anywhere.
  const near = new URL(address).origin === location.origin;
  const start = near ? address : URL.createObjectURL(new Blob([`import ${JSON.stringify(address)};`], { type: "text/javascript" }));
  thread = new Worker(start, { type: "module" });
  thread.onmessage = ({ data }) => { waiting.shift().resolve(data); if (waiting.length === 0) restLater(); };
  thread.onerror = (event) => { event.preventDefault(); close(new Error(event.message || "the browser does not start threads here")); };
  thread.postMessage(module);
  restLater();
}

/** Has a job done. Returns a promise of `{ answer, shapes }`: the text for `Engine.giveJob`, and the points of each shape, with the order to draw them in. */
export function doJob(module, job) {
  openWorkshop(module);
  clearTimeout(rest);
  return new Promise((resolve, reject) => {
    waiting.push({ resolve, reject });
    thread.postMessage(job, [job.buffer]);
  });
}

function restLater() {
  clearTimeout(rest);
  rest = setTimeout(close, REST);
}

function close(error) {
  thread?.terminate();
  thread = undefined;
  clearTimeout(rest);
  for (const { reject } of waiting.splice(0)) reject(error);
}
