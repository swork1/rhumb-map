// The sky above the horizon, and the fog on the ground. `pkg/view/sky.blood` says what the numbers are.

/** How a ground shader gets its fog: `fog_at(d)` is its color and how thick it is, where `d` is 0 in the middle of the screen, and 1 at the end of the ground. */
export const FOG = `
uniform vec4 colors[3]; // of the sky, the horizon and the fog
uniform vec4 marks; // where the sky begins, where the ground ends, how high the sky changes its color, how thick the fog is
uniform vec3 from; // where the fog begins, where it takes the color of the horizon, and how much of the way to the end of the ground is behind the middle
vec4 fog_at(float d) {
  float thick = clamp((d - from.x) / max(1.0 - from.x, 0.000001), 0.0, 1.0);
  float far = from.y < 1.0 ? smoothstep(from.y, 1.0, d) : 0.0;
  vec3 light = mix(pow(colors[2].rgb, vec3(2.2)), pow(colors[1].rgb, vec3(2.2)), far);
  return vec4(pow(light, vec3(1.0 / 2.2)), thick * thick * marks.w);
}`;

/** Gives a program with `FOG` the numbers of a sky. */
export function giveSky(gl, places, sky = new Float32Array(19)) {
  gl.uniform4fv(places.colors, sky.subarray(0, 12));
  gl.uniform4fv(places.marks, sky.subarray(12, 16));
  gl.uniform3fv(places.from, sky.subarray(16, 19));
}

export const SKY_PAINT = `
precision highp float;
uniform vec2 size;
uniform float ratio;
uniform bool over;
uniform vec4 tilt;
out vec4 result;
${FOG}
void main() {
  float up = (gl_FragCoord.y - size.y / 2.0 * (1.0 + tilt.w)) / ratio;
  if (up > marks.y) {
    float near = 1.0 - clamp(marks.z > 0.0 ? (up - marks.x) / marks.z : 1.0, 0.0, 1.0);
    vec4 sky = mix(colors[0], colors[1], near * near);
    result = vec4(sky.rgb * sky.a, sky.a);
  } else {
    vec4 fog = over ? fog_at(up / marks.y) : vec4(0.0);
    result = vec4(fog.rgb * fog.a, fog.a);
  }
}`;
