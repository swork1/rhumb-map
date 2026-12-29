// `pkg/view/sky.blood` says what the numbers of the sky and the fog are.

/** Gives a program the numbers of a sky. */
export function giveSky(gl, places, sky = new Float32Array(19)) {
  gl.uniform4fv(places.colors, sky.subarray(0, 12));
  gl.uniform4fv(places.marks, sky.subarray(12, 16));
  gl.uniform3fv(places.from, sky.subarray(16, 19));
}
