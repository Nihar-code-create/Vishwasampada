import { useEffect, useRef, useState } from 'react';
import './ChromeArcs.css';

// Chrome Arcs by Louis Studios (https://studios.lou15.com) — glossy black
// chrome rings sweeping across the frame, each catching an iridescent
// streak of light. Ported from the original TSX to this project's plain
// JSX + CSS (no Tailwind, no shadcn); the GLSL is byte-for-byte the
// original, since every constant in it was fitted to a reference image.
//
// Two deliberate changes for using it as the site-wide backdrop:
//  - The root is pointer-events: none, so it never swallows a click meant
//    for the page. Pointer tracking therefore listens on window instead
//    of on the element.
//  - Sizing lives in ChromeArcs.css rather than an injected <style>.

// One loop in seconds at speed 1: every ring moves out by exactly one place
// and the light sways once, so the motion repeats seamlessly.
const LOOP = 10;
const TAU = Math.PI * 2;
// The reference is 1179 x 1967 px. Everything below is measured in its pixels.
const REF_W = 1179;
const REF_H = 1967;
// View centre in reference px. A square shows the middle 1179 px of the reference.
const VIEW_X = 590;
const VIEW_Y = 984;
// How far the light sways each loop, and how far the pointer can pull it (reference px).
const SWAY = 26;
const PULL = 0.42;
// Device pixels per frame at most; larger screens render at a lower pixel ratio.
const MAX_PIXELS = 2560 * 1600;

// This is a heavy per-pixel shader -- dozens of exp/pow/atan per fragment --
// and as the site backdrop it is on screen on every page, so on a phone it
// would otherwise run flat out against the battery all session. Two knobs
// do almost all the work, because cost scales with pixels x frames:
//
//   - A phone at dpr 3 would render ~1.3 MP a frame at the desktop cap of 2.
//     Capping it at 1.5 is ~44% fewer pixels, and the arcs are smooth
//     gradients, so the difference is hard to see. The one fine detail --
//     the hairline rim -- is already widened to the pixel by the shader
//     itself (see `rw` in FRAG), so it stays stable at lower resolution.
//   - The animation is a 10-second loop. 30fps is plenty for it and halves
//     the work again.
const COARSE_MAX_DPR = 1.5;
const FINE_MAX_DPR = 2;
const COARSE_FPS = 30;

// Phones that tell us they are cheap or on a metered connection get a
// single still frame instead of the loop: the arcs still look like the
// reference, they just do not animate, and the render loop stops dead
// after one pass.
function prefersStillFrame() {
  if (navigator.connection?.saveData) return true;
  const mem = navigator.deviceMemory;
  const cores = navigator.hardwareConcurrency;
  return (mem != null && mem <= 4) || (cores != null && cores <= 4);
}

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// Every constant below was fitted to the reference, then checked by eye side by side.
const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform vec4 uView;   // view centre (reference px), reference px per device px, ring density
uniform vec3 uMotion; // outward flow (rings, 0..1), light shift (reference px), streak intensity
uniform mat3 uTint;   // maps the dispersed red, green, blue sheen to the tint colours
uniform float uSeed;

// Rings: circles about a centre far off to the lower right. Ring k sits at radius
// R0 - D1 * Q^(k - 1), so the bands widen by 7% per ring towards the centre, as in the reference.
const vec2 C = vec2(3777.39, 2674.21);
const float R0 = 6657.9;
const float D1 = 2264.66;
const float LNQ = 0.0670042;

float sq(float x) { return x * x; }

// Streak shape: white core width and each channel's outer and inner tail (band widths).
const float CORE = 0.24;
const vec2 TAIL_R = vec2(0.40033, 0.33513);
const vec2 TAIL_G = vec2(0.38067, 0.32096);
const vec2 TAIL_B = vec2(0.35736, 0.32278);
const float BLOOM = 2.2;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

