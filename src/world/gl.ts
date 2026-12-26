export type Uniform = number | readonly number[] | Float32Array;
type Send = (at: WebGLUniformLocation, value: Uniform) => void;

export interface Program {
  readonly use: (values?: Readonly<Record<string, Uniform>>) => void;
}

export interface Attribute {
  readonly place: number;
  readonly size: number;
  readonly type: number;
  readonly offset: number;
  readonly whole?: boolean;
  readonly normalized?: boolean;
}

export interface Mesh {
  readonly draw: (instances?: number, from?: number, to?: number) => void;
}

export interface Target {
  readonly map: WebGLTexture;
  readonly buffer: WebGLFramebuffer;
  readonly depth: WebGLRenderbuffer | null;
  readonly width: number;
  readonly height: number;
}

type Fill = (unit: number, map: WebGLTexture) => void;

const EVERY_SHADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;

export const define = (values: Readonly<Record<string, number>>): string =>
  Object.entries(values)
    .map(([name, value]) => `#define ${name} ${value}\n`)
    .join('');

const senders = (gl: WebGL2RenderingContext): Record<number, Send> => ({
  [gl.FLOAT]: (at, v) => gl.uniform1f(at, v as number),
  [gl.INT]: (at, v) => gl.uniform1i(at, v as number),
  [gl.INT_VEC2]: (at, v) => gl.uniform2iv(at, v as Int32List),
  [gl.BOOL]: (at, v) => gl.uniform1i(at, v as number),
  [gl.SAMPLER_2D]: (at, v) => gl.uniform1i(at, v as number),
  [gl.SAMPLER_2D_SHADOW]: (at, v) => gl.uniform1i(at, v as number),
  [gl.FLOAT_VEC2]: (at, v) => gl.uniform2fv(at, v as Float32List),
  [gl.FLOAT_VEC3]: (at, v) => gl.uniform3fv(at, v as Float32List),
  [gl.FLOAT_VEC4]: (at, v) => gl.uniform4fv(at, v as Float32List),
  [gl.FLOAT_MAT4]: (at, v) => gl.uniformMatrix4fv(at, false, v as Float32List),
});

export type Painter = ReturnType<typeof painter>;

export const painter = (gl: WebGL2RenderingContext) => {
  const send = senders(gl);
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const sharper = gl.getExtension('EXT_texture_filter_anisotropic');
  const linking: WebGLProgram[] = [];

  const shader = (type: number, source: string): WebGLShader => {
    const built = gl.createShader(type)!;
    gl.shaderSource(built, EVERY_SHADER + source);
    gl.compileShader(built);
    return built;
  };

  const program = (vertex: string, fragment: string): Program => {
    const built = gl.createProgram();
    const parts = [shader(gl.VERTEX_SHADER, vertex), shader(gl.FRAGMENT_SHADER, fragment)];
    for (const part of parts) gl.attachShader(built, part);
    gl.linkProgram(built);
    linking.push(built);
    let slots: Map<string, { at: WebGLUniformLocation; send: Send }> | undefined;
    const find = () => {
      if (!gl.getProgramParameter(built, gl.LINK_STATUS) && !gl.isContextLost())
        throw new Error([gl.getProgramInfoLog(built), ...parts.map((part) => gl.getShaderInfoLog(part))].join('\n'));
      const found = new Map<string, { at: WebGLUniformLocation; send: Send }>();
      const count = (gl.getProgramParameter(built, gl.ACTIVE_UNIFORMS) ?? 0) as number;
      for (let i = 0; i < count; i++) {
        const uniform = gl.getActiveUniform(built, i);
        const at = uniform && gl.getUniformLocation(built, uniform.name);
        if (at) found.set(uniform.name.replace('[0]', ''), { at, send: send[uniform.type]! });
      }
      return found;
    };
    return {
      use: (values = {}) => {
        gl.useProgram(built);
        slots ??= find();
        for (const name in values) {
          const slot = slots.get(name);
          if (slot) slot.send(slot.at, values[name]!);
        }
      },
    };
  };

  const upload = (vertices: AllowSharedBufferSource): WebGLBuffer => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    return buffer;
  };

  const mesh = (vertices: WebGLBuffer | null, stride: number, attributes: readonly Attribute[], indices: Uint16Array | Uint32Array): Mesh => {
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    for (const { place, size, type, offset, whole, normalized } of attributes) {
      gl.enableVertexAttribArray(place);
      if (whole) gl.vertexAttribIPointer(place, size, type, stride, offset);
      else gl.vertexAttribPointer(place, size, type, normalized ?? false, stride, offset);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const each = indices instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT;
    return {
      draw: (instances = 1, from = 0, to = 1) => {
        const [first, last] = [from, to].map((share) => Math.round(indices.length * share)) as [number, number];
        gl.bindVertexArray(array);
        gl.drawElementsInstanced(gl.TRIANGLES, last - first, each, first * indices.BYTES_PER_ELEMENT, instances);
      },
    };
  };

  const bind: Fill = (unit, map) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, map);
  };

  const texture = (unit: number, wrap: number, small: number, set: () => void): WebGLTexture => {
    const map = gl.createTexture();
    bind(unit, map);
    set();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, small === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
    if (small === gl.LINEAR_MIPMAP_LINEAR) {
      gl.generateMipmap(gl.TEXTURE_2D);
      if (sharper) gl.texParameteri(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }
    return map;
  };

  const target = (unit: number, width: number, height: number, format: number, deep = false): Target => {
    const shadow = format === gl.DEPTH_COMPONENT16;
    const map = texture(unit, gl.CLAMP_TO_EDGE, gl.LINEAR, () => gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height));
    if (shadow) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, shadow ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, map, 0);
    const depth = deep ? gl.createRenderbuffer() : null;
    if (depth) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth);
    }
    return { map, buffer, depth, width, height };
  };
  const drop = ({ map, buffer, depth }: Target): void => {
    gl.deleteTexture(map);
    gl.deleteFramebuffer(buffer);
    gl.deleteRenderbuffer(depth);
  };

  return {
    gl,
    program,
    upload,
    mesh,
    bind,
    texture,
    target,
    drop,
    ready: async (): Promise<void> => {
      if (!parallel) return;
      const waiting = (): boolean => linking.some((each) => gl.getProgramParameter(each, parallel.COMPLETION_STATUS_KHR) === false);
      while (waiting()) await new Promise((next) => setTimeout(next, 4));
    },
  };
};
