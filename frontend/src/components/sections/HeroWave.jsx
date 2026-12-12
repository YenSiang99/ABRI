import { useEffect, useRef, useState } from "react";

import { HeroRibbon } from "@/components/sections/HeroRibbon";
import { FOLD, SHEET, fibre } from "@/components/sections/ribbonGeometry";

// The hero's moving silk ribbon, drawn live with WebGL2.
//
// Stripe's homepage wave (stripe.com, studied Dec 2026) is a lit 3D sheet
// rendered with three.js. Its look comes from three things, which this
// rebuilds from scratch in plain WebGL (no three.js):
//  - a fine mesh between two edge curves, so the colour blends smoothly
//    across one continuous surface;
//  - waves that travel down the sheet over time, bending it sideways and in
//    depth, so its folds drift and its edge curls;
//  - real lighting from the surface normals, so highlights slide across the
//    folds as they turn, plus faint silk streaks along the flow.
// The edges are the shape the owner chose (HeroRibbon.jsx), the colours the
// closing band's violet, magenta and hot pink. Without WebGL2 the still SVG
// ribbon is shown instead; with reduced motion one still frame is drawn.

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

const LAYERS = [
  {
    geo: SHEET,
    fade: 0.3,
    opacity: 1,
    amp: 1,
    seed: 3.1,
    stops: [
      [0, "#c7b4ff"],
      [0.14, "#9a6bff"],
      [0.3, "#7e34ed"],
      [0.46, "#b03fd6"],
      [0.6, "#f0459f"],
      [0.74, "#f60063"],
      [0.86, "#ff4f9a"],
      [1, "#ffb3d4"],
    ],
  },
  {
    geo: FOLD,
    fade: 0.04,
    opacity: 0.96,
    amp: 0.7,
    seed: 7.7,
    stops: [
      [0, "#ffd6ea"],
      [0.25, "#ff8cc0"],
      [0.55, "#f6177a"],
      [0.8, "#c02ad0"],
      [1, "#7e34ed"],
    ],
  },
];

const VERT = `#version 300 es
in vec2 aUV;
uniform vec2 uL[4];
uniform vec2 uR[4];
uniform float uTime;
uniform float uAmp;
uniform vec2 uRes;
uniform float uScale;
out vec2 vUV;
out vec3 vN;

vec2 bez(vec2 a, vec2 b, vec2 c, vec2 d, float t) {
  float s = 1.0 - t;
  return s*s*s*a + 3.0*s*s*t*b + 3.0*s*t*t*c + t*t*t*d;
}

vec3 surf(vec2 uv) {
  vec2 p = mix(bez(uL[0], uL[1], uL[2], uL[3], uv.y), bez(uR[0], uR[1], uR[2], uR[3], uv.y), uv.x);
  float t = uTime;
  // Sideways folds travelling down the sheet: they bend its edge and pinch
  // and widen it, as cloth does.
  float w = sin(uv.y * 3.2 - t * 0.55 + uv.x * 2.4) * 0.6 + sin(uv.y * 5.1 + t * 0.35 - uv.x * 3.7) * 0.4;
  p.x += w * 26.0 * uAmp * (0.35 + uv.x);
  p.y += sin(uv.x * 4.0 + t * 0.4) * 10.0 * uAmp;
  // Depth: only for the lighting, so highlights roll over the folds.
  float z = (sin(uv.x * 7.0 - t * 0.7 + uv.y * 3.5) * 80.0
           + sin(uv.x * 13.0 + t * 0.45 - uv.y * 5.0) * 30.0
           + w * 45.0) * uAmp;
  return vec3(p, z);
}

void main() {
  vec3 p = surf(aUV);
  vec3 du = surf(aUV + vec2(0.002, 0.0)) - p;
  vec3 dv = surf(aUV + vec2(0.0, 0.002)) - p;
  vN = normalize(cross(du, dv));
  vUV = aUV;
  // Design coordinates (1440 x 900, held to the top right, cover) to clip.
  vec2 px = vec2(uRes.x - (1440.0 - p.x) * uScale, p.y * uScale);
  gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUV;
in vec3 vN;
uniform vec3 uCol[8];
uniform float uStop[8];
uniform int uCount;
uniform float uFade;
uniform float uOpacity;
uniform float uSeed;
out vec4 outColor;

float hash(float n) { return fract(sin(n * 127.1 + uSeed) * 43758.5453); }

vec3 ramp(float x) {
  vec3 c = uCol[0];
  for (int i = 1; i < 8; i++) {
    if (i >= uCount) break;
    float k = clamp((x - uStop[i - 1]) / (uStop[i] - uStop[i - 1]), 0.0, 1.0);
    c = mix(c, uCol[i], smoothstep(0.0, 1.0, k));
  }
  return c;
}

void main() {
  vec3 n = normalize(vN);
  if (n.z < 0.0) n = -n;
  vec3 l = normalize(vec3(-0.45, -0.6, 0.85));
  float diff = clamp(dot(n, l), 0.0, 1.0);
  float spec = pow(clamp(dot(n, normalize(l + vec3(0.0, 0.0, 1.0))), 0.0, 1.0), 28.0);
  vec3 base = ramp(vUV.x);
  // Silk: faint streaks along the flow.
  float f = vUV.x * 520.0;
  float s = mix(hash(floor(f)), hash(floor(f) + 1.0), fract(f));
  base *= 0.93 + 0.12 * s;
  vec3 col = base * (0.55 + 0.6 * diff) + vec3(spec * 0.6);
  float a = smoothstep(0.0, uFade, vUV.x) * uOpacity;
  outColor = vec4(col * a, a);
}`;

