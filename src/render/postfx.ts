/**
 * Lightweight single-pass WebGL2 fullscreen quad post-FX pipeline.
 *
 * Features (zero multi-pass blur so SwiftShader stays fast!):
 *   - Radial hit ripple on shatters / heavy impacts / Duo Ult
 *   - Subtle chromatic aberration (radially weighted + hit/boss glitch pulse)
 *   - Horizontal glitch tearing bands during Fake Victory / 3 AM alarm spikes
 *   - Cheap 4-tap diagonal highlight bloom-tint lift
 *   - Subtle terminal scanlines & crisp vignette
 *   - Screen flash color blend & bypass flag for runtime postFx toggle
 *
 * Gracefully catches any WebGL2 creation/compile error (e.g. --disable-webgl)
 * so GameRenderer automatically runs pure Canvas2D fallback.
 */

export interface PostFxUniforms {
  bypass: boolean;
  time: number;
  aberration: number; // 0..1
  rippleCenterX: number; // 0..1 UV
  rippleCenterY: number; // 0..1 UV
  rippleStrength: number; // 0..1
  rippleRadius: number; // 0..1.5
  glitch: number; // 0..1
  scanlineAlpha: number; // 0..0.2
  vignetteColor: readonly [number, number, number];
  vignetteStrength: number; // 0..1.2
  bloomTint: readonly [number, number, number];
  bloomStrength: number; // 0..0.5
  flashColor: readonly [number, number, number];
  flashAlpha: number; // 0..1
  contrastBoost: number; // 0..0.25 (hitstop crispness)
}

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[4] = vec2[4](
  vec2(-1.0, -1.0),
  vec2( 1.0, -1.0),
  vec2(-1.0,  1.0),
  vec2( 1.0,  1.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uTex;
uniform vec2 uResolution;
uniform float uBypass;
uniform float uTime;
uniform float uAberration;
uniform vec2 uRippleCenter;
uniform float uRippleStrength;
uniform float uRippleRadius;
uniform float uGlitch;
uniform float uScanlineAlpha;
uniform vec3 uVignetteColor;
uniform float uVignetteStrength;
uniform vec3 uBloomTint;
uniform float uBloomStrength;
uniform vec3 uFlashColor;
uniform float uFlashAlpha;
uniform float uContrastBoost;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

void main() {
  if (uBypass > 0.5) {
    outColor = texture(uTex, vUv);
    return;
  }

  vec2 uv = vUv;
  float aspect = uResolution.x / max(1.0, uResolution.y);
  float tWrap = mod(uTime, 1024.0);

  // Horizontal glitch tearing bands (fake victory / singularity spike)
  if (uGlitch > 0.002) {
    float band = floor(uv.y * 28.0);
    float n = hash11(band + floor(tWrap * 18.0) * 13.7);
    if (n > 0.72) {
      uv.x += (n - 0.86) * 0.065 * uGlitch;
    }
  }

  // Radial hit ripple distortion
  if (uRippleStrength > 0.002) {
    vec2 diff = uv - uRippleCenter;
    diff.x *= aspect;
    float d = length(diff);
    float wave = sin((d - uRippleRadius) * 46.0);
    float env = exp(-abs(d - uRippleRadius) * 16.0) * uRippleStrength;
    if (d > 0.001) {
      vec2 dir = normalize(diff);
      dir.x /= aspect;
      uv += dir * wave * env * 0.014;
    }
  }

  uv = clamp(uv, vec2(0.001), vec2(0.999));

  // Subtle radial chromatic aberration
  vec2 centered = uv - 0.5;
  float edgeDist = length(centered);
  float chroma = (uAberration * 0.0075 + uGlitch * 0.008) * (0.35 + edgeDist * 1.45);
  vec3 col;
  if (chroma > 0.0004) {
    vec2 off = centered * chroma * 1.6;
    float r = texture(uTex, clamp(uv + off, vec2(0.0), vec2(1.0))).r;
    float g = texture(uTex, uv).g;
    float b = texture(uTex, clamp(uv - off, vec2(0.0), vec2(1.0))).b;
    col = vec3(r, g, b);
  } else {
    col = texture(uTex, uv).rgb;
  }

  // shortcut: single-pass 4-tap diagonal bloom lift avoids multi-pass blur FBOs under SwiftShader;
  // upgrade trigger: dedicated half-res separable Gaussian blur if hardware-only GPU target is adopted.
  if (uBloomStrength > 0.002) {
    vec2 px = vec2(2.2) / max(vec2(1.0), uResolution);
    vec3 s1 = texture(uTex, uv + vec2( px.x,  px.y)).rgb;
    vec3 s2 = texture(uTex, uv + vec2(-px.x,  px.y)).rgb;
    vec3 s3 = texture(uTex, uv + vec2( px.x, -px.y)).rgb;
    vec3 s4 = texture(uTex, uv + vec2(-px.x, -px.y)).rgb;
    vec3 avg = (s1 + s2 + s3 + s4) * 0.25;
    float luma = dot(avg, vec3(0.2126, 0.7152, 0.0722));
    float hi = smoothstep(0.66, 0.96, luma);
    col += avg * uBloomTint * (hi * uBloomStrength);
  }

  // Subtle hitstop crisp contrast punch
  if (uContrastBoost > 0.001) {
    col = clamp((col - 0.5) * (1.0 + uContrastBoost) + 0.5, 0.0, 1.0);
  }

  // Anti-aliased soft terminal scanlines (capped density eliminates 1440px moire shimmer)
  if (uScanlineAlpha > 0.001) {
    float effH = min(uResolution.y, 720.0);
    float bandPhase = fract(vUv.y * effH * 0.25);
    float softMask = smoothstep(0.0, 0.36, bandPhase) * (1.0 - smoothstep(0.64, 1.0, bandPhase));
    float gentle = 0.5 + 0.5 * sin(bandPhase * 6.2831853);
    col *= 1.0 - mix(gentle, softMask, 0.6) * (uScanlineAlpha * 0.65);
  }

  // Vignette & low-HP / 3 AM alarm border blend
  vec2 vig = (vUv - 0.5) * vec2(1.18, 1.08);
  float v = smoothstep(0.36, 0.92, dot(vig, vig) * 1.38);
  col = mix(col, uVignetteColor, clamp(v * uVignetteStrength, 0.0, 0.85));

  // Screen flash (ult / shatter / damage / phase transition)
  if (uFlashAlpha > 0.002) {
    col = mix(col, uFlashColor, clamp(uFlashAlpha, 0.0, 0.72));
  }

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export class PostFxPipeline {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private texture: WebGLTexture | null = null;
  private texW = 0;
  private texH = 0;
  private lost = false;
  private permanentLoss = false;
  private restoreFailed = false;

  private locTex: WebGLUniformLocation | null = null;
  private locRes: WebGLUniformLocation | null = null;
  private locBypass: WebGLUniformLocation | null = null;
  private locTime: WebGLUniformLocation | null = null;
  private locAberration: WebGLUniformLocation | null = null;
  private locRippleCenter: WebGLUniformLocation | null = null;
  private locRippleStrength: WebGLUniformLocation | null = null;
  private locRippleRadius: WebGLUniformLocation | null = null;
  private locGlitch: WebGLUniformLocation | null = null;
  private locScanlineAlpha: WebGLUniformLocation | null = null;
  private locVignetteColor: WebGLUniformLocation | null = null;
  private locVignetteStrength: WebGLUniformLocation | null = null;
  private locBloomTint: WebGLUniformLocation | null = null;
  private locBloomStrength: WebGLUniformLocation | null = null;
  private locFlashColor: WebGLUniformLocation | null = null;
  private locFlashAlpha: WebGLUniformLocation | null = null;
  private locContrastBoost: WebGLUniformLocation | null = null;

  private onLost = (e: Event) => {
    this.lost = true;
    if (e.cancelable && !this.restoreFailed) {
      e.preventDefault();
    } else {
      this.permanentLoss = true;
    }
  };

  private onRestored = () => {
    if (this.permanentLoss) return;
    if (this.initResources()) {
      this.lost = false;
      this.restoreFailed = false;
    } else {
      this.restoreFailed = true;
      this.permanentLoss = true;
      this.lost = true;
    }
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    try {
      const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      if (!gl) return;
      this.gl = gl;
      if (!this.initResources()) {
        this.gl = null;
        return;
      }
      canvas.addEventListener('webglcontextlost', this.onLost, false);
      canvas.addEventListener('webglcontextrestored', this.onRestored, false);
    } catch {
      this.gl = null;
    }
  }

  private initResources(): boolean {
    const gl = this.gl;
    if (!gl) return false;
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return false;
    }
    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return false;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return false;
    }

    const vao = gl.createVertexArray();
    const tex = gl.createTexture();
    if (!vao || !tex) {
      gl.deleteProgram(prog);
      if (vao) gl.deleteVertexArray(vao);
      if (tex) gl.deleteTexture(tex);
      return false;
    }

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    this.program = prog;
    this.vao = vao;
    this.texture = tex;
    this.texW = 0;
    this.texH = 0;

    this.locTex = gl.getUniformLocation(prog, 'uTex');
    this.locRes = gl.getUniformLocation(prog, 'uResolution');
    this.locBypass = gl.getUniformLocation(prog, 'uBypass');
    this.locTime = gl.getUniformLocation(prog, 'uTime');
    this.locAberration = gl.getUniformLocation(prog, 'uAberration');
    this.locRippleCenter = gl.getUniformLocation(prog, 'uRippleCenter');
    this.locRippleStrength = gl.getUniformLocation(prog, 'uRippleStrength');
    this.locRippleRadius = gl.getUniformLocation(prog, 'uRippleRadius');
    this.locGlitch = gl.getUniformLocation(prog, 'uGlitch');
    this.locScanlineAlpha = gl.getUniformLocation(prog, 'uScanlineAlpha');
    this.locVignetteColor = gl.getUniformLocation(prog, 'uVignetteColor');
    this.locVignetteStrength = gl.getUniformLocation(prog, 'uVignetteStrength');
    this.locBloomTint = gl.getUniformLocation(prog, 'uBloomTint');
    this.locBloomStrength = gl.getUniformLocation(prog, 'uBloomStrength');
    this.locFlashColor = gl.getUniformLocation(prog, 'uFlashColor');
    this.locFlashAlpha = gl.getUniformLocation(prog, 'uFlashAlpha');
    this.locContrastBoost = gl.getUniformLocation(prog, 'uContrastBoost');

    return true;
  }

  isAvailable(): boolean {
    return this.gl !== null && this.program !== null && !this.permanentLoss;
  }

  isLost(): boolean {
    return this.lost || this.permanentLoss;
  }

  isPermanentlyLost(): boolean {
    return this.permanentLoss;
  }

  render(sceneCanvas: HTMLCanvasElement, pixelW: number, pixelH: number, u: PostFxUniforms): boolean {
    const gl = this.gl;
    if (
      !gl ||
      !this.program ||
      !this.texture ||
      !this.vao ||
      this.lost ||
      this.permanentLoss ||
      !Number.isFinite(pixelW) ||
      !Number.isFinite(pixelH) ||
      pixelW <= 0 ||
      pixelH <= 0
    ) {
      return false;
    }

    gl.viewport(0, 0, pixelW, pixelH);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    if (this.texW !== sceneCanvas.width || this.texH !== sceneCanvas.height) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sceneCanvas);
      this.texW = sceneCanvas.width;
      this.texH = sceneCanvas.height;
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sceneCanvas);
    }

    // Wrap uTime modulo 1024s before upload to preserve shader phase precision across long sessions.
    const wrappedTime = Number.isFinite(u.time) ? ((u.time % 1024) + 1024) % 1024 : 0;

    gl.uniform1i(this.locTex, 0);
    gl.uniform2f(this.locRes, pixelW, pixelH);
    gl.uniform1f(this.locBypass, u.bypass ? 1.0 : 0.0);
    gl.uniform1f(this.locTime, wrappedTime);
    gl.uniform1f(this.locAberration, u.aberration);
    gl.uniform2f(this.locRippleCenter, u.rippleCenterX, u.rippleCenterY);
    gl.uniform1f(this.locRippleStrength, u.rippleStrength);
    gl.uniform1f(this.locRippleRadius, u.rippleRadius);
    gl.uniform1f(this.locGlitch, u.glitch);
    gl.uniform1f(this.locScanlineAlpha, u.scanlineAlpha);
    gl.uniform3f(this.locVignetteColor, u.vignetteColor[0], u.vignetteColor[1], u.vignetteColor[2]);
    gl.uniform1f(this.locVignetteStrength, u.vignetteStrength);
    gl.uniform3f(this.locBloomTint, u.bloomTint[0], u.bloomTint[1], u.bloomTint[2]);
    gl.uniform1f(this.locBloomStrength, u.bloomStrength);
    gl.uniform3f(this.locFlashColor, u.flashColor[0], u.flashColor[1], u.flashColor[2]);
    gl.uniform1f(this.locFlashAlpha, u.flashAlpha);
    gl.uniform1f(this.locContrastBoost, u.contrastBoost);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  }

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    const gl = this.gl;
    if (gl) {
      if (this.texture) gl.deleteTexture(this.texture);
      if (this.vao) gl.deleteVertexArray(this.vao);
      if (this.program) gl.deleteProgram(this.program);
    }
    this.texture = null;
    this.vao = null;
    this.program = null;
    this.gl = null;
  }
}
