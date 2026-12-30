// Does with WebGL what the WebAssembly says. `pkg/graphics/calls/calls.blood` has what each number means.

import { makeProgram } from "./programs.js";

const [DRAW, TARGET, WIPE, MAKE, COPY, WRITE, ORDER, KEEP, CUSTOM] = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const [DEEP, EXACT, FRONT, UNSEEN, ADDS, SCREENS, REPLACES] = [1, 2, 4, 8, 16, 32, 64];
const [ALL, MARKED, MARKS] = [0, 1, 2];
const [SMALLER, CLOSEST] = [2, 4];
const WHOLE = -1;

export class Drawing {
  #gl;
  #programs = []; // those that were needed so far
  #program; // the one in use
  #how = 0;
  #samplers;
  #marks = [ALL, 0];
  #shapes = new Map(); // number of a shape to where its points are, and its tables
  #pictures = new Map();
  #kinds; // how WebGL calls what a picture can hold
  #sharp; // how to let pictures stay sharp when they are seen from the side. Most graphics cards can do that.
  #rooms = []; // for the marks of pictures
  #target = [null, 0, 0]; // what is drawn on, and its size in pixels

  constructor(gl, canvas) {
    this.#gl = gl;
    this.canvas = canvas;
    const bright = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
    this.#kinds = [[gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE], [gl.ALPHA, gl.ALPHA, gl.UNSIGNED_BYTE], [gl.RG8, gl.RG, gl.UNSIGNED_BYTE],
      bright ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], [gl.R32F, gl.RED, gl.FLOAT], [gl.RGBA32F, gl.RGBA, gl.FLOAT]];
    const sides = gl.getExtension("EXT_texture_filter_anisotropic");
    this.#sharp = sides && [sides.TEXTURE_MAX_ANISOTROPY_EXT, gl.getParameter(sides.MAX_TEXTURE_MAX_ANISOTROPY_EXT)];
    this.#shapes.set(WHOLE, this.#points(2, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1])));
    gl.enable(gl.BLEND);
    gl.depthFunc(gl.LEQUAL);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // The colors are multiplied by alpha already.
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  }

  /** `each` is how many numbers a point has. `order` says which points to draw, or is empty for all. */
  add({ number, each, points, order }) {
    this.#shapes.set(number, this.#points(each, points, order));
  }

  /** The same with only the room for them, which `fill` fills a part at a time. */
  open({ number, each, points, order }) {
    this.#shapes.set(number, this.#points(each, points.byteLength, order, order.byteLength));
  }

  /** `part` is a part of the points or of the order, which starts at number `from` there. */
  fill(number, from, part) {
    const gl = this.#gl;
    const { list, buffer } = this.#shapes.get(number);
    const kind = part instanceof Float32Array ? gl.ARRAY_BUFFER : gl.ELEMENT_ARRAY_BUFFER;
    gl.bindVertexArray(list); // It knows the order, but not the points.
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferSubData(kind, part.BYTES_PER_ELEMENT * from, part);
  }

  /** Lets go of a shape. */
  drop(number) {
    const { buffer, turns, list, tables } = this.#shapes.get(number);
    for (const table of tables.values()) this.#gl.deleteTexture(table.texture);
    this.#gl.deleteBuffer(buffer);
    this.#gl.deleteBuffer(turns);
    this.#gl.deleteVertexArray(list);
    this.#shapes.delete(number);
  }

  /** Puts a decoded picture of a tile on the graphics card. */
  addRaster(number, bitmap) {
    const gl = this.#gl;
    this.#bind(number, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  dropRaster(number) {
    const picture = this.#pictures.get(number);
    if (!picture) return;
    this.#gl.deleteTexture(picture.texture);
    this.#gl.deleteFramebuffer(picture.frame ?? null);
    this.#pictures.delete(number);
  }

  /** Lets go of all that belongs to tiles. The atlases stay. */
  forget() {
    for (const number of this.#shapes.keys()) if (number > 0) this.drop(number);
    for (const number of this.#pictures.keys()) if (number > 0) this.dropRaster(number);
  }

  /** Puts the graphics card back the way this drawing expects it, after a custom layer or at the start of a frame with one. */
  #baseState() {
    const gl = this.#gl;
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    gl.disable(gl.STENCIL_TEST);
    gl.stencilMask(0xFFFFFFFF);
    gl.stencilFunc(gl.ALWAYS, 0, 0xFF);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendColor(0, 0, 0, 0);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.depthRange(0, 1);
    gl.depthFunc(gl.LEQUAL);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    this.#samplers ??= gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS);
    for (let unit = 0; unit < this.#samplers; unit++) gl.bindSampler(unit, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#target[0]);
    gl.viewport(0, 0, this.#target[1], this.#target[2]);
    this.#program = null;
    this.#how = null;
    this.#marks = [ALL, -1];
  }

  #customDefaults(how) {
    this.#baseState();
    const gl = this.#gl;
    if (how & 128) {
      gl.blendFuncSeparate(gl.CONSTANT_COLOR, gl.ONE, gl.CONSTANT_COLOR, gl.ONE);
      gl.blendColor(1 / 8, 1 / 8, 1 / 8, 0);
    }
    if (how & DEEP) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); } else gl.disable(gl.DEPTH_TEST);
  }

  /** Calls the prerender of each custom layer that this frame draws on the screen, before anything else is drawn. */
  #prerender(calls) {
    const found = [];
    const seen = new Set();
    const made = new Map();
    let at = 0;
    while (at < calls.length) {
      const call = calls[at++];
      if (call === CUSTOM) {
        const [mode, , len] = calls.subarray(at, at + 3);
        const id = new TextDecoder().decode(Uint8Array.from(calls.subarray(at + 3, at + 3 + len)));
        at += 3 + len + (mode === 2 ? 6 : 0);
        if (mode !== 2 && !seen.has(id)) { seen.add(id); found.push(id); }
      } else if (call === DRAW) at += 10 + calls[at + 9];
      else if (call === TARGET || call === WIPE) at += 5;
      else if (call === MAKE) {
        made.set(`${calls[at]}:${calls[at + 1]}`, this.#kinds[calls[at + 2]][0] === this.#gl.RGBA ? 4 : 1);
        at += 6 + Math.max(calls[at + 5], 0);
      } else if (call === COPY) at += 9;
      else if (call === WRITE) {
        const [number, table, , , width, height] = calls.subarray(at, at + 6);
        const channels = made.get(`${number}:${table}`) ?? (this.#find(number, table)?.kind === this.#gl.RGBA ? 4 : 1);
        at += 6 + width * height * channels;
      } else if (call === ORDER) at += 2 + calls[at + 1];
      else if (call === KEEP) at += 1;
      else throw new Error(`there is no call ${call}`);
    }
    for (const id of found) {
      this.#customDefaults(0);
      try { this.canvas.custom.prerender(this.#gl, id); } finally { this.#baseState(); }
    }
  }

  /** `pages` are the pictures of the page, by number. */
  follow(calls, pages) {
    const gl = this.#gl;
    if (this.canvas.custom.any()) {
      this.#target = [null, gl.drawingBufferWidth, gl.drawingBufferHeight];
      this.#baseState();
      this.#prerender(calls);
      this.#baseState();
    }
    let at = 0;
    const take = (count) => calls.subarray(at, at += count);
    while (at < calls.length) {
      const call = calls[at++];
      if (call === DRAW) {
        at = this.#draw(calls, at);
      } else if (call === MAKE) {
        const [number, table, holds, width, height, count] = take(6);
        this.#make(number, table, holds, width, height, count < 0, take(Math.max(count, 0)));
      } else if (call === TARGET) {
        this.#aim(...take(5));
      } else if (call === WIPE) {
        const [what, ...color] = take(5);
        this.#set(0); // What is not drawn is not cleared.
        gl.clearColor(...color);
        gl.clear((what & 1 && gl.COLOR_BUFFER_BIT) | (what & 2 && gl.STENCIL_BUFFER_BIT) | (what & 4 && gl.DEPTH_BUFFER_BIT));
      } else if (call === COPY) {
        const [page, left, top, width, height, number, table, x, y] = take(9);
        const { data, width: whole } = pages.get(page);
        const how = { UNPACK_ROW_LENGTH: whole, UNPACK_SKIP_PIXELS: left, UNPACK_SKIP_ROWS: top, UNPACK_PREMULTIPLY_ALPHA_WEBGL: true };
        for (const [name, value] of Object.entries(how)) gl.pixelStorei(gl[name], value);
        this.#write(number, table, x, y, width, height, new Uint8Array(data.buffer, data.byteOffset, data.length));
        for (const name of Object.keys(how)) gl.pixelStorei(gl[name], 0);
      } else if (call === WRITE) {
        const [number, table, x, y, width, height] = take(6);
        const { kind, type } = this.#find(number, table);
        const pixels = take(width * height * (kind === gl.RGBA ? 4 : 1));
        this.#write(number, table, x, y, width, height, type === gl.FLOAT ? pixels : new Uint8Array(pixels));
      } else if (call === ORDER) {
        const [number, count] = take(2);
        const shape = this.#shapes.get(number);
        shape.turns ??= gl.createBuffer();
        shape.wide = true;
        gl.bindVertexArray(shape.list);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shape.turns);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(take(count)), gl.DYNAMIC_DRAW);
      } else if (call === KEEP) {
        const { width, height } = this.#bind(calls[at++], 0);
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
      } else if (call === CUSTOM) {
        at = this.#customCall(calls, at);
      } else {
        throw new Error(`there is no call ${call}`);
      }
    }
  }

  /** Draws, and says where the next call is. */
  #draw(calls, from) {
    const gl = this.#gl;
    const [number, how, marks, mark, points, order, make, first, count, length] = calls.subarray(from, from += 10);
    const end = from + length;
    const { program, places } = this.#programs[number] ??= makeProgram(gl, number);
    if (this.#program !== program) gl.useProgram(this.#program = program);
    for (let at = from, unit = 0; at < end;) {
      const place = places[calls[at]];
      const size = calls[at + 1];
      at += 2;
      if (size > 0) {
        if (place) this.#give(place, calls, at, size);
        at += size;
        continue;
      }
      if (place) {
        const picture = this.#find(calls[at], calls[at + 1]);
        if (!picture && calls[at] !== 0) return end;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, picture?.texture ?? null);
        if (picture) this.#read(picture, calls[at + 2]);
        gl.uniform1i(place.at, unit++);
      }
      at += 3;
    }
    this.#set(how);
    this.#stay(marks, mark);
    const { list, turns, wide } = this.#shapes.get(points);
    const kind = [gl.TRIANGLES, gl.TRIANGLE_STRIP, gl.LINES][make];
    gl.bindVertexArray(list);
    const other = order && this.#shapes.get(order);
    if (other) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, other.turns);
    if (other || turns) {
      const big = (other || { wide }).wide;
      gl.drawElements(kind, count, big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, first * (big ? 4 : 2));
    } else gl.drawArrays(kind, first, count);
    return end;
  }

  /** Gives numbers to the program in use. */
  #give({ at, type }, calls, from, count) {
    const gl = this.#gl;
    if (type === gl.FLOAT_VEC4) gl.uniform4fv(at, calls, from, count);
    else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(at, false, calls, from, count);
    else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, calls, from, count);
    else if (type === gl.FLOAT) gl.uniform1f(at, calls[from]);
    else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, calls, from, count);
    else gl.uniform1i(at, calls[from]);
  }

  /** Draws a custom layer, and puts back what its code may have changed. */
  #customCall(calls, at) {
    const gl = this.#gl;
    const [mode, how, len] = calls.subarray(at, at + 3);
    const id = new TextDecoder().decode(Uint8Array.from(calls.subarray(at + 3, at + 3 + len)));
    at += 3 + len;
    const extra = mode === 2 ? calls.subarray(at, at += 6) : undefined;
    this.#customDefaults(how);
    try {
      this.canvas.custom.draw(gl, id, mode, extra);
    } finally {
      this.#baseState();
    }
    return at;
  }

  #set(how) {
    const gl = this.#gl;
    const state = how;
    const changed = this.#how === null ? 0x7ff : this.#how ^ state;
    if (!changed) return;
    this.#how = state;
    const turn = (what, on) => { if (on) gl.enable(what); else gl.disable(what); };
    if (changed & DEEP) turn(gl.DEPTH_TEST, how & DEEP);
    if (changed & EXACT) gl.depthFunc(how & EXACT ? gl.EQUAL : gl.LEQUAL);
    if (changed & FRONT) turn(gl.CULL_FACE, how & FRONT);
    if (changed & UNSEEN) { const seen = !(how & UNSEEN); gl.colorMask(seen, seen, seen, seen); }
    if (changed & (ADDS | SCREENS | REPLACES | 384)) {
      if (state & 128) {
        if (state & 256) gl.blendFunc(gl.ONE, gl.ONE);
        else { gl.blendFunc(gl.CONSTANT_COLOR, gl.ONE); gl.blendColor(1 / 8, 1 / 8, 1 / 8, 0); }
      } else gl.blendFunc(gl.ONE, how & ADDS ? gl.ONE : how & SCREENS ? gl.ONE_MINUS_SRC_COLOR : how & REPLACES ? gl.ZERO : gl.ONE_MINUS_SRC_ALPHA);
    }
  }

  #stay(marks, mark) {
    const gl = this.#gl;
    const [before, old] = this.#marks;
    if (before === marks && old === mark) return;
    this.#marks = [marks, mark];
    if (marks === ALL) return gl.disable(gl.STENCIL_TEST);
    if (before === ALL) gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(marks === MARKS ? gl.ALWAYS : gl.EQUAL, mark, 255);
    if (before !== marks) gl.stencilOp(gl.KEEP, gl.KEEP, marks === MARKED ? gl.KEEP : marks === MARKS ? gl.REPLACE : gl.INCR);
  }

  #find(number, table) { return table ? this.#shapes.get(number)?.tables.get(table) : this.#pictures.get(number); }

  /** Gets a picture ready to be filled. The first time, it makes one. */
  #bind(number, table) {
    const gl = this.#gl;
    let picture = this.#find(number, table);
    gl.activeTexture(gl.TEXTURE0);
    if (picture) {
      gl.bindTexture(gl.TEXTURE_2D, picture.texture);
    } else {
      picture = { texture: gl.createTexture() };
      if (table) this.#shapes.get(number).tables.set(table, picture);
      else this.#pictures.set(number, picture);
      gl.bindTexture(gl.TEXTURE_2D, picture.texture);
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    }
    picture.small = false;
    return picture;
  }

  #make(number, table, holds, width, height, stays, numbers) {
    const gl = this.#gl;
    const picture = this.#bind(number, table);
    if (stays && picture.width === width && picture.height === height) return;
    [picture.width, picture.height] = [width, height];
    const [inside, kind, type] = this.#kinds[holds];
    const all = numbers.length === 0 ? null : type === gl.UNSIGNED_BYTE ? new Uint8Array(numbers) : numbers;
    gl.texImage2D(gl.TEXTURE_2D, 0, inside, width, height, 0, kind, type, all);
    [picture.kind, picture.type] = [kind, type];
  }

  #write(number, table, x, y, width, height, pixels) {
    const { kind, type } = this.#bind(number, table);
    this.#gl.texSubImage2D(this.#gl.TEXTURE_2D, 0, x, y, width, height, kind, type, pixels);
  }

  /** Says how the picture in use is read. */
  #read(picture, how) {
    const gl = this.#gl;
    if (how >= SMALLER && !picture.small) {
      gl.generateMipmap(gl.TEXTURE_2D);
      picture.small = true;
    }
    if (picture.read === how) return;
    picture.read = how;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, [gl.NEAREST, gl.LINEAR, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR_MIPMAP_NEAREST, gl.LINEAR_MIPMAP_NEAREST][how]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, how ? gl.LINEAR : gl.NEAREST);
    if (how >= SMALLER && this.#sharp) gl.texParameterf(gl.TEXTURE_2D, this.#sharp[0], how === CLOSEST ? 1 : this.#sharp[1]);
  }

  /** What is drawn next goes to this picture, or for 0 to the screen. */
  #aim(number, table, width, height, marked) {
    const gl = this.#gl;
    gl.viewport(0, 0, width, height);
    this.#target = [null, width, height];
    if (number === 0) return gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const picture = this.#find(number, table);
    picture.small = false;
    const room = marked && (this.#rooms[marked] ??= { buffer: gl.createRenderbuffer() });
    if (room && (room.width !== width || room.height !== height)) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, room.buffer);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, room.width = width, room.height = height);
    }
    if (picture.frame) { gl.bindFramebuffer(gl.FRAMEBUFFER, picture.frame); return this.#target[0] = picture.frame; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#target[0] = picture.frame = gl.createFramebuffer());
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture.texture, 0);
    if (room) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, room.buffer);
  }

  /** `points` and `room` can also be only how many bytes there will be. */
  #points(each, points, order = [], room = order) {
    const gl = this.#gl;
    const list = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(list);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    for (let from = 0; from < each; from += 2) {
      // A program takes two numbers in each place. A single number at the end is the group, in place 3.
      const [place, count] = from + 1 < each ? [from / 2, 2] : [3, 1];
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, count, gl.FLOAT, false, 4 * each, 4 * from);
    }
    const turns = order.length > 0 ? gl.createBuffer() : null;
    if (turns) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, turns);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, room, gl.STATIC_DRAW);
    }
    return { list, buffer, turns, wide: order.BYTES_PER_ELEMENT === 4, tables: new Map() };
  }
}