const COLS = 140;
const ROWS = 110;

function mesh() {
  const uv = new Float32Array((COLS + 1) * (ROWS + 1) * 2);
  let k = 0;
  for (let j = 0; j <= ROWS; j++)
    for (let i = 0; i <= COLS; i++) {
      uv[k++] = i / COLS;
      uv[k++] = j / ROWS;
    }
  const idx = new Uint32Array(COLS * ROWS * 6);
  k = 0;
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLS; i++) {
      const a = j * (COLS + 1) + i;
      const b = a + COLS + 1;
      idx.set([a, b, a + 1, a + 1, b, b + 1], k);
      k += 6;
    }
  return { uv, idx };
}

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
  return sh;
}

const supportsWebGL2 = () => {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
};

function HeroWave({ className }) {
  const ref = useRef(null);
  const [gl2] = useState(supportsWebGL2);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true });
    if (!gl) return undefined;

    let prog;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (err) {
      console.warn("Hero wave disabled:", err);
      return undefined;
    }
    gl.useProgram(prog);

    const { uv, idx } = mesh();
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "aUV");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

    const u = (name) => gl.getUniformLocation(prog, name);
    const layers = LAYERS.map((layer) => {
      const left = fibre(0, layer.geo).flat();
      const right = fibre(1, layer.geo).flat();
      const cols = new Float32Array(24);
      const stops = new Float32Array(8);
      layer.stops.forEach(([t, c], i) => {
        cols.set(hex(c), i * 3);
        stops[i] = t;
      });
      return { ...layer, left, right, cols, stopArr: stops };
    });

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const size = { w: 1, h: 1 };
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      size.w = canvas.clientWidth || 1;
      size.h = canvas.clientHeight || 1;
      canvas.width = Math.round(size.w * dpr);
      canvas.height = Math.round(size.h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = (time) => {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(u("uRes"), size.w, size.h);
      gl.uniform1f(u("uScale"), Math.max(size.w / 1440, size.h / 900));
      gl.uniform1f(u("uTime"), time);
      for (const layer of layers) {
        gl.uniform2fv(u("uL"), layer.left);
        gl.uniform2fv(u("uR"), layer.right);
        gl.uniform1f(u("uAmp"), layer.amp);
        gl.uniform3fv(u("uCol"), layer.cols);
        gl.uniform1fv(u("uStop"), layer.stopArr);
        gl.uniform1i(u("uCount"), layer.stops.length);
        gl.uniform1f(u("uFade"), layer.fade);
        gl.uniform1f(u("uOpacity"), layer.opacity);
        gl.uniform1f(u("uSeed"), layer.seed);
        gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0);
      }
    };

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let visible = true;
    const start = performance.now();
    const tick = (now) => {
      draw((now - start) / 1000);
      if (visible) raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !still) {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(tick);
      }
    });
    if (still) draw(4);
    else {
      raf = requestAnimationFrame(tick);
      io.observe(canvas);
    }

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      // Free what this run made; the context itself stays with the canvas,
      // which React may mount again (it does twice in development).
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
    };
  }, []);

  if (!gl2) return <HeroRibbon className={className} />;
  return <canvas ref={ref} className={className} />;
}

export { HeroWave };