// The reference rings are not quite concentric: a small cubic nudge, frozen at the frame edge.
float nudge(vec2 p) {
  vec2 q = clamp(p, vec2(0.0), vec2(${REF_W}.0, ${REF_H}.0)) / 1000.0 - vec2(0.6, 1.0);
  float X = q.x, Y = q.y;
  return -0.01066 + Y * (-0.0588 + Y * (0.02479 + Y * 0.12054))
    + X * (0.00943 + Y * (0.08212 + Y * 0.05649)) + X * X * (0.06149 - 0.00377 * Y) - 0.01411 * X * X * X;
}

// Smooth lighting envelopes over the frame: log brightness as a quadratic in X, Y.
float envelope(vec2 q, float a, float bx, float by, float bxx, float byy, float bxy, float cap) {
  return exp(min(a + bx * q.x + by * q.y + bxx * q.x * q.x + byy * q.y * q.y + bxy * q.x * q.y, cap));
}

// Where the ring of radius ra crosses the line x = x0 + sx (y - 1000): its angle, and y.
vec2 meet(float ra, float x0, float sx) {
  float A = x0 - 1000.0 * sx - C.x;
  float a = sx * sx + 1.0, b = 2.0 * (A * sx - C.y), c = A * A + C.y * C.y - ra * ra;
  float y = (-b - sqrt(max(b * b - 4.0 * a * c, 0.0))) / (2.0 * a);
  return vec2(atan(y - C.y, x0 + sx * (y - 1000.0) - C.x), y);
}

float radius(float k) { return R0 - D1 * exp(LNQ * (k - 1.0)); }

// Thin-film dispersion: one lobe per channel, red a little further out than green, green than
// blue. Where they overlap the streak burns white; past it red lingers longest outside, blue
// inside, so the fringes deepen to amber and blue as they fade.
float lobe(float d, float outer, float inner) {
  return 1.0 * exp(-sq(d / CORE)) + 0.31106 * exp(-abs(d) / (d > 0.0 ? outer : inner));
}
vec3 sheen(float phi) {
  return vec3(
    16.614 * lobe(phi - 0.11247, TAIL_R.x, TAIL_R.y),
    16.018 * lobe(phi + 0.040111, TAIL_G.x, TAIL_G.y),
    16.169 * lobe(phi + 0.17831, TAIL_B.x, TAIL_B.y));
}

// Linear light of render band kp at fraction t across it (0 = outer edge). env: body, back
// edge, rim and streak brightness here.
vec3 band(float kp, float t, float th, float r, float w, float aa, vec4 env) {
  float m = uView.w, flow = uMotion.x;
  // Where this band sits now, in reference rings.
  float kc = 4.5 + (kp + 0.5 - flow - 4.5) / m;

  // Body: a tube reflecting a broad soft light. It brightens slowly from the outer edge and
  // drops into shadow past the crest.
  float crest = 0.46263 + 0.070742 * (kc - 4.0) - 0.0040818 * (degrees(th) + 150.0);
  float spread = t < crest ? max(0.38553 - 0.071703 * (kc - 4.0), 0.03) : 0.12301;
  vec3 col = vec3(env.x * exp(-sq((t - crest) / spread)));
  // A faint cool lift where the band turns under, before the next rim.
  col += env.y * exp(-sq((1.0 - t) / 0.16965)) * vec3(0.55, 0.7, 1.0);

  // The streak: an arch across the band whose apex sits where the band meets the light line.
  // phi is the distance from the arch in band widths, positive outside.
  float t0 = 0.26151 + 0.032207 * (kc - 4.5);
  float ta = meet(radius(4.5 + (kp + t0 - flow - 4.5) / m), 536.54 + uMotion.y, 0.014062).x;
  float u = (th - ta) * r / w;
  float dt = t - t0;
  float bend = dt < 0.0 ? 8.3036 : 3.5178 - 0.021064 * (kc - 4.5);
  float phi = (-u + bend * dt * dt - 0.37954) * (1.0471 - 0.14429 * (kc - 4.5));
  col += uTint * sheen(phi) * env.w;
  // The apex blooms: a soft warm white glow where the arch turns, as the lens catches it.
  col += BLOOM * env.w * exp(-sq((phi - 0.12) / 0.42) - sq(dt / 0.2)) * vec3(1.0, 0.9, 0.78);

  // Rim: a hairline along the outer edge, widened to the pixel so it never shimmers. It catches
  // its own long glint where it passes the light: white along the glint, then red off the
  // outer end and blue off the inner.
  float rw = sqrt(0.000144 + aa * aa * 0.35);
  float prof = 0.012 / rw * exp(-sq(t / rw));
  if (prof > 1e-4) {
    float rk = radius(4.5 + (kp - flow - 4.5) / m);
    vec2 g = meet(rk, 613.43 + uMotion.y, 0.0);
    float s = (th - g.x) * rk;
    float hl = max(137.51 + 0.37297 * (g.y - 1000.0), 10.0);
    float o = -s - hl, i = s - hl;
    vec3 glint = exp(-max(max(vec3(o - 20.938, o, o + 31.302), vec3(i + 20.938, i, i - 31.302)), 0.0) / 76.225);
    col += prof * (vec3(env.z) + uTint * (25.0 * env.w * glint));
  }
  return col;
}

vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = uView.xy + (fc - 0.5 * uRes) * uView.z;
  vec2 d = p - C;
  float r = length(d);
  float th = atan(d.y, d.x);
  float gap = max(R0 - r, 1.0);
  float m = uView.w;
  float K = 4.5 + (1.0 + log(gap / D1) / LNQ + nudge(p) - 4.5) * m + uMotion.x;
  float w = gap * LNQ / m;
  float aa = uView.z / w;

  vec2 q = clamp(p, vec2(0.0), vec2(${REF_W}.0, ${REF_H}.0)) / 1000.0 - vec2(0.6, 1.0);
  float body = envelope(q, -3.7092, 2.4996, -4.3156, -4.975, -1.6414, 0.77581, 0.5);
  vec4 env = vec4(
    body,
    min(sqrt(body) * exp(-2.9914), 1.65),
    envelope(q, -9.7404, 26.18, -13.223, -19.901, -6.2186, 16.602, 1.0),
    envelope(q, -1.8032, -1.5862, -0.34234, -12.467, -1.9718, 7.467, 1.0) * uMotion.z
  );

  float kp = floor(K);
  float t = K - kp;
  vec3 col = band(kp, t, th, r, w, aa, env);
  // Analytic coverage across the band boundary: blend in the neighbour within half a pixel.
  if (t < aa * 0.5) col = mix(band(kp - 1.0, t + 1.0, th, r, w, aa, env), col, 0.5 + t / aa);
  else if (t > 1.0 - aa * 0.5) col = mix(band(kp + 1.0, t - 1.0, th, r, w, aa, env), col, 0.5 + (1.0 - t) / aa);

  // Filmic shoulder, then sRGB, then fine grain against banding in the deep blacks.
  col = encode(1.0 - exp(-col * 0.69504));
  col += (hash(fc + uSeed) - 0.5) * (3.0 / 255.0);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(s));
  }
  return s;
}

// Resolve any CSS colour (hex, rgb, oklch, color-mix…) to RGB in 0..1.
function readColor(css, ctx) {
  const hex = css.trim().match(/^#([\da-f]{3}|[\da-f]{6})$/i);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, '$&$&') : hex[1];
    return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
  }
  if (!ctx) return [0.5, 0.5, 0.5];
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = '#000';
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const p = ctx.getImageData(0, 0, 1, 1).data;
  return [p[0] / 255, p[1] / 255, p[2] / 255];
}

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

