// Sends shapes from the other thread to the graphics card, a part in each picture: some are so large that all at once would hold up the map.

export class Uploads {
  #canvas;
  #ready;
  #waiting = []; // shapes, and after those of each job the job itself
  #from = 0; // how many numbers of the first one are there

  /** `ready(number, answer)` hears of a job when all its shapes are there, and returns whether they are of use. */
  constructor(canvas, ready) {
    this.#canvas = canvas;
    this.#ready = ready;
  }

  /** `answer` and `shapes` are what `doJob` in `workshop.js` gives. */
  add(job, { answer, shapes }) {
    const made = JSON.parse(answer).shapes;
    this.#waiting.push(...made.map(({ number, each }, i) => ({ number, each, points: shapes[i] })), { job, answer, made });
  }

  /** Sends at most so many bytes. Returns whether there is more. */
  send(most) {
    let left = most / 4;
    for (; this.#waiting.length > 0; this.#waiting.shift()) {
      const { number, each, points, job, answer, made } = this.#waiting[0];
      if (made) {
        if (!this.#ready(job, answer)) for (const { number } of made) this.#canvas.dropShape(number);
        continue;
      }
      if (left <= 0) return true;
      if (this.#from === 0) this.#canvas.openShape(number, each, points.length);
      const part = points.subarray(this.#from, this.#from + left);
      this.#canvas.fillShape(number, this.#from, part);
      left -= part.length;
      this.#from += part.length;
      if (this.#from < points.length) return true;
      this.#from = 0;
    }
    return false;
  }

  /** For when the canvas forgot all shapes: nobody needs these any more. */
  forget() {
    for (const { made, job, answer } of this.#waiting.splice(0)) if (made) this.#ready(job, answer);
    this.#from = 0;
  }
}
