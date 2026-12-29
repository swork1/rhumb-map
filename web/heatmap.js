// What the graphics card runs for heatmaps. `pkg/view/heatmap.blood` says what the steps are.
/** `stands` says how high the ground is where a point is. */
export const heatmap_place = (stands) => `
uniform mat4 matrix; uniform vec2 size; uniform float ratio; ${stands} uniform vec4 looks; in vec2 point; in vec2 beside; // looks: radius, weight, intensity, 0
#ifdef BY
  uniform highp sampler2D table; in vec2 group;
  vec4 look() { int at = int(group.x); return texelFetch(table, ivec2(at % ROW, at / ROW), 0); }
#endif
out highp vec2 away; flat out highp float strength;
void main() {
#ifdef BY
  vec4 h = look(); float radius = h.x, weight = h.y;
#else
  float radius = looks.x, weight = looks.y;
#endif
  float peak = weight * looks.z; float reach = radius * sqrt(max(-2.0 * log(1.0 / 4080.0 / peak / 0.3989422804014327), 0.0)) / 3.0;
  gl_Position = on_ground(matrix * vec4(point, height_at(point), 1), point, beside * reach); away = beside * (reach / radius); strength = 0.3989422804014327 * peak;
}`;
export const HEATMAP_ADD = `precision highp float;
in highp vec2 away; flat in highp float strength; out vec4 result; void main() { result = vec4(strength * exp(-4.5 * dot(away, away)), 1.0, 1.0, 1.0); }`;
export const HEATMAP_PAINT = `precision highp float;
uniform sampler2D accum; uniform sampler2D colors; uniform float opacity; in highp vec2 place; out vec4 result;
void main() { float density = clamp(texture(accum, place).r, 0.0, 1.0); vec4 c = texture(colors, vec2(density, 0.5)); float a = c.a * opacity; result = vec4(c.rgb * a, a); }`;
export class Heatmap { // The picture where the points of a heatmap add up, and its colors.
  #gl; #texture; #framebuffer; #colors; #size; #float;
  constructor(gl) { this.#gl = gl; this.#float = Boolean(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float")); }
  begin(width, height) {
    const gl = this.#gl, [w, h] = [Math.ceil(width / 4), Math.ceil(height / 4)];
    if (!this.#texture || this.#size[0] !== w || this.#size[1] !== h) {
      if (this.#texture) { gl.deleteTexture(this.#texture); gl.deleteFramebuffer(this.#framebuffer); }
      this.#size = [w, h]; this.#texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.#texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, this.#float ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, this.#float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.LINEAR); for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
      this.#framebuffer = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.#framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.#texture, 0);
    } else gl.bindFramebuffer(gl.FRAMEBUFFER, this.#framebuffer);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.STENCIL_TEST); gl.disable(gl.DEPTH_TEST);
  }
  colors(bytes) {
    const gl = this.#gl;
    if (!this.#colors) this.#colors = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.#colors); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.LINEAR); for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  }
  bind() { const gl = this.#gl; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.#texture); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.#colors); }
  forget() {
    const gl = this.#gl;
    if (this.#texture) { gl.deleteTexture(this.#texture); gl.deleteFramebuffer(this.#framebuffer); this.#texture = this.#framebuffer = undefined; } if (this.#colors) { gl.deleteTexture(this.#colors); this.#colors = undefined; }
  }
}
