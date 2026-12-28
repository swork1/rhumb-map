// The pictures with all icons and all letters on the graphics card, and the programs that draw them. `pkg/view/symbols/squares.blood` says what
// the looks are.

// A corner goes `beside` its place in pixels of the page, before the size, and `around` is where it is in the atlas.
export const SQUARE_PLACE = `
uniform mat4 matrix;
uniform vec2 size;
uniform float ratio;
uniform vec2 tilt; // How much lower the map gets when it is tilted, and how much nearer a pixel further down is.
uniform vec3 turn; // The cosine and sine of how far they turn with the map, and 1 when they lie on it.
in vec2 point;
in vec2 beside;
in vec2 around;
in vec2 group; // The second number is that of the icon or the words.
uniform highp vec2 time; // Now, and how long it takes to come or go, in milliseconds.
uniform highp sampler2D shown; // For each icon or words: when it began to come, or to go if that is below 0, how far it moves, and how far it turns.
#ifdef BY
  uniform highp sampler2D table;
  vec4 look(int i) { int at = int(group.x) * 3 + i; return texelFetch(table, ivec2(at % ROW, at / ROW), 0); }
#else
  uniform vec4 looks[3];
  vec4 look(int i) { return looks[i]; }
#endif
out highp vec2 place;
flat out highp vec4 color;
flat out highp vec4 halo;
flat out highp vec4 sizes;
flat out highp float strength; // from 0 to 1
flat out highp float fine; // how many pixels of the screen there are for one of the page
void main() {
  color = look(0);
  halo = look(1);
  sizes = look(2);
  gl_Position = matrix * vec4(point, 0, 1);
  int number = int(group.y);
  vec4 own = texelFetch(shown, ivec2(number % ROW, number / ROW), 0);
  float over = radians(own.w);
  vec2 away = vec2(beside.x * cos(over) - beside.y * sin(over), beside.x * sin(over) + beside.y * cos(over)) + own.yz;
  // Further away they get only half as much smaller as the map.
  float far = max(gl_Position.w, 0.01), larger = min(0.5 + 0.5 / far, 4.0);
  // What lies on the map has less room for its soft edge from top to bottom.
  fine = ratio * larger * (turn.z != 0.0 ? tilt.x : 1.0);
  vec4 by = vec4(vec2(away.x * turn.x + away.y * turn.y, away.x * turn.y - away.y * turn.x) * sizes.x * larger * 2.0 * ratio / size * far, 0, 0);
  if (turn.z != 0.0) by = vec4(by.x, by.y * tilt.x, 0, by.y * size.y / 2.0 / ratio * tilt.y);
  gl_Position += by;
  place = around;
  strength = time.y > 0.0 ? clamp((time.x - abs(own.x)) / time.y, 0.0, 1.0) : 1.0;
  if (own.x < 0.0) strength = 1.0 - strength;
  if (own.x == 0.0 || strength == 0.0 || far <= 0.01) gl_Position = vec4(2, 2, 2, 1); // nowhere on the screen
}`;

// A letter, or an icon without colors, says in its alpha how far a pixel is from the edge: at 0.75 it is on it, and 1 is eight pixels.
export const SQUARE = `
precision highp float;
uniform sampler2D atlas;
uniform vec2 tilt;
uniform int parts; // 0 for all, 1 for only the halo, 2 for only what is inside
in vec2 place;
flat in vec4 color;
flat in vec4 halo;
flat in vec4 sizes;
flat in highp float strength;
flat in highp float fine;
out vec4 result;
void main() {
  bool exact = sizes.w == 2.0 && tilt.y == 0.0;
  vec4 found = texture(atlas, (exact ? floor(place) + 0.5 : place) / vec2(textureSize(atlas, 0)));
  if (sizes.w != 1.0) {
    result = parts == 1 ? vec4(0) : found * color.a * strength;
    return;
  }
  float inside = (found.a - 0.75) * 8.0 * sizes.x;
  float soft = 0.84 / fine;
  result = parts == 1 ? vec4(0) : color * smoothstep(-soft, soft, inside);
  if (parts != 2 && sizes.y > 0.0 && halo.a > 0.0) {
    float blur = soft + 1.19 * sizes.z;
    float around = min(smoothstep(-blur, blur, inside + sizes.y), 1.0 - smoothstep(0.0, 2.0 * blur, inside));
    result += halo * around * (1.0 - result.a);
  }
  result *= strength;
}`;

export class Atlas {
  #gl;
  #texture;
  #kind;

  /** The one for letters has only an alpha for each pixel. */
  constructor(gl, letters) {
    this.#gl = gl;
    this.#kind = letters ? gl.ALPHA : gl.RGBA;
  }

  /** Starts over with an empty one. */
  resize(width, height) {
    const gl = this.#gl;
    gl.deleteTexture(this.#texture ?? null);
    this.#texture = gl.createTexture();
    this.bind();
    gl.texImage2D(gl.TEXTURE_2D, 0, this.#kind, width, height, 0, this.#kind, gl.UNSIGNED_BYTE, null);
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.LINEAR);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Puts a piece of a picture in it. */
  put({ data, width: whole }, fromX, fromY, width, height, x, y) {
    const gl = this.#gl;
    this.bind();
    const how = { UNPACK_ROW_LENGTH: whole, UNPACK_SKIP_PIXELS: fromX, UNPACK_SKIP_ROWS: fromY, UNPACK_PREMULTIPLY_ALPHA_WEBGL: true };
    for (const [name, value] of Object.entries(how)) gl.pixelStorei(gl[name], value);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(data.buffer, data.byteOffset, data.length));
    for (const name of Object.keys(how)) gl.pixelStorei(gl[name], 0);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Puts a letter in it. */
  putLetter(x, y, width, height, pixels) {
    const gl = this.#gl;
    this.bind();
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, width, height, this.#kind, gl.UNSIGNED_BYTE, Uint8Array.from(pixels));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** The tables of looks are in the first place for textures, and this is in the second. */
  bind() {
    this.#gl.activeTexture(this.#gl.TEXTURE1);
    this.#gl.bindTexture(this.#gl.TEXTURE_2D, this.#texture);
  }
}
