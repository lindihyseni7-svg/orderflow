"use client";

import { useEffect, useRef, useState } from "react";

const vertex = `#version 300 es
in vec3 shape; in vec3 normal; in vec3 center; in vec3 size; in vec4 color; in float turn;
uniform mat4 view; out vec3 at; out vec3 facing; out vec3 inside; out vec4 dye; out vec3 wide;
void main() { float s = sin(turn), c = cos(turn); mat3 spin = mat3(c, 0, -s, 0, 1, 0, s, 0, c); inside = shape; wide = size; facing = spin * normal; at = center + spin * (shape * size); dye = color; gl_Position = view * vec4(at, 1); }`;
const fragment = `#version 300 es
precision highp float; in vec3 at; in vec3 facing; in vec3 inside; in vec4 dye; in vec3 wide; uniform vec3 lamp; uniform vec3 eye; uniform vec3 far; uniform float power; out vec4 result;
void main() {
  vec3 base = dye.rgb; bool isBox = dye.a > .05; vec3 n = normalize(facing);
  // Tape over the middle and a white label make a carton out of a cube.
  if (isBox) { if (abs(inside.x) * wide.x < .055 && abs(n.x) < .5) base = mix(base, vec3(1), .28); if (n.z > .5 && inside.x * wide.x > .1 && inside.x < .42 && inside.y < -.08 && inside.y > -.38) base = vec3(.93, .93, 1.); }
  vec3 to = lamp - at; float away = length(to), near = max(dot(n, to / away), 0.) * power / (1. + away * away * .55);
  float top = .5 + .5 * n.y, glow = dye.a > 1. ? dye.a - 1. : 0.;
  vec3 light = vec3(.2, .19, .42) * (.55 + top) + vec3(.34, .3, .62) * max(dot(n, normalize(vec3(.3, .8, .7))), 0.) + vec3(1., .86, .66) * near;
  vec3 shown = base * light + base * glow * .75; float fog = smoothstep(9., 24., distance(eye, at)); result = vec4(mix(shown, far, fog), 1);
}`;
const corners = (() => { const all: number[] = []; for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) { const u = (axis + 1) % 3, v = (axis + 2) % 3, flat = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const point = [0, 0, 0]; point[axis] = side / 2; point[u] = (a! * side) / 2; point[v] = b! / 2; const normal = [0, 0, 0]; normal[axis] = side; return [...point, ...normal]; }); all.push(...flat.flat()); } return new Float32Array(all); })();
type V = [number, number, number];
const minus = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: V): V => { const length = Math.hypot(...a) || 1; return [a[0] / length, a[1] / length, a[2] / length]; };
const rgb = (hex: string): V => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as V;
const colors = ["#8f7bf2", "#6d5cf0", "#b9b2fb", "#5546d8", "#d8d4ff", "#7c6ff0"].map(rgb), sun = rgb("#ff8f1f"), rack = rgb("#232560"), deep = rgb("#2c1fb3");
type Box = { home: V; size: V; color: V; turn: number; /** Where it is on its way: 0 is on the shelf, 1 is on the belt, 2 is gone. */ way: number; isOff: boolean; back: number };
const levels = [0.55, 1.85, 3.15, 4.45], from = -13, until = 13, belt = 3.1;
/** A shelf full of boxes. The same seed gives the same shelf every time. */
function stock(): Box[] { let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, all: Box[] = []; for (const level of levels) for (let x = from + 0.4; x < until - 0.5;) { const w = 0.55 + random() * 0.55, h = 0.45 + random() * 0.55, d = 0.7 + random() * 0.4; if (random() > 0.13) all.push({ home: [x + w / 2, level + h / 2 + 0.04, 0.05 + random() * 0.12], size: [w, h, d], color: colors[Math.floor(random() * colors.length)]!, turn: (random() - 0.5) * 0.12, way: 0, isOff: false, back: 0 }); x += w + 0.09 + random() * 0.12; } return all; }

