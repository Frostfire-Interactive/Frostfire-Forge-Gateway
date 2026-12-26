import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Card } from "../webserver/public/js/core/glgpu/card.ts";
import { constantsOf, placesOf, sourceOf, type GpuShader } from "../webserver/public/js/core/glgpu/shader.ts";

/** A device that notes, in their order, what it is told and what the sendings hold. */
function card() {
  const told: string[] = [];
  let textures = 0;
  const pass = (list: string[]) => new Proxy({}, { get: (_, name: string) => (...args: any[]) => { if (/^(draw|setViewport|setScissorRect)$/.test(name)) list.push(`${name} ${args.join(" ")}`); } });
  const texture = (name: string, [width, height]: number[]) => ({ name, width, height, createView: () => ({ of: name }), destroy: () => told.push(`destroy ${name}`) });
  const device: any = {
    limits: { minUniformBufferOffsetAlignment: 256, maxTextureDimension2D: 8192, maxTextureArrayLayers: 256 },
    queue: {
      submit: ([list]: string[][]) => told.push("send", ...list!), writeBuffer() {}, writeTexture: (to: any) => told.push(`write ${to.texture.name} ${to.origin.join(" ")}`), copyExternalImageToTexture: (_: any, to: any) => told.push(`picture ${to.texture.name}`),
    },
    createBuffer: ({ size }: any) => ({ getMappedRange: () => new ArrayBuffer(size), unmap() {}, destroy() {} }),
    createTexture: ({ size }: any) => texture(`t${++textures}`, size),
    createCommandEncoder: () => {
      const list: string[] = [];
      return {
        beginRenderPass: ({ colorAttachments: [{ view, loadOp }] }: any) => { list.push(`pass ${view.of} ${loadOp}`); return pass(list); },
        copyTextureToTexture: (from: any, to: any) => list.push(`copy ${from.texture.name} ${to.texture.name}`), finish: () => list,
      };
    },
  };
  for (const name of ["Sampler", "ShaderModule", "BindGroupLayout", "PipelineLayout", "BindGroup", "RenderPipeline"]) device[`create${name}`] = (of: any) => ({ of, getBindGroupLayout: () => ({}) });
  const canvas = { width: 100, height: 80 };
  const gl = new Card(device, () => ({ configure() {}, unconfigure() {}, getCurrentTexture: () => texture("canvas", [100, 80]) }) as any, "bgra8unorm", canvas as any);
  const made = (width = 100, height = 80) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height); return t; };
  const layer = () => { const t = made(), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; };
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(12), gl.STATIC_DRAW);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.viewport(0, 0, 100, 80);
  gl.useProgram(gl.make(PLAIN));
  return { gl, told, made, layer };
}
const PLAIN: GpuShader = { name: "plain", uniforms: { uMuch: "f32" }, textures: { uSrc: "smooth" }, code: "" };
const row = new Uint8Array(400);

describe("the order in which the card is told", () => {
  test("what is drawn is sent in one go, at the latest when the script is done", async () => {
    const { gl, told, made } = card();
    made();
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    expect(told).toEqual([]);
    await Promise.resolve();
    expect(told.filter((t) => t === "send" || t.startsWith("draw"))).toEqual(["send", "draw 6 1 0", "draw 6 1 0"]);
  });

  test("a picture that waits to be drawn is drawn before another takes its place", () => {
    const { gl, told, made } = card();
    made();
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 100, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 100, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
    expect(told.filter((t) => /^(send|draw|write)/.test(t))).toEqual(["write t1 0 0 0", "send", "draw 6 1 0", "write t1 0 0 0"]);
  });

  test("a picture nothing waits for is written without sending", () => {
    const { gl, told, made } = card();
    const other = made();
    made();
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindTexture(gl.TEXTURE_2D, other);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 100, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
    expect(told).toEqual(["write t1 0 0 0"]);
  });

  test("a texture is let go only after what waits to be drawn of it", () => {
    const { gl, told, made } = card();
    const used = made();
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.deleteTexture(used);
    expect(told).toEqual([]);
    gl.send();
    expect(told[0]).toBe("send");
    expect(told.at(-1)).toBe("destroy t1");
    const idle = made();
    gl.deleteTexture(idle);
    expect(told.at(-1)).toMatch(/^destroy t/);
  });

  test("what is written after a copy stays", () => {
    const { gl, told, made } = card();
    const from = made(), read = gl.createFramebuffer(), to = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, to);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, 100, 80, 2);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
    gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, from, 0, 0);
    gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, 0, 0, 100, 80);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 1, 100, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
    expect(told).toEqual(["send", "copy t1 t2", "write t2 0 0 1"]);
  });
});

