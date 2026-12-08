export interface LampGlow {
  x: number;
  y: number;
  aimRadians: number;
  lit: boolean;
}

const MAX_LAMPS = 4;

const VERTEX_SHADER = `
attribute vec2 a_position;
void main() { gl_Position = vec4(a_position, 0.0, 1.0); }
`;

// Additive warm cones: angular smoothstep around the aim, radial falloff, and a bright bulb core.
const FRAGMENT_SHADER = `
precision mediump float;
uniform vec2 u_resolution;
uniform float u_pixelRatio;
uniform float u_time;
uniform float u_reach;
uniform float u_gain;
uniform int u_lampCount;
uniform vec4 u_lamps[${MAX_LAMPS}];

void main() {
  vec2 point = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y) / u_pixelRatio;
  vec3 light = vec3(0.0);
  for (int index = 0; index < ${MAX_LAMPS}; index++) {
    if (index >= u_lampCount) break;
    vec4 lamp = u_lamps[index];
    if (lamp.w <= 0.001) continue;
    vec2 offset = point - lamp.xy;
    float dist = length(offset);
    float delta = abs(mod(atan(offset.y, offset.x) - lamp.z + 3.14159265, 6.2831853) - 3.14159265);
    float cone = smoothstep(0.58, 0.42, delta);
    float falloff = pow(clamp(1.0 - dist / u_reach, 0.0, 1.0), 1.7);
    float bulb = exp(-dist * dist / 160.0);
    float flicker = 0.975 + 0.025 * sin(u_time * 6.0 + float(index) * 1.7);
    light += vec3(1.0, 0.76, 0.4) * (cone * falloff * 0.6 + bulb) * lamp.w * flicker * u_gain;
  }
  light = min(light, vec3(1.0));
  gl_FragColor = vec4(light, max(light.r, max(light.g, light.b)));
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Could not allocate a WebGL shader.');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`Light-cone shader failed to compile: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

export interface LightConeRenderer {
  setLamps: (lamps: LampGlow[]) => void;
  // Scene brightness: daylight washes cones out, night lets them carry the room.
  setGain: (gain: number) => void;
}

// Returns null when the browser has no WebGL, so the plan still works without light cones.
export function startLightCones(
  canvas: HTMLCanvasElement,
  reach: number,
): LightConeRenderer | null {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false });
  if (!gl) return null;

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER));
  gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Light-cone program failed to link: ${gl.getProgramInfoLog(program)}`);
  }
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const positionLocation = gl.getAttribLocation(program, 'a_position');
  gl.enableVertexAttribArray(positionLocation);
  gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

  const uniforms = {
    resolution: gl.getUniformLocation(program, 'u_resolution'),
    pixelRatio: gl.getUniformLocation(program, 'u_pixelRatio'),
    time: gl.getUniformLocation(program, 'u_time'),
    reach: gl.getUniformLocation(program, 'u_reach'),
    gain: gl.getUniformLocation(program, 'u_gain'),
    lampCount: gl.getUniformLocation(program, 'u_lampCount'),
    lamps: gl.getUniformLocation(program, 'u_lamps'),
  };

  let lamps: LampGlow[] = [];
  const intensities = new Float32Array(MAX_LAMPS);
  const lampVectors = new Float32Array(MAX_LAMPS * 4);
  let previousMs = performance.now();
  let targetGain = 1;
  let gain = 1;

  const renderFrame = (nowMs: number) => {
    const elapsedSeconds = Math.min(0.1, (nowMs - previousMs) / 1000);
    previousMs = nowMs;
    // Exponential ease so toggles fade over ~0.4s regardless of frame rate.
    const easing = 1 - Math.exp(-elapsedSeconds * 9);
    gain += (targetGain - gain) * easing;

    lamps.slice(0, MAX_LAMPS).forEach((lamp, index) => {
      const current = intensities[index] ?? 0;
      intensities[index] = current + ((lamp.lit ? 1 : 0) - current) * easing;
      lampVectors.set([lamp.x, lamp.y, lamp.aimRadians, intensities[index] ?? 0], index * 4);
    });

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
    gl.uniform1f(uniforms.pixelRatio, canvas.width / canvas.clientWidth);
    gl.uniform1f(uniforms.time, nowMs / 1000);
    gl.uniform1f(uniforms.reach, reach);
    gl.uniform1f(uniforms.gain, gain);
    gl.uniform1i(uniforms.lampCount, Math.min(lamps.length, MAX_LAMPS));
    gl.uniform4fv(uniforms.lamps, lampVectors);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    requestAnimationFrame(renderFrame);
  };
  requestAnimationFrame(renderFrame);

  return {
    setLamps: (nextLamps) => {
      lamps = nextLamps;
    },
    setGain: (nextGain) => {
      targetGain = nextGain;
    },
  };
}