/** The storage behind the words. The cursor is the lamp, and a click sends a box to the courier. */
export function Warehouse() {
  const canvas = useRef<HTMLCanvasElement>(null), [isThere, setThere] = useState(false);
  useEffect(() => {
    const element = canvas.current!, frame = element.parentElement!, gl = element.getContext("webgl2", { antialias: true, alpha: false }); if (!gl) return;
    const program = gl.createProgram(); for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) { const part = gl.createShader(kind)!; gl.shaderSource(part, code); gl.compileShader(part); gl.attachShader(program, part); } gl.linkProgram(program); if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return; gl.useProgram(program);
    const boxes = stock(), racks: number[] = [], put = (center: V, size: V, color: V) => racks.push(...center, ...size, ...color, 0, 0);
    for (const level of levels) { put([0, level, 0.05], [until - from, 0.07, 1.25], rack); put([0, level - 0.06, 0.68], [until - from, 0.13, 0.05], rgb("#4a3fd0")); } for (let x = from; x <= until; x += 3.25) for (const z of [-0.5, 0.62]) put([x, 2.9, z], [0.1, 5.8, 0.1], rack);
    put([0, -0.06, 6], [60, 0.1, 16], rgb("#1a1a52")); put([0, 3, -1.2], [60, 9, 0.1], rgb("#1c1a5c")); put([0, 0.32, belt], [60, 0.1, 1.15], rgb("#15163f")); for (const z of [belt - 0.62, belt + 0.62]) put([0, 0.36, z], [60, 0.22, 0.07], rgb("#5f52e6"));
    const rollers = 46, fixed = racks.length / 11, many = fixed + rollers + boxes.length, data = new Float32Array(many * 11); data.set(racks);
    const shape = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, shape); gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW); const each = (name: string, count: number, step: number, at: number, isMany: boolean) => { const place = gl.getAttribLocation(program, name); if (place < 0) return; gl.enableVertexAttribArray(place); gl.vertexAttribPointer(place, count, gl.FLOAT, false, step * 4, at * 4); gl.vertexAttribDivisor(place, isMany ? 1 : 0); };
    each("shape", 3, 6, 0, false); each("normal", 3, 6, 3, false); const list = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, list); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW); each("center", 3, 11, 0, true); each("size", 3, 11, 3, true); each("color", 4, 11, 6, true); each("turn", 1, 11, 10, true);
    const uniform = (name: string) => gl.getUniformLocation(program, name), view = uniform("view"), lamp = uniform("lamp"), eyeAt = uniform("eye"), power = uniform("power"); gl.uniform3fv(uniform("far"), deep); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.clearColor(...deep, 1);
    const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches, pointer = { x: 0.35, y: 0.1, isIn: false }, light: V = [3, 3, 2.2]; let eye: V = [0, 3, 11], right: V = [1, 0, 0], up: V = [0, 1, 0], ahead: V = [0, 0, -1], zoom = 1, ratio = 1, time = 0, last = 0, next = 1.2, drift = 0, call = 0, isSeen = true;
    /** Where the cursor meets the front of the shelf. */
    const meet = (x: number, y: number): V => { const way = unit([0, 1, 2].map((k) => ahead[k]! + (right[k]! * x * ratio + up[k]! * y) / zoom) as V), far = (0.9 - eye[2]) / way[2]; return [eye[0] + way[0] * far, eye[1] + way[1] * far, 0.9]; };
    const nearest = (at: V) => { let best: Box | null = null, least = 0.9; for (const box of boxes) { if (box.isOff) continue; const away = Math.hypot(Math.max(0, Math.abs(at[0] - box.home[0]) - box.size[0] / 2), Math.max(0, Math.abs(at[1] - box.home[1]) - box.size[1] / 2)); if (away < least) { least = away; best = box; } } return best; };
    const send = (box: Box | null) => { if (box) { box.isOff = true; box.way = 0.0001; } };
    const draw = (now: number) => {
      const step = Math.max(0, Math.min(0.05, (now - last) / 1000 || 0)); last = now; time += step; drift += ((pointer.isIn ? pointer.x : Math.sin(time * 0.25) * 0.4) - drift) * Math.min(1, step * 2.5);
      const width = frame.clientWidth, height = frame.clientHeight, dots = Math.min(devicePixelRatio, 1.75); if (element.width !== Math.round(width * dots) || element.height !== Math.round(height * dots)) { element.width = Math.round(width * dots); element.height = Math.round(height * dots); gl.viewport(0, 0, element.width, element.height); } ratio = width / height;
      eye = [drift * 1.6 - (ratio > 1.2 ? 2.2 : 0), 3.5 + (pointer.isIn ? pointer.y * 0.35 : 0), 10.2]; const target: V = [ratio > 1.2 ? -2.2 + drift * 0.5 : 0, 2.25, 0]; ahead = unit(minus(target, eye)); right = unit(cross(ahead, [0, 1, 0])); up = cross(right, ahead); zoom = ratio > 1.2 ? 1.62 : 1.5;
      const a = zoom / ratio, n = 0.1, f = 60, zz = (f + n) / (n - f), zw = (2 * f * n) / (n - f), e = [-dot(right, eye), -dot(up, eye), dot(ahead, eye)];
      gl.uniformMatrix4fv(view, false, [right[0] * a, up[0] * zoom, -ahead[0] * zz, ahead[0], right[1] * a, up[1] * zoom, -ahead[1] * zz, ahead[1], right[2] * a, up[2] * zoom, -ahead[2] * zz, ahead[2], e[0]! * a, e[1]! * zoom, e[2]! * zz + zw, -e[2]!]);
      const spot = meet(pointer.isIn ? pointer.x : 0.4 + Math.sin(time * 0.6) * 0.45, pointer.isIn ? pointer.y : 0.1 + Math.cos(time * 0.8) * 0.3), hover = pointer.isIn ? nearest(spot) : null; for (let k = 0; k < 3; k++) light[k] = light[k]! + ((k === 2 ? 2.1 : spot[k]!) - light[k]!) * Math.min(1, step * 9 || 1); gl.uniform3fv(lamp, light); gl.uniform3fv(eyeAt, eye); gl.uniform1f(power, 4.2);
      if (!isStill && time > next) { next = time + 2.2 + Math.random(); const visible = boxes.filter((box) => !box.isOff && Math.abs(box.home[0] - eye[0]) < 6); send(visible[Math.floor(Math.random() * visible.length)] ?? null); }
      let at = fixed * 11; for (let index = 0; index < rollers; index++) { data.set([from + index * 0.6 + ((time * 1.1) % 0.6), 0.385, belt, 0.1, 0.05, 1.08, ...rgb("#34307f"), 0, 0], at); at += 11; }
      for (const box of boxes) {
        let [x, y, z] = box.home, { turn } = box, glow = box === hover ? 1.35 : 1, color = box === hover ? sun : box.color;
        if (box.isOff) {
          box.way += step * (box.way < 1 ? 1.1 : 1); const t = Math.min(1, box.way), smooth = t * t * (3 - 2 * t), floor = 0.45 + box.size[1] / 2; color = sun; glow = 1.25; z += smooth * (belt - z); y = y + (floor - y) * smooth * smooth + Math.sin(t * Math.PI) * 0.5; turn += Math.sin(t * Math.PI) * 0.5; if (box.way > 1) { x += (box.way - 1) * 1.1 * 2; }
          if (x > eye[0] + 14) { box.back += step; if (box.back > 3) { box.isOff = false; box.way = 0; box.back = 0; box.turn = (Math.random() - 0.5) * 0.12; } }
        } else if (box === hover) z += 0.28;
        data.set([x, y, z, ...box.size, ...color, glow, turn], at); at += 11;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, list); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, many); element.style.cursor = hover ? "pointer" : ""; if (!isStill && isSeen && !document.hidden) call = requestAnimationFrame(draw); else call = 0;
    };
    const wakeUp = () => { if (!call) { last = performance.now(); call = requestAnimationFrame(draw); } }, place = (event: PointerEvent) => { const box = element.getBoundingClientRect(); pointer.x = ((event.clientX - box.left) / box.width) * 2 - 1; pointer.y = 1 - ((event.clientY - box.top) / box.height) * 2; pointer.isIn = true; wakeUp(); }, out = () => { pointer.isIn = false; }, press = (event: PointerEvent) => { if ((event.target as Element).closest("a, button")) return; place(event); send(nearest(meet(pointer.x, pointer.y))); };
    const seen = new IntersectionObserver(([entry]) => { isSeen = entry!.isIntersecting; if (isSeen) wakeUp(); }); seen.observe(frame); const size = new ResizeObserver(wakeUp); size.observe(frame);
    const lost = (event: Event) => { event.preventDefault(); isSeen = false; setThere(false); }; element.addEventListener("webglcontextlost", lost); frame.addEventListener("pointermove", place); frame.addEventListener("pointerleave", out); frame.addEventListener("pointerdown", press); document.addEventListener("visibilitychange", wakeUp); wakeUp(); setThere(true);
    return () => { cancelAnimationFrame(call); seen.disconnect(); size.disconnect(); element.removeEventListener("webglcontextlost", lost); frame.removeEventListener("pointermove", place); frame.removeEventListener("pointerleave", out); frame.removeEventListener("pointerdown", press); document.removeEventListener("visibilitychange", wakeUp); gl.getExtension("WEBGL_lose_context")?.loseContext(); };
  }, []);
  return <div aria-hidden className="absolute inset-0 -z-10 bg-blue-deep"><canvas ref={canvas} className="size-full transition-opacity duration-700" style={{ opacity: isThere ? 1 : 0 }} /><div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgb(61_46_224/.92),rgb(61_46_224/.55)_42%,transparent_68%),linear-gradient(0deg,var(--color-blue),transparent_22%)] max-md:bg-[linear-gradient(0deg,rgb(61_46_224/.9),rgb(61_46_224/.62))]" /></div>;
}
