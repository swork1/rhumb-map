// Follows the drawing steps from the WebAssembly with WebGL. `pkg/view/drawing.blood` says what each step means.

import { Atlas } from "./atlas.js";
import { Ground, sharpen } from "./ground.js";
import { Heatmap } from "./heatmap.js";
import {
  ATLAS, BUILDINGS, BUILDINGS_BY, CIRCLES, CIRCLES_BY, CLEAR, COVER, DASHED, DASHES, DRAPE, EDGES, EDGES_BY, HEATMAP_BEGIN, HEATMAP_COLORS, HEATMAP_DRAW, HEATMAP_POINTS, HEIGHTS, HILLSHADE, INPUTS, LINE_PAT, LINES, LINES_BY, NO_TILES, OFFSET, PATTERN, SLOPES,
  PATTERN_BY, PICTURE, PICTURE_DONE, PROGRAMS, PUT, PUT_LETTER, RASTER, ROW, SEEN_THROUGH, SKY, SORT, SQUARES, SQUARES_BY, STAND, TABLE, TILE, TILT, TIME, TRIANGLES, TRIANGLES_BY, UNIFORMS,
} from "./shaders.js";
import { giveSky } from "./sky.js";

const WHOLE = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
const WHOLE_SCREEN = new Float32Array([2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, -1, -1, 0, 1]);
const FURTHEST = WHOLE_SCREEN.map((n, i) => (i === 14 ? 1 : n));

export class Drawing {
  #gl;
  #programs = {}; // those that were needed so far
  #dashes; // of the next lines
  #time; // of the next icons and words
  #ratio;
  #tilt; // how much lower the map gets when it is tilted, how much nearer a pixel further down is, and where its middle is
  #square;
  #stand; // the heights that the next shapes stand on, and into how many parts they split each side
  #atlases;
  #shapes = new Map(); // number of a shape to where its points are, and its tables
  #rasters = new Map();
  #ground;
  #room; // how many pixels there are to draw on, to the right and down
  #heatmap;
  #heights; // of the last tile whose slopes were found

  constructor(gl) {
    this.#gl = gl;
    this.#atlases = [new Atlas(gl), new Atlas(gl, true)];
    this.#square = this.#points(2, WHOLE);
    this.#ground = new Ground(gl);
    this.#heatmap = new Heatmap(gl);
    gl.enable(gl.BLEND);
    gl.depthFunc(gl.LEQUAL);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // The colors are multiplied by alpha already.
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
    for (const table of tables.values()) this.#gl.deleteTexture(table);
    this.#gl.deleteBuffer(buffer);
    this.#gl.deleteBuffer(turns);
    this.#gl.deleteVertexArray(list);
    this.#shapes.delete(number);
  }

  /** Uploads a decoded raster tile bitmap to a texture. */
  addRaster(number, bitmap) {
    const gl = this.#gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    this.#rasters.set(number, { texture, small: false });
  }

