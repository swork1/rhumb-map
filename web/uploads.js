// Sends shapes from the other thread to the graphics card, a part in each picture: some are so large that all at once would hold up the map.

export class Uploads {
  #canvas;
  #ready;
  #waiting = []; // the points and the order of shapes, and after those of each job the job itself
  #from = 0; // how much of the first one is there

  /** `ready(number, answer)` hears of a job when all its shapes are there, and returns whether they are of use. */
  constructor(canvas, ready) {
    this.#canvas = canvas;
    this.#ready = ready;
  }

  /** `answer` and `shapes` are what `doJob` in `workshop.js` gives. */
  add(job, { answer, shapes }) {
    const made = JSON.parse(answer).shapes;
    this.#waiting.push(...made.flatMap(({ number, each }, i) => {
      const shape = { number, each, ...shapes[i] };
      return [{ number, shape, data: shape.points }, { number, data: shape.order }];
    }), { job, answer, made });
  }

  /** Sends at most so many bytes. Returns whether there is more. */
  send(most) {
    let left = most;
    for (; this.#waiting.length > 0; this.#waiting.shift()) {
      const { number, shape, data, job, answer, made } = this.#waiting[0];
      if (made) {
        if (!this.#ready(job, answer)) for (const { number } of made) this.#canvas.dropShape(number);
        continue;
      }
      if (left <= 0) return true;
      if (shape && this.#from === 0) this.#canvas.openShape(shape);
      const part = data.subarray(this.#from, this.#from + Math.ceil(left / data.BYTES_PER_ELEMENT));
      if (part.length > 0) this.#canvas.fillShape(number, this.#from, part);
      left -= part.byteLength;
      this.#from += part.length;
      if (this.#from < data.length) return true;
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