// The sheen is three dispersed lobes, red outside, blue inside. A tint sends the red lobe to the
// warm colour and the blue lobe to the cool one, and gives green whatever is left so the
// overlap still burns white. Column-major, as WebGL wants it.
function tintMatrix(tint, ctx) {
  if (!tint) return new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const warm = readColor(tint[0], ctx).map(linear);
  const cool = readColor(tint[1], ctx).map(linear);
  const peak = Math.max(...warm.map((v, i) => v + cool[i]), 1e-3);
  const s = Math.min(1, 1 / peak);
  const mid = warm.map((v, i) => Math.max(0, 1 - s * (v + cool[i])));
  return new Float32Array([...warm.map((v) => v * s), ...mid, ...cool.map((v) => v * s)]);
}

// Critically damped spring, integrated implicitly so any frame time is stable.
function step(s, target, dt, omega) {
  const f = 1 + 2 * dt * omega;
  const oo = omega * omega;
  const det = 1 / (f + dt * dt * oo);
  const x = (f * s.x + dt * s.v + dt * dt * oo * target) * det;
  s.v = (s.v + dt * oo * (target - s.x)) * det;
  s.x = x;
}

// Reference px per CSS px for a box of this size: a square shows the middle 1179 px of the
// reference, wider boxes show more of the stack sideways, taller ones more above and below.
function viewScale(w, h) {
  const aspect = w / Math.max(h, 1);
  return aspect >= 1 ? (REF_W * Math.sqrt(aspect)) / w : REF_W / w;
}

