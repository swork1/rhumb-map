// The programs of the graphics card. `pkg/graphics/` has their texts.

import { programText } from "./engine.js";

/** Prepares the program with this number. `places` says where and how it takes its numbers, in the order of `pkg/graphics/calls/calls.blood`. */
export function makeProgram(gl, number, overdraw = false) {
  const [place, paint, takes] = programText(number, overdraw);
  const program = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, place], [gl.FRAGMENT_SHADER, paint]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  // A lost context also fails here. It is set up again when the browser gives it back.
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`the graphics card refused program ${number}: ${gl.getProgramInfoLog(program)}`);
  }
  const names = takes.split(" ");
  const places = [];
  for (let i = 0; i < (gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) ?? 0); i++) {
    const { name, type } = gl.getActiveUniform(program, i);
    places[names.indexOf(name.replace("[0]", ""))] = { at: gl.getUniformLocation(program, name), type };
  }
  return { program, places };
}
