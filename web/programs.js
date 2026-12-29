// The programs of the graphics card. `pkg/graphics/` has their texts.

import { programText } from "./engine.js";

/** What a program can get for each point: two numbers for each. The fourth has the group, and how far along a line it is. */
export const INPUTS = ["point", "beside", "around", "group", "shift"];
export const ROW = 1024; // How many colors there are in a row of a table, at most. A group has two to four.

/** Prepares a program, with these words defined in it. `places` says where it takes its numbers. */
export function makeProgram(gl, name, ...defined) {
  const start = ["#version 300 es", `#define ROW ${ROW}`, ...defined.map((what) => `#define ${what}`), ""].join("\n");
  const program = gl.createProgram();
  programText(name).forEach((text, i) => {
    const shader = gl.createShader([gl.VERTEX_SHADER, gl.FRAGMENT_SHADER][i]);
    gl.shaderSource(shader, start + text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  });
  INPUTS.forEach((input, i) => gl.bindAttribLocation(program, i, input));
  gl.linkProgram(program);
  // A lost context also fails here. It is set up again when the browser gives it back.
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`the graphics card refused the program "${name}": ${gl.getProgramInfoLog(program)}`);
  }
  const places = {};
  for (let i = 0; i < (gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) ?? 0); i++) {
    const { name } = gl.getActiveUniform(program, i);
    places[name.replace("[0]", "")] = gl.getUniformLocation(program, name);
  }
  return { program, places };
}