export default function ChromeArcs({
  children,
  speed = 1,
  rings = 1,
  tint,
  intensity = 1,
  interactive = true,
  label = 'Chrome arcs',
  className,
  style,
  ...props
}) {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const [fallback, setFallback] = useState(false);
  // Pointer x in reference px plus hover flag, read by the render loop.
  const pointer = useRef({ x: 0, on: 0 });
  const kick = useRef(() => {});
  const scale = useRef(1);
  const tintKey = tint ? tint.join('|') : '';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false });
    if (!gl) {
      setFallback(true);
      return;
    }

    const prog = gl.createProgram();
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setFallback(true);
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const u = (n) => gl.getUniformLocation(prog, n);
    const uRes = u('uRes');
    const uView = u('uView');
    const uMotion = u('uMotion');
    const uTint = u('uTint');
    const uSeed = u('uSeed');

    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    gl.uniformMatrix3fv(uTint, false, tintMatrix(tint, probe.getContext('2d', { willReadFrequently: true })));

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // A coarse pointer means a touch screen: no hover to react to, and the
    // tighter pixel/frame budget above applies.
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const still = reduce || (coarse && prefersStillFrame());
    const moving = !still && speed > 0;
    // Pointer tracking is hover-driven. On a touch screen it can only ever
    // fire mid-scroll, waking the loop to chase a finger that is not
    // pointing at anything -- so it is switched off there.
    const tracking = interactive && !coarse;
    const maxDpr = coarse ? COARSE_MAX_DPR : FINE_MAX_DPR;
    const minFrameMs = coarse ? 1000 / COARSE_FPS - 1 : 0;
    let cw = 0;
    let ch = 0;
    let ref = 1;
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr, Math.sqrt(MAX_PIXELS / Math.max(r.width * r.height, 1)));
      cw = Math.max(1, Math.round(r.width * dpr));
      ch = Math.max(1, Math.round(r.height * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      scale.current = viewScale(r.width, r.height);
      ref = (scale.current * r.width) / cw;
      gl.viewport(0, 0, cw, ch);
      kick.current();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const shift = { x: 0, v: 0 };
    const hover = { x: 0, v: 0 };
    let raf = 0;
    // As a fixed backdrop this is always intersecting, so the observer alone
    // would never pause it. A backgrounded tab has to be handled separately
    // -- rAF usually throttles there, but not on every engine, and this is
    // the one case where the work is certainly wasted.
    let inView = true;
    let visible = true;
    let last = -1;
    let clock = 0;
    const start = performance.now();
    const syncVisible = () => {
      visible = inView && !document.hidden;
      if (visible) kick.current();
    };
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      syncVisible();
    });
    io.observe(canvas);
    document.addEventListener('visibilitychange', syncVisible);

    function frame(now) {
      raf = 0;
      // Frame-rate cap: keep the rAF chain alive but skip the draw until the
      // interval has elapsed. dt is measured between *draws*, so the spring
      // integration stays correct at any cap.
      if (minFrameMs && last >= 0 && now - last < minFrameMs) {
        // Still check visibility here, or a tab hidden mid-skip would keep
        // queueing callbacks until the next frame happened to come due.
        if (visible) raf = requestAnimationFrame(frame);
        return;
      }
      const dt = last < 0 ? 0 : Math.min(Math.max(now - last, 0) / 1000, 1 / 20);
      last = now;
      // The flow follows wall time, so a dropped frame never slows it down.
      if (moving) clock = ((now - start) / 1000) * speed;
      const lap = (((clock / LOOP) % 1) + 1) % 1;

      // The pointer pulls the light line towards itself; the streaks slide along the arcs.
      const p = pointer.current;
      const on = tracking ? p.on : 0;
      step(shift, on ? (p.x - 537) * PULL : 0, dt, 4);
      step(hover, on, dt, 5);
      // The light sways once per loop, starting from rest so the still frame is the reference.
      const sway = moving ? SWAY * Math.sin(TAU * lap) : 0;

      gl.uniform2f(uRes, cw, ch);
      gl.uniform4f(uView, VIEW_X, VIEW_Y, ref, Math.max(rings, 0.1));
      gl.uniform3f(uMotion, lap, sway + shift.x, intensity * (1 + 0.08 * Math.max(hover.x, 0)));
      gl.uniform1f(uSeed, moving ? Math.floor(clock * 30) % 97 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      const settled = Math.abs(shift.v) + Math.abs(hover.v) + Math.abs(hover.x - on) < 1e-3;
      if (visible && (moving || !settled)) raf = requestAnimationFrame(frame);
    }
    kick.current = () => {
      if (visible && !raf) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    // Listens on window, not the element: as a backdrop the root is
    // pointer-events: none, so it would never see a pointer event itself.
    const onMove = (e) => {
      const r = rootRef.current?.getBoundingClientRect();
      if (!r) return;
      pointer.current.x = VIEW_X + (e.clientX - r.left - r.width / 2) * scale.current;
      pointer.current.on = 1;
      kick.current();
    };
    const onLeave = () => {
      pointer.current.on = 0;
      kick.current();
    };
    if (tracking) {
      window.addEventListener('pointermove', onMove, { passive: true });
      document.addEventListener('pointerleave', onLeave);
    }

    const lost = (e) => {
      e.preventDefault();
      setFallback(true);
    };
    canvas.addEventListener('webglcontextlost', lost);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', syncVisible);
      kick.current = () => {};
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('webglcontextlost', lost);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speed, rings, tintKey, intensity, interactive, fallback]);

  // With no children and no label it is pure decoration (the app backdrop
  // uses it that way), so it is hidden from assistive tech rather than
  // announced as an unnamed image.
  const decorative = !children && !label;

  return (
    <div
      ref={rootRef}
      role={children || decorative ? undefined : 'img'}
      aria-label={children || decorative ? undefined : label}
      aria-hidden={decorative ? 'true' : undefined}
      className={className ? `chrome-arcs-root ${className}` : 'chrome-arcs-root'}
      style={style}
      {...props}
    >
      {fallback ? (
        <div aria-hidden="true" className="chrome-arcs-fallback" />
      ) : (
        <canvas ref={canvasRef} aria-hidden="true" className="chrome-arcs-canvas" />
      )}
      {children ? <div className="chrome-arcs-content">{children}</div> : null}
    </div>
  );
}