  /** Makes the smaller copies of a picture. */
  #addSmall(raster) {
    const gl = this.#gl;
    gl.generateMipmap(gl.TEXTURE_2D);
    sharpen(gl);
    raster.small = true;
  }

  dropRaster(number) {
    this.#gl.deleteTexture(this.#rasters.get(number)?.texture ?? null); // Without one, this does nothing.
    this.#rasters.delete(number);
  }

  /** Lets go of all shapes. */
  forget() {
    for (const number of this.#shapes.keys()) this.drop(number);
    for (const number of this.#rasters.keys()) this.dropRaster(number);
    this.#heatmap.forget();
    this.#gl.deleteTexture(this.#heights ?? null);
    this.#heights = undefined;
  }

  /** `ratio` is how many pixels of the canvas there are for one of the page. `pictures` are those of the page, by number. */
  follow(steps, ratio, pictures) {
    const gl = this.#gl;
    this.#ratio = ratio;
    this.#tilt = [1, 0, 0, 0];
    this.#stand = [undefined, 0];
    let sky; // its numbers, if there is one
    const screen = this.#room = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    gl.viewport(0, 0, ...screen);
    let picture; // of the ground, which is being drawn
    let tilt; // of the screen
    let at = 0;
    let measure; // for dashes or line-pattern in the next step
    let offset; // for line-offset in the next step
    let linePat; // for line-pattern in the next step
    let once = false; // whether buildings draw each pixel once
    const take = (count) => steps.subarray(at, at += count);
    while (at < steps.length) {
      const [step] = take(1);
      if (step === CLEAR) {
        gl.clearColor(...take(4));
        gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      } else if (step === COVER) {
        gl.disable(gl.STENCIL_TEST);
        this.#draw(COVER, this.#square, gl.TRIANGLE_STRIP, 0, 4, { color: take(4), matrix: WHOLE_SCREEN });
      } else if (step === TILE) {
        const [mark] = take(1);
        gl.enable(gl.STENCIL_TEST);
        gl.colorMask(false, false, false, false);
        gl.stencilFunc(gl.ALWAYS, mark, 255);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        this.#draw(COVER, this.#square, gl.TRIANGLE_STRIP, 0, 4, { color: WHOLE.subarray(0, 4), matrix: take(16) });
        gl.colorMask(true, true, true, true);
      } else if (step === NO_TILES) {
        gl.clear(gl.STENCIL_BUFFER_BIT);
      } else if (step === TRIANGLES || step === EDGES || step === LINES) {
        const [shape, first, count, mark] = take(4);
        this.#stayInside(mark);
        const looks = { color: take(4), sizes: step === LINES ? take(4) : undefined, matrix: take(16), measure, offset, linePat };
        this.#draw(step, this.#shapes.get(shape), step === EDGES ? gl.LINES : gl.TRIANGLES, first, count, looks);
        measure = offset = linePat = undefined;
      } else if (step === TABLE) {
        const [shape, layer, count] = take(3);
        this.#fillTable(this.#shapes.get(shape).tables, layer, take(count));
      } else if (step === TRIANGLES_BY || step === EDGES_BY || step === LINES_BY || step === CIRCLES_BY) {
        const [number, first, count, mark, layer] = take(5);
        this.#stayInside(mark);
        const shape = this.#shapes.get(number);
        gl.bindTexture(gl.TEXTURE_2D, shape.tables.get(layer));
        this.#draw(step, shape, step === EDGES_BY ? gl.LINES : gl.TRIANGLES, first, count, { matrix: take(16), measure, offset, linePat });
        measure = offset = linePat = undefined;
      } else if (step === PATTERN || step === PATTERN_BY) {
        const [number, first, count, mark] = take(4);
        this.#stayInside(mark);
        const shape = number < 0 ? this.#square : this.#shapes.get(number);
        if (step === PATTERN_BY) gl.bindTexture(gl.TEXTURE_2D, shape.tables.get(take(1)[0]));
        const raw = step === PATTERN ? take(13) : undefined;
        const looks = raw ? [...raw.subarray(0, 4), raw[6], raw[7], raw[8], 0, ...raw.subarray(9, 13)] : undefined;
        this.#draw(step, shape, number < 0 ? gl.TRIANGLE_STRIP : gl.TRIANGLES, first, count, { looks, scale: raw ? raw.subarray(4, 6) : take(2), matrix: take(16), patAtlas: true });
      } else if (step === SQUARES || step === SQUARES_BY) {
        const [number, first, count, mark, atlas, parts, shown] = take(7);
        const turn = take(3);
        this.#stayInside(mark);
        const shape = this.#shapes.get(number);
        if (step === SQUARES_BY) gl.bindTexture(gl.TEXTURE_2D, shape.tables.get(take(1)[0]));
        const looks = step === SQUARES ? take(12) : undefined;
        this.#draw(step, shape, gl.TRIANGLES, first, count, { looks, matrix: take(16), atlas: this.#atlases[atlas], parts, turn, shown: shape.tables.get(shown) });
      } else if (step === CIRCLES) {
        const [shape, first, count, mark] = take(4);
        this.#stayInside(mark);
        this.#draw(step, this.#shapes.get(shape), gl.TRIANGLES, first, count, { looks: take(12), matrix: take(16) });
      } else if (step === BUILDINGS) {
        const [number, count, layer] = take(3);
        const shape = this.#shapes.get(number);
        if (layer) gl.bindTexture(gl.TEXTURE_2D, shape.tables.get(layer));
        const all = layer ? {} : { color: take(4), sizes: take(4) };
        gl.enable(gl.DEPTH_TEST);
        if (!once) gl.disable(gl.STENCIL_TEST);
        this.#draw(layer ? BUILDINGS_BY : BUILDINGS, shape, gl.TRIANGLES, 0, count, { ...all, looks: take(12), matrix: take(16) });
        gl.disable(gl.DEPTH_TEST);
      } else if (step === SEEN_THROUGH) {
        const [pass] = take(1);
        once = pass === 2;
        gl.colorMask(pass !== 1, pass !== 1, pass !== 1, pass !== 1);
        gl.depthFunc(once ? gl.EQUAL : gl.LEQUAL);
        if (once) {
          gl.enable(gl.STENCIL_TEST);
          gl.stencilFunc(gl.EQUAL, 0, 255);
          gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
        }
      } else if (step === HEATMAP_BEGIN) { this.#heatmap.begin(...this.#room);
      } else if (step === HEATMAP_POINTS || step === -HEATMAP_POINTS) {
        const [number, first, count, layer, radius, weight, intensity] = take(7), shape = this.#shapes.get(number);
        if (step === -HEATMAP_POINTS) gl.bindTexture(gl.TEXTURE_2D, shape.tables.get(layer));
        this.#draw(step, shape, gl.TRIANGLES, first, count, { looks: [radius, weight, intensity, 0], matrix: take(16) });
      } else if (step === HEATMAP_COLORS) { this.#heatmap.colors(Uint8Array.from(take(1024), (v) => Math.round(v * 255)));
      } else if (step === HEATMAP_DRAW) {
        const [opacity] = take(1);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.#room === screen ? null : this.#ground.frame);
        gl.viewport(0, 0, ...this.#room);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.#heatmap.texture);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.#heatmap.ramp);
        this.#draw(HEATMAP_DRAW, this.#square, gl.TRIANGLE_STRIP, 0, 4, { matrix: WHOLE_SCREEN, rect: [0, 0, 1, 1], opacity, adjust: [0, 0, 1, 1], contrast: 0 });
        gl.activeTexture(gl.TEXTURE0);
      } else if (step === ATLAS) {
        const [which] = take(1);
        this.#atlases[which].resize(...take(2));
      } else if (step === PUT) {
        const [picture] = take(1);
        this.#atlases[0].put(pictures.get(picture), ...take(6));
      } else if (step === PUT_LETTER) {
        const [x, y, width, height] = take(4);
        this.#atlases[1].putLetter(x, y, width, height, take(width * height));
      } else if (step === SORT) {
        const [number, count] = take(2);
        const shape = this.#shapes.get(number);
        shape.turns ??= gl.createBuffer();
        shape.wide = true;
        gl.bindVertexArray(shape.list);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shape.turns);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(take(count)), gl.DYNAMIC_DRAW);
      } else if (step === TILT) {
        this.#tilt = take(4);
      } else if (step === TIME) {
        this.#time = take(2);
      } else if (step === DASHES) {
        const pattern = take(3);
        this.#dashes = { pattern, ends: take(2 * pattern[2]) };
      } else if (step === DASHED) {
        [measure] = take(1);
      } else if (step === OFFSET) {
        const [by, value] = take(2);
        offset = by ? true : value;
      } else if (step === LINE_PAT) {
        const [by, m] = take(2);
        measure = m;
        linePat = by ? true : take(6);
      } else if (step === PICTURE) {
        const [number, side, ratio] = take(3);
        picture = this.#ground.begin(side, this.#rasters.get(number)?.texture);
        this.#rasters.set(number, { texture: picture, small: true });
        this.#room = [side, side];
        this.#ratio = ratio;
        tilt = this.#tilt;
        this.#tilt = [1, 0, 0, 0];
      } else if (step === PICTURE_DONE) {
        this.#ground.end(picture);
        this.#room = screen;
        this.#ratio = ratio;
        this.#tilt = tilt;
      } else if (step === DRAPE) {
        const [number, net, order, count, points] = take(5);
        const part = take(3);
        this.#ground.drape(this.#rasters.get(number).texture, this.#shapes.get(net), this.#shapes.get(order), count, points, part, take(16), sky);
      } else if (step === HEIGHTS) {
        const [number, side] = take(2);
        this.#rasters.set(number, { texture: this.#ground.heights(side, take(side * side), this.#rasters.get(number)?.texture) });
      } else if (step === SLOPES) {
        const [number, side, scale] = take(3);
        const texture = this.#ground.beginSlopes(side - 2);
        this.#heights = this.#ground.heights(side, take(side * side), this.#heights);
        gl.disable(gl.STENCIL_TEST);
        this.#draw(SLOPES, this.#square, gl.TRIANGLE_STRIP, 0, 4, { matrix: WHOLE_SCREEN, rect: [0, 0, 1, 1], looks: [scale, 0, 0, 0] });
        this.#rasters.set(number, { texture });
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, ...screen);
      } else if (step === STAND) {
        const [number, split] = take(2);
        this.#stand = number ? [this.#rasters.get(number).texture, split] : [undefined, 0];
      } else if (step === SKY) {
        const [over] = take(1);
        sky = take(19);
        gl.disable(gl.STENCIL_TEST);
        // It is as far away as can be, and what is in front of that stays.
        if (over) gl.enable(gl.DEPTH_TEST);
        this.#draw(SKY, this.#square, gl.TRIANGLE_STRIP, 0, 4, { matrix: FURTHEST, sky, over });
        gl.disable(gl.DEPTH_TEST);
      } else if (step === RASTER) {
        const [id, opacity, hue, bmin, bmax, sat, contrast, nearest] = take(8);
        const rect = take(4);
        const matrix = take(16);
        const raster = this.#rasters.get(id);
        if (!raster) continue;
        gl.disable(gl.STENCIL_TEST);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, raster.texture);
        const filter = nearest > 0.5 ? gl.NEAREST : gl.LINEAR;
        // What is far away on a tilted map comes from smaller copies of the picture, or it would flicker.
        const far = filter === gl.LINEAR && this.#tilt[1] !== 0;
        if (far && !raster.small) this.#addSmall(raster);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, far ? gl.LINEAR_MIPMAP_LINEAR : filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
        this.#draw(RASTER, this.#square, gl.TRIANGLE_STRIP, 0, 4, { matrix, rect, opacity, adjust: [hue, bmin, bmax, sat], contrast });
      } else if (step === HILLSHADE) {
        const [id] = take(1);
        const shade = take(60);
        const rect = take(4);
        const matrix = take(16);
        const raster = this.#rasters.get(id);
        if (!raster) throw new Error(`there is no hillshade table ${id}`);
        gl.disable(gl.STENCIL_TEST);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, raster.texture);
        const filter = shade[3] > 0.5 ? gl.NEAREST : gl.LINEAR;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
        this.#draw(HILLSHADE, this.#square, gl.TRIANGLE_STRIP, 0, 4, { matrix, rect, shade, slopeTable: 0 });
      } else {
        throw new Error(`there is no drawing step ${step}`);
      }
    }
  }

  /** Draws only where the tile with this mark is, or everywhere for 0. */
  #stayInside(mark) {
    const gl = this.#gl;
    if (mark === 0) return gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.EQUAL, mark, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
  }

  /** Puts the looks of all groups in the table of a layer. */
  #fillTable(tables, layer, looks) {
    const gl = this.#gl;
    if (!tables.has(layer)) tables.set(layer, gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, tables.get(layer));
    // Only whole rows can be sent, so the last one is filled up.
    const width = Math.min(looks.length / 4, ROW);
    const height = Math.ceil(looks.length / 4 / width);
    const all = new Float32Array(4 * width * height);
    all.set(looks);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, all);
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.NEAREST);
  }

  /** With `measure`, lines have the dashes that came last. */
  #draw(step, { list, turns, wide }, kind, first, count, { matrix, color, sizes, looks, measure, offset, linePat, scale, patAtlas, atlas, parts, turn, shown, opacity, adjust, contrast, rect, sky, over, shade, slopeTable }) {
    const gl = this.#gl;
    const pat = linePat !== undefined;
    const { program, places } = this.#program(step, measure !== undefined && !pat, offset !== undefined, pat);
    gl.useProgram(program);
    gl.bindVertexArray(list);
    gl.uniformMatrix4fv(places.matrix, false, matrix);
    gl.uniform2fv(places.size, this.#room);
    gl.uniform1f(places.ratio, this.#ratio);
    gl.uniform4fv(places.tilt, this.#tilt);
    if (places.split) {
      gl.uniform1f(places.split, this.#stand[1]);
      gl.uniform1i(places.heights, 3);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.#stand[0] ?? null);
      gl.activeTexture(gl.TEXTURE0);
    }
    // What is behind a mountain is hidden.
    const deep = this.#stand[1] > 0 && (step === CIRCLES || step === CIRCLES_BY);
    if (deep) { gl.enable(gl.DEPTH_TEST); gl.depthMask(false); }
    if (patAtlas || pat) {
      this.#atlases[0].bind();
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(places.atlas, 1);
    }
    if (scale) gl.uniform2fv(places.scale, scale);
    if (atlas) {
      atlas.bind();
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, shown);
      gl.uniform1i(places.shown, 2);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(places.atlas, 1);
      gl.uniform1i(places.parts, parts);
      gl.uniform3fv(places.turn, turn);
      gl.uniform2fv(places.time, this.#time);
    }
    if (color) gl.uniform4fv(places.color, color);
    if (rect) gl.uniform4fv(places.rect, rect);
    if (sky) {
      giveSky(gl, places, sky);
      gl.uniform1i(places.over, over);
    }
    if (opacity !== undefined) {
      gl.uniform1i(places.atlas, 0);
      gl.uniform1f(places.opacity, opacity);
      gl.uniform4fv(places.adjust, adjust);
      gl.uniform1f(places.contrast, contrast);
      gl.uniform1i(places.accum, 0);
      gl.uniform1i(places.colors, 1);
    }
    if (sizes) gl.uniform4fv(places.sizes, sizes);
    if (looks) gl.uniform4fv(places.looks, looks);
    if (slopeTable !== undefined) gl.uniform1i(places.slopeTable, slopeTable);
    if (shade) gl.uniform4fv(places.shade, shade);
    if (measure !== undefined) gl.uniform1f(places.measure, measure);
    if (measure !== undefined && !pat) {
      gl.uniform3fv(places.pattern, this.#dashes.pattern);
      if (this.#dashes.ends.length) gl.uniform2fv(places.dashes, this.#dashes.ends);
    }
    if (pat && typeof linePat !== "boolean") gl.uniform4fv(places.rect, linePat.subarray(0, 4));
    if (typeof offset === "number") gl.uniform1f(places.offset, offset);
    if (turns) gl.drawElements(kind, count, wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, first * (wide ? 4 : 2));
    else gl.drawArrays(kind, first, count);
    if (deep) { gl.disable(gl.DEPTH_TEST); gl.depthMask(true); }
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
      // A single number at the end is the group.
      const [place, count] = from + 1 < each ? [from / 2, 2] : [INPUTS.indexOf("group"), 1];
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

  /** The program for a step. The first time, the graphics card has to prepare it. */
  #program(step, dashed, shifted, pat) {
    const name = `${step} ${dashed} ${shifted} ${pat}`;
    if (this.#programs[name]) return this.#programs[name];
    const gl = this.#gl;
    const [place, paint, ...defined] = PROGRAMS[step];
    if (dashed) defined.push("DASH");
    if (shifted) defined.push("SHIFT");
    if (pat) defined.push("PAT");
    const start = ["#version 300 es", `#define ROW ${ROW}`, ...defined.map((what) => `#define ${what}`), ""].join("\n");
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, place], [gl.FRAGMENT_SHADER, paint]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, start + text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    INPUTS.forEach((name, i) => gl.bindAttribLocation(program, i, name));
    gl.linkProgram(program);
    // A lost context also fails here. It is set up again when the browser gives it back.
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`the graphics card refused a program: ${gl.getProgramInfoLog(program)}`);
    }
    const places = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]));
    return this.#programs[name] = { program, places };
  }
}
