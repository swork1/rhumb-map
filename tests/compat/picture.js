// Reads the exact pixels of pictures and maps.

let gl;

/** A 2D canvas would round the colors of clear pixels, so this uses WebGL. */
export async function readPicture(address) {
  const answer = await fetch(address);
  if (!answer.ok) throw new Error(`cannot download ${address}`);
  const image = await createImageBitmap(await answer.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const { width, height } = image;
  if (!gl || gl.isContextLost()) {
    gl = document.createElement("canvas").getContext("webgl2");
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
  const data = new Uint8Array(4 * width * height);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
  image.close();
  return { width, height, data };
}

/** The pixels on the canvas, from the top down, with colors that are not multiplied by alpha. */
export function readMap(map, { reportWidth, reportHeight } = {}) {
  const gl = map.getCanvas().getContext("webgl2");
  const [, , fullWidth, fullHeight] = gl.getParameter(gl.VIEWPORT);
  const width = reportWidth ?? fullWidth;
  const height = reportHeight ?? fullHeight;
  const upward = new Uint8Array(4 * width * height);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, upward);
  const data = new Uint8Array(upward.length);
  for (let y = 0; y < height; y++) {
    data.set(upward.subarray(4 * width * (height - 1 - y), 4 * width * (height - y)), 4 * width * y);
  }
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] / 255;
    if (alpha > 0) for (let part = i; part < i + 3; part++) data[part] = Math.min(255, data[part] / alpha);
  }
  return { width, height, data };
}

/** An address that shows these pixels, for the report. */
export function showPixels({ width, height, data }) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  return canvas.toDataURL();
}