describe("what is drawn on", () => {
  test("a layer has its rows as WebGL has them, the canvas has them turned round", () => {
    const { gl, told, layer } = card();
    const sheet = layer();
    gl.viewport(0, 60, 50, 20);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 70, 50, 10);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.send();
    const at = (name: string) => told.slice(told.findIndex((t) => t.startsWith(`pass ${name}`))).slice(1, 3);
    expect(at("t1")).toEqual(["setViewport 0 60 50 20 0 1", "setScissorRect 0 70 50 10"]);
    expect(at("canvas")).toEqual(["setViewport 0 0 50 20 0 1", "setScissorRect 0 0 50 10"]);
    expect(sheet.texture).not.toBeNull();
  });

  test("all of it is emptied at once, a part of it is drawn over", () => {
    const { gl, told, layer } = card();
    layer();
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, 40, 40);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.send();
    expect(told).toEqual(["send", "pass t1 clear", "setViewport 0 0 100 80 0 1", "setScissorRect 0 0 40 40", "draw 4 1 0"]);
  });
});

describe("the shaders", () => {
  test("uniforms lie where WGSL puts them", () => {
    const { places, size } = placesOf({ a: "f32", b: "vec2f", c: "vec3f", d: "f32", e: ["f32", 9], f: "vec4f", g: "i32" });
    expect([...places].map(([name, { at }]) => [name, at])).toEqual([["a", 0], ["b", 8], ["c", 16], ["d", 28], ["e", 32], ["f", 80], ["g", 96]]);
    expect(size).toBe(112);
  });

  test("the constants of GLSL are taken over as they are", () => {
    expect(constantsOf("const uint A = 1u, B = 2u; // two\n  const float C = 3.0;\nconst float D = A * 0.5;\nconst vec3 E = vec3(1.0, 2.0, 3.0);")).toBe(
      "const A: u32 = 1u;\nconst B: u32 = 2u;\nconst D: f32 = A * 0.5;\nconst E: vec3f = vec3f(1.0, 2.0, 3.0);");
  });

  test("each smoothed texture has a sampler after it", () => {
    const source = sourceOf({ name: "", uniforms: {}, textures: { "uTextures[0]": "smooth", uIds: "numberPages" }, code: "" });
    expect(source).toContain("@binding(1) var uTextures0: texture_2d<f32>;\n@group(0) @binding(2) var uTextures0S: sampler;\n@group(0) @binding(3) var uIds: texture_2d_array<u32>;");
  });
});

test("the card knows all that the map and the world ask of WebGL", () => {
  const core = join(import.meta.dir, "../webserver/public/js/core"), asked = new Set<string>();
  for (const folder of ["glmap", "glworld"]) for (const file of readdirSync(join(core, folder))) {
    if (file === "unchanged.ts") continue;
    for (const [, name] of readFileSync(join(core, folder, file), "utf8").replace(/\/\/.*|\/\*[^]*?\*\//g, "").matchAll(/\bgl\.([A-Za-z]\w*)/g)) asked.add(name!);
  }
  // (what has to do with GLSL alone)
  for (const name of ["canvas", "createShader", "shaderSource", "compileShader", "getShaderParameter", "getShaderInfoLog", "deleteShader", "createProgram", "attachShader", "bindAttribLocation", "linkProgram", "getProgramParameter", "getProgramInfoLog", "getUniformLocation", "COMPILE_STATUS", "LINK_STATUS", "VERTEX_SHADER", "FRAGMENT_SHADER"]) asked.delete(name);
  expect([...asked].filter((name) => !(name in Card.prototype))).toEqual([]);
});
