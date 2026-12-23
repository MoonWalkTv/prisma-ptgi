/* Prisma PTGI site background: a small voxel world ray traced live in WebGL2.
   A worker builds the blocks and floods colored light through them; the fragment shader walks the
   voxels for the camera, the sun shadows and the water reflections. The page sets the time of day. */
(function () {
  "use strict";

  // ---------------------------------------------------------------- world generation (runs in a worker)
  function build() {
    const N = 128, H = 48, WL = 12, TAU = Math.PI * 2;
    const id = new Uint8Array(N * H * N), w = v => ((v % N) + N) % N, at = (x, y, z) => w(x) + N * (y + H * w(z));
    const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2147483647 / 7 | 0); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const noise = (x, z, p, s) => { // tiling value noise, p cells across the world
      const fx = x / N * p, fz = z / N * p, ix = Math.floor(fx), iz = Math.floor(fz), a = fx - ix, b = fz - iz;
      const u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), m = q => ((q % p) + p) % p;
      const g = (i, j) => hash(m(ix + i), m(iz + j), s);
      return (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v;
    };
    const river = z => 64 + 9 * Math.sin(z / N * TAU);
    const top = new Int16Array(N * N), dist = (x, z) => { const d = Math.abs(w(x) - river(w(z))); return Math.min(d, N - d); };
    const set = (x, y, z, v, soft) => { if (y < 0 || y >= H) return; const i = at(x, y, z); if (soft && id[i]) return; id[i] = v; };
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const d = dist(x, z), n = noise(x, z, 8, 1) * .6 + noise(x, z, 16, 2) * .28 + noise(x, z, 32, 3) * .12;
      const k = Math.max(0, Math.min(1, (d - 14) / 34)), hill = k * k * (3 - 2 * k);
      let h = d < 9 ? WL - 5 + Math.max(0, d - 4) * 1.05 : WL + 1 + (d - 9) * .12;
      h = Math.round(h + (n - .5) * 3 + hill * (5 + n * 24));
      h = Math.max(3, Math.min(H - 10, h)); top[x + N * z] = h;
      const cliff = noise(x, z, 32, 9) > .64 && h > 20;
      for (let y = 0; y <= h; y++) id[at(x, y, z)] = y < h - 3 || cliff ? 3 : h <= WL + (n > .5 ? 1 : 0) ? 4 : y === h ? (h > 33 ? 18 : 1) : 2;
      for (let y = h + 1; y <= WL; y++) id[at(x, y, z)] = 10;
    }
    const H0 = (x, z) => top[w(x) + N * w(z)];
    // trees
    for (let z = 0; z < N; z += 5) for (let x = 0; x < N; x += 5) {
      const tx = x + (hash(x, z, 21) * 4 | 0), tz = z + (hash(x, z, 22) * 4 | 0), h = H0(tx, tz), d = dist(tx, tz);
      if (d < 13 || id[at(tx, h, tz)] !== 1 || hash(x, z, 23) > .3 + noise(tx, tz, 8, 24) * .55) continue;
      const leaf = noise(tx, tz, 4, 31) > .54 ? 7 : 6, t = 4 + (hash(x, z, 25) * 3 | 0);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
        const r = dy > 0 ? 2.1 - dy * .5 : 2.9; if (dx * dx + dz * dz + dy * dy * .5 < r * r + hash(tx + dx, tz + dz, dy + 40) * 1.6 - .8) set(tx + dx, h + t + dy, tz + dz, leaf, true);
      }
      for (let y = 1; y <= t; y++) set(tx, h + y, tz, 5);
    }
    const lamps = [];
    const lamp = (x, y, z, v, c, p) => { set(x, y, z, v); lamps.push([w(x), y, w(z), c, p || 14]); };
    const WARM = [1, .56, .2], clear = (x0, x1, y0, y1, z0, z1) => { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) set(x, y, z, 0); };
    // houses on the banks
    [[14, 1], [33, -1], [62, 1], [82, -1], [112, 1]].forEach(([z, side], q) => {
      const x = Math.round(river(z) + side * 17), y = Math.max(WL + 1, H0(x, z));
      clear(x - 5, x + 5, y + 1, y + 12, z - 5, z + 5);
      for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) for (let k = 0; k < 6; k++) set(x + i, y - k, z + j, k ? 2 : 1);
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
        const e = Math.max(Math.abs(i), Math.abs(j)); set(x + i, y, z + j, 9);
        if (e === 3) for (let k = 1; k <= 4; k++) {
          const corner = Math.abs(i) === 3 && Math.abs(j) === 3, win = (k === 2 || k === 3) && (i === 0 || j === 0 || Math.abs(i) === 1 && Math.abs(j) === 3) ;
          set(x + i, y + k, z + j, corner ? 5 : win ? 11 : k === 1 ? 9 : 8);
        }
      }
      for (let k = 0; k <= 4; k++) for (let j = -4; j <= 4; j++) for (let i = -4 + k; i <= 4 - k; i++) if (Math.abs(i) === 4 - k || k === 4 || Math.abs(j) === 3) set(x + i, y + 5 + k, z + j, Math.abs(i) === 4 - k ? 19 : 8);
      lamps.push([w(x), y + 3, w(z), WARM, 15]);
      [[-side * 3.0, 0], [0, 3], [0, -3], [side * 3, 0]].forEach(([a, b]) => lamps.push([w(x + a), y + 3, w(z + b), WARM, 11]));
      lamp(x - side * 5, H0(x - side * 5, z + 3) + 1, z + 3, [13, 14, 15, 12, 14][q], [[1, .1, .06], [.1, .22, 1], [.08, 1, .22], WARM, [.1, .22, 1]][q], 14);
    });
    // lantern posts
    for (let i = 0; i < 9; i++) { const z = 6 + i * 14, s = i % 2 ? 1 : -1, x = Math.round(river(z) + s * 11.5), y = H0(x, z); if (id[at(x, y + 1, z)]) continue; set(x, y + 1, z, 5); set(x, y + 2, z, 5); lamp(x, y + 3, z, 12, WARM, 13); }
    // glowing blocks along the shore
    [[22, 1, 13], [26, 1, 14], [30, 1, 15], [52, -1, 14], [55, -1, 13], [74, 1, 15], [97, -1, 13], [101, -1, 15], [105, -1, 14], [123, -1, 14]].forEach(([z, s, v]) => {
      const x = Math.round(river(z) + s * 9.5), y = Math.max(WL, H0(x, z)); lamp(x, y + 1, z, v, { 13: [1, .1, .06], 14: [.1, .22, 1], 15: [.08, 1, .22] }[v], 13); });
    // a nether portal looking over the river
    { const z = 46, x = Math.round(river(z) + 14), y = Math.max(WL + 1, H0(x, z)); clear(x - 3, x + 3, y + 1, y + 7, z - 3, z + 2);
      for (let i = -2; i <= 2; i++) for (let k = 0; k <= 5; k++) set(x + i, y + k, z, Math.abs(i) === 2 || k === 0 || k === 5 ? 16 : 17);
      for (let k = 2; k <= 4; k++) lamps.push([w(x), y + k, z, [.5, .12, 1], 13]); }

    // colored light spreads block by block, like in the shaderpack
    const pass = v => v === 0 || v === 10 || v === 6 || v === 7 || v === 17;
    const acc = new Float32Array(N * H * N * 3), seen = new Uint16Array(N * H * N); let mark = 0;
    for (const [lx, ly, lz, c, p] of lamps) {
      mark++; let cur = [Math.round(lx), ly, Math.round(lz)]; seen[at(cur[0], ly, cur[2])] = mark;
      for (let l = p; l > 0 && cur.length; l--) {
        const next = [], g = Math.pow(l / 15, 2.4);
        for (let i = 0; i < cur.length; i += 3) {
          const x = cur[i], y = cur[i + 1], z = cur[i + 2], k = at(x, y, z) * 3; acc[k] += c[0] * g; acc[k + 1] += c[1] * g; acc[k + 2] += c[2] * g;
          for (let q = 0; q < 6; q++) { const X = x + (q === 0) - (q === 1), Y = y + (q === 2) - (q === 3), Z = z + (q === 4) - (q === 5); if (Y < 0 || Y >= H) continue; const j = at(X, Y, Z); if (seen[j] === mark || !pass(id[j])) continue; seen[j] = mark; next.push(w(X), Y, w(Z)); }
        }
        cur = next;
      }
    }
    // soft sky visibility for the ambient light
    let sky = new Float32Array(N * H * N), tmp = new Float32Array(N * H * N);
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { let o = 1; for (let y = H - 1; y >= 0; y--) { const i = at(x, y, z), v = id[i]; if (v && v !== 10) o = v === 6 || v === 7 ? o * .55 : 0; sky[i] = o; } }
    for (let r = 0; r < 2; r++) for (const s of [0, 1, 2]) {
      for (let z = 0; z < N; z++) for (let y = 0; y < H; y++) for (let x = 0; x < N; x++) {
        const a = s === 0 ? at(x - 1, y, z) : s === 1 ? at(x, Math.max(0, y - 1), z) : at(x, y, z - 1), b = s === 0 ? at(x + 1, y, z) : s === 1 ? at(x, Math.min(H - 1, y + 1), z) : at(x, y, z + 1), i = at(x, y, z);
        tmp[i] = (sky[a] + sky[i] * 2 + sky[b]) / 4;
      }
      [sky, tmp] = [tmp, sky];
    }
    const light = new Uint8Array(N * H * N * 4);
    for (let i = 0; i < N * H * N; i++) { for (let k = 0; k < 3; k++) light[i * 4 + k] = Math.min(255, Math.sqrt(acc[i * 3 + k] / 1.6) * 255); light[i * 4 + 3] = Math.min(255, sky[i] * 255); }
    return { id, light };
  }

  const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
  const FS = `#version 300 es
precision highp float; precision highp sampler3D;
uniform sampler3D uVox, uLit; uniform vec2 uRes; uniform float uT;
uniform vec3 uPos, uR, uU, uF, uSun, uSunC, uZen, uHor;
uniform float uStar, uAur, uLamp, uNeth, uFog, uExp, uCloud, uFov;
out vec4 o;
const float WL = 13.;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float h31(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a * vn(p); p = p * 2.03 + 17.; a *= .5; } return s; }
int vox(ivec3 c){ if (c.y < 0) return 3; if (c.y > 47) return 0; return int(texelFetch(uVox, ivec3(c.x & 127, c.y, c.z & 127), 0).r * 255. + .5); }

bool march(vec3 ro, vec3 rd, int n, float far, out float t, out vec3 nor, out int id, out ivec3 cell){
  t = 0.; nor = vec3(0); id = 0;
  if (ro.y > 47.9){ if (rd.y >= 0.) return false; t = (47.9 - ro.y) / rd.y; ro += rd * t; }
  cell = ivec3(floor(ro)); vec3 inv = 1. / (abs(rd) + 1e-6), sg = sign(rd); ivec3 st = ivec3(sg);
  vec3 sd = (sg * (vec3(cell) - ro) + sg * .5 + .5) * inv; float t0 = t; vec3 m = vec3(0);
  for (int i = 0; i < n; i++){
    if (sd.x < sd.y && sd.x < sd.z){ t = sd.x; sd.x += inv.x; cell.x += st.x; m = vec3(1, 0, 0); }
    else if (sd.y < sd.z){ t = sd.y; sd.y += inv.y; cell.y += st.y; m = vec3(0, 1, 0); }
    else { t = sd.z; sd.z += inv.z; cell.z += st.z; m = vec3(0, 0, 1); }
    if (t > far || (cell.y > 47 && st.y > 0)) return false;
    id = vox(cell); if (id > 0){ t += t0; nor = -sg * m; return true; }
  }
  return false;
}
vec3 haze(vec3 rd){
  float s = max(dot(rd, uSun), 0.);
  vec3 c = uHor + uSunC * (pow(s, 5.) * .10 + pow(s, 24.) * .16);
  float n = .75 + .5 * vn(vec2(atan(rd.x, rd.z) * 5., rd.y * 9. - uT * .05));
  return mix(c, vec3(.085, .014, .010) * n, uNeth);
}
vec3 sky(vec3 rd, bool full){
  float h = max(rd.y, 0.), s = max(dot(rd, uSun), 0.);
  vec3 c = mix(uHor, uZen, 1. - exp(-h * 3.4)) + uSunC * (pow(s, 5.) * .10 + pow(s, 24.) * .16) * exp(-h * 1.2);
  if (full){
    vec3 a = normalize(cross(uSun, vec3(0, 1, 0))), b = cross(a, uSun);
    vec2 q = vec2(dot(rd, a), dot(rd, b)) / max(dot(rd, uSun), .001);
    float d = max(abs(q.x), abs(q.y)); if (dot(rd, uSun) > 0.) c += uSunC * (smoothstep(.046, .040, d) * 5. + .05 / (d * d * 60. + .06) * .22);
    if (uStar > .01 && rd.y > 0.){
      vec3 g = rd * 150.; vec3 i = floor(g); float r = h31(i); float f = length(fract(g) - .5);
      c += uStar * step(.985, r) * smoothstep(.42, .0, f) * (1.2 + sin(uT * 1.5 + r * 900.)) * mix(vec3(.6, .75, 1.3), vec3(1.3, .9, .6), fract(r * 77.)) * smoothstep(0., .2, rd.y);
    }
    if (uAur > .01 && rd.y > .03){
      vec3 au = vec3(0);
      for (int i = 0; i < 14; i++){
        float k = (1.1 + float(i) * .07) / (rd.y + .22); vec2 p = rd.xz * k * 1.5; p.x += .35 * sin(p.y * 1.3 + uT * .06);
        float v = vn(vec2(p.x * 2.6 + uT * .05, p.y * .35)); v = pow(smoothstep(.45, .95, v), 2.) ;
        au += v * mix(vec3(.08, 1., .42), vec3(.45, .2, 1.), float(i) / 13.) * exp(-float(i) * .12);
      }
      c += au * .30 * uAur * smoothstep(.03, .22, rd.y) * smoothstep(.95, .4, rd.y);
    }
  }
  if (rd.y > .015 && uCloud > .01){
    vec2 p = rd.xz / (rd.y + .06) * .9 + vec2(uT * .006, uT * .012); float n = fbm(p * 1.1);
    float m = smoothstep(.50, .74, n) * smoothstep(.015, .16, rd.y) * uCloud;
    float lit = clamp((n - fbm(p * 1.1 + uSun.xz * .16)) * 3. + .55, 0., 1.);
    c = mix(c, uHor * .55 + uZen * .3 + uSunC * (.10 + .34 * lit + .3 * pow(s, 8.)), m * .88);
  }
  return mix(c, haze(vec3(rd.x, .02, rd.z)) * mix(1., .35, h), uNeth);
}
vec3 pal(int i){
  if (i == 1) return vec3(.20, .36, .075); if (i == 2) return vec3(.26, .165, .095); if (i == 3) return vec3(.24, .24, .25);
  if (i == 4) return vec3(.66, .57, .38); if (i == 5) return vec3(.17, .115, .06); if (i == 6) return vec3(.10, .25, .045);
  if (i == 7) return vec3(.78, .38, .52); if (i == 8) return vec3(.42, .29, .15); if (i == 9) return vec3(.27, .27, .27);
  if (i == 16) return vec3(.02, .013, .035); if (i == 18) return vec3(.85, .88, .93); if (i == 19) return vec3(.13, .075, .05);
  return vec3(.5);
}
vec3 palN(int i){
  if (i == 1) return vec3(.27, .025, .03); if (i == 2 || i == 3) return vec3(.23, .055, .05); if (i == 4) return vec3(.17, .10, .08);
  if (i == 5) return vec3(.20, .04, .07); if (i == 6) return vec3(.02, .23, .20); if (i == 7) return vec3(.30, .015, .015);
  if (i == 18) return vec3(.10, .09, .10); return pal(i) * vec3(.8, .45, .42);
}
vec3 glow(int i){
  if (i == 11) return vec3(1., .50, .16) * 1.0; if (i == 12) return vec3(1., .55, .20) * 1.5; if (i == 13) return vec3(1.2, .035, .015) * .8;
  if (i == 14) return vec3(.03, .10, 1.3) * .8; if (i == 15) return vec3(.02, .95, .12) * .7; if (i == 17) return vec3(.26, .03, .95) * .85; return vec3(0);
}
vec3 lava(vec2 p){ vec2 q = floor(p * 8.) / 8.; float n = fbm(q * .55 + vec2(uT * .05, uT * .03)); return mix(vec3(.30, .022, .004), vec3(2.1, .50, .05), smoothstep(.36, .80, n)); }
vec3 shade(vec3 p, vec3 rd, vec3 n, int id, ivec3 cell, float t, bool shadows){
  vec2 uv = abs(n.y) > .5 ? p.xz : abs(n.x) > .5 ? p.zy : p.xy;
  float detail = exp(-t * .022); vec2 tx = floor(uv * 8.);
  float g = h21(tx + float(id) * 7.) - .5;
  vec3 a = mix(pal(id), palN(id), uNeth);
  if (id == 1 && abs(n.y) < .5) a = mix(mix(pal(2), palN(2), uNeth), a, step(.72 + .14 * h21(vec2(tx.x, 3.)), fract(p.y)));
  if (id == 8) a *= 1. - .35 * detail * step(fract(uv.y * 4.), .14);
  if (id == 9 || id == 19) a *= 1. - .3 * detail * step(fract(uv.y * 2. + step(.5, fract(uv.x)) * .5), .14);
  a *= (1. + g * .55 * detail) * (.9 + .2 * h31(vec3(cell)));
  vec4 lv = texture(uLit, (p + n * .5) / vec3(128., 48., 128.));
  float nl = max(dot(n, uSun), 0.), sh = 0.;
  if (nl > 0. && uNeth < .97){ sh = 1.; if (shadows){ float t2; vec3 n2; int i2; ivec3 c2; if (march(p + n * .01, uSun, 44, 60., t2, n2, i2, c2)) sh = 0.; } else sh = smoothstep(.3, .9, lv.a); }
  vec3 amb = mix(uHor, uZen, .5 + .5 * n.y) * .75 + uSunC * .045;
  vec3 L = uSunC * nl * sh * (1. - uNeth) + mix(amb * (.12 + .88 * lv.a * lv.a), vec3(.30, .13, .11) * (.3 + .7 * lv.a), uNeth);
  L += uNeth * vec3(1.7, .50, .12) * exp(-max(p.y - WL, 0.) * .17) * (.42 - .36 * n.y);
  L += lv.rgb * lv.rgb * uLamp * 5.;
  if (id == 6 || id == 7) L += uSunC * .16 * pow(max(dot(rd, uSun), 0.), 3.) * (1. - uNeth);
  float k = id == 17 ? .55 + .9 * vn(floor(uv * 8.) / 8. * 1.7 + vec2(sin(uT * .4), uT * .35)) : 1. + g * .7;
  if (glow(id).x > 0.) a *= .15;
  return a * L + glow(id) * (.45 + .4 * uLamp) * k / max(uExp, .75);
}
vec3 fog(vec3 c, vec3 rd, float t){ float f = 1. - exp(-pow(t * uFog, 1.7)); return mix(c, haze(rd), clamp(f, 0., 1.)); }
void main(){
  vec2 q = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
  vec3 rd = normalize(uF * uFov + uR * q.x + uU * q.y), ro = uPos, col; float t; vec3 n; int id; ivec3 cell;
  if (march(ro, rd, 190, 150., t, n, id, cell)){
    vec3 p = ro + rd * t;
    if (id == 10){
      if (n.y > .5){
        float fade = exp(-t * .03);
        vec2 w = p.xz * 1.3; float e = .12;
        float a = vn(w + uT * .55) + .5 * vn(w * 2.3 - uT * .7), b = vn(w + vec2(e, 0) + uT * .55) + .5 * vn((w + vec2(e, 0)) * 2.3 - uT * .7), c2 = vn(w + vec2(0, e) + uT * .55) + .5 * vn((w + vec2(0, e)) * 2.3 - uT * .7);
        vec3 wn = normalize(vec3((a - b) * .75 * fade, 1., (a - c2) * .75 * fade)), rr = reflect(rd, wn); rr.y = abs(rr.y) + .004; rr = normalize(rr);
        vec3 rc; float t2; vec3 n2; int i2; ivec3 c3;
        if (march(p + vec3(0, .02, 0), rr, 70, 70., t2, n2, i2, c3)) rc = fog(shade(p + rr * t2, rr, n2, i2, c3, t + t2, false), rr, t2); else rc = sky(rr, false);
        rc += uSunC * pow(max(dot(rr, uSun), 0.), 260.) * 5. * (1. - uNeth);
        float fr = .03 + .97 * pow(1. - max(dot(-rd, wn), 0.), 5.);
        vec4 lv = texture(uLit, (p + vec3(0, .5, 0)) / vec3(128., 48., 128.));
        vec3 deep = vec3(.012, .10, .13) * (uHor + uZen + uSunC * max(uSun.y, .05) * .5) + lv.rgb * lv.rgb * uLamp * .7;
        col = mix(mix(deep, rc, fr), lava(p.xz) * 1.1, uNeth);
      } else col = mix(vec3(.02, .1, .14) * uHor, lava(p.xy), uNeth);
    } else col = shade(p, rd, n, id, cell, t, true);
    col = fog(col, rd, t);
  } else col = sky(rd, true);
  col *= uExp; col = (col * (2.51 * col + .03)) / (col * (2.43 * col + .59) + .14);
  col = pow(clamp(col, 0., 1.), vec3(1. / 2.2));
  o = vec4(col + (h21(gl_FragCoord.xy + fract(uT)) - .5) / 160., 1.);
}`;

  // ---------------------------------------------------------------- times of day (linear light)
  // el/az: sun or moon height and heading in degrees (az 0 = straight down the river)
  const ENV = {
    dawn:   { el: 9,  az: 17,  sun: [6.2, 2.7, 1.0],  zen: [.13, .20, .44], hor: [.80, .42, .30], star: 0,  aur: 0,  lamp: .55, neth: 0, fog: .0105, exp: .74, cloud: 1 },
    noon:   { el: 52, az: 38,  sun: [3.7, 3.4, 2.9],  zen: [.09, .24, .66], hor: [.50, .68, .90], star: 0,  aur: 0,  lamp: .15, neth: 0, fog: .0085, exp: .80, cloud: 1 },
    late:   { el: 24, az: -34, sun: [4.8, 3.3, 1.9],  zen: [.11, .23, .56], hor: [.68, .58, .52], star: 0,  aur: 0,  lamp: .3,  neth: 0, fog: .0090, exp: .78, cloud: 1 },
    sunset: { el: 5,  az: -13, sun: [6.6, 2.0, .62],  zen: [.12, .11, .30], hor: [.82, .28, .20], star: .1, aur: 0,  lamp: .8,  neth: 0, fog: .0110, exp: .72, cloud: 1 },
    night:  { el: 34, az: 30,  sun: [.16, .22, .36],  zen: [.006, .010, .026], hor: [.018, .028, .055], star: 1, aur: .07, lamp: 1, neth: 0, fog: .0095, exp: 1.5, cloud: .35 },
    aurora: { el: 40, az: -38, sun: [.13, .20, .32],  zen: [.005, .010, .024], hor: [.014, .032, .050], star: 1, aur: 1, lamp: 1, neth: 0, fog: .0100, exp: 1.45, cloud: 0 },
    nether: { el: 40, az: 20,  sun: [.5, .1, .05],    zen: [.10, .01, .01], hor: [.34, .04, .02], star: 0,  aur: 0,  lamp: 1,  neth: 1, fog: .0125, exp: 1.15, cloud: 0 }
  };
  const KEYS = ["el", "az", "star", "aur", "lamp", "neth", "fog", "exp", "cloud"], VEC = ["sun", "zen", "hor"];
  const copy = e => { const o = {}; KEYS.forEach(k => o[k] = e[k]); VEC.forEach(k => o[k] = e[k].slice()); return o; };

  window.PrismaWorld = function (canvas, opts) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
    if (!gl) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    let cur = copy(ENV[opts.env] || ENV.dawn), target = ENV[opts.env] || ENV.dawn, ready = false, moving = !opts.still, dead = false;
    let quality = 1, last = 0, clock = opts.clock || 0, travel = 0, travelTo = 0, slow = 0, count = 0, warm = false, U = null, raf = 0;
    const coarse = matchMedia("(pointer: coarse)").matches;

    function size() {
      const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, budget = (coarse ? 300000 : 620000) * quality, dpr = Math.min(devicePixelRatio || 1, 1.5);
      const s = Math.min(dpr, Math.sqrt(budget / (w * h))); const W = Math.max(2, Math.round(w * s)), H = Math.max(2, Math.round(h * s));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    }
    function start(d) {
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn("world:", gl.getProgramInfoLog(prog)); dead = true; opts.fail && opts.fail(); return; }
      gl.useProgram(prog);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const l = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      const tex = (unit, inner, fmt, data, filter) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_3D, gl.createTexture()); gl.texImage3D(gl.TEXTURE_3D, 0, inner, 128, 48, 128, 0, fmt, gl.UNSIGNED_BYTE, data);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, filter); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.REPEAT); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
      tex(0, gl.R8, gl.RED, d.id, gl.NEAREST); tex(1, gl.RGBA8, gl.RGBA, d.light, gl.LINEAR);
      U = new Proxy({}, { get: (o, k) => o[k] !== undefined ? o[k] : (o[k] = gl.getUniformLocation(prog, k)) });
      gl.uniform1i(U.uVox, 0); gl.uniform1i(U.uLit, 1);
      ready = true; size(); draw(); opts.ready && opts.ready(); kick();
    }
    const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    function draw() {
      const z = 118 + clock * .9 + travel, river = q => 64 + 9 * Math.sin(q / 128 * Math.PI * 2);
      const pos = [river(z) + Math.sin(clock * .07) * 1.6, 20.5 + Math.sin(clock * .11) * .7, z], look = [river(z + 34), 21.2, z + 34];
      const f = norm([look[0] - pos[0], look[1] - pos[1], look[2] - pos[2]]), r = norm(cross([0, 1, 0], f)), u = cross(f, r);
      const el = cur.el * Math.PI / 180, az = cur.az * Math.PI / 180 + Math.atan2(f[0], f[2]);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(U.uRes, canvas.width, canvas.height); gl.uniform1f(U.uT, clock); gl.uniform3fv(U.uPos, [((pos[0] % 128) + 128) % 128, pos[1], ((pos[2] % 128) + 128) % 128]);
      gl.uniform3fv(U.uR, r); gl.uniform3fv(U.uU, u); gl.uniform3fv(U.uF, f); gl.uniform1f(U.uFov, canvas.width < canvas.height ? 1.75 : 1.45);
      gl.uniform3f(U.uSun, Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
      gl.uniform3fv(U.uSunC, cur.sun); gl.uniform3fv(U.uZen, cur.zen); gl.uniform3fv(U.uHor, cur.hor);
      gl.uniform1f(U.uStar, cur.star); gl.uniform1f(U.uAur, cur.aur); gl.uniform1f(U.uLamp, cur.lamp); gl.uniform1f(U.uNeth, cur.neth); gl.uniform1f(U.uFog, cur.fog); gl.uniform1f(U.uExp, cur.exp); gl.uniform1f(U.uCloud, cur.cloud);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function frame(now) {
      raf = 0; if (dead || !ready || !moving || document.hidden) return;
      const dt = now - last;
      if (dt < (coarse ? 30 : 15)) { kick(); return; }
      last = now; const s = Math.min(dt, 100) / 1000;
      clock += s; travel += (travelTo - travel) * (1 - Math.exp(-s * 3));
      const k = 1 - Math.exp(-s * 1.9); KEYS.forEach(q => cur[q] += (target[q] - cur[q]) * k); VEC.forEach(q => { for (let i = 0; i < 3; i++) cur[q][i] += (target[q][i] - cur[q][i]) * k; });
      draw();
      // keep it smooth: measure 45 frames, or one second on slow devices, then lower the internal resolution if needed
      if (dt < 1500) {
        slow += dt; count++;
        if (count >= 45 || (slow > 1000 && count >= 4)) {
          const a = slow / count, ok = coarse ? 42 : 27; // phones draw at 30 fps on purpose
          slow = count = 0;
          if (!warm) warm = true; // the first round only covers start-up
          else if (a > ok && quality > .3) { quality = Math.max(.28, quality * Math.min(.78, Math.max(.4, ok / a))); size(); }
          else if (a > 95) { moving = false; opts.weak && opts.weak(); } // too slow even so: keep a still picture
        }
      }
      kick();
    }
    function kick() { if (!raf && moving && !dead) raf = requestAnimationFrame(frame); }
    addEventListener("resize", () => { if (!ready || dead) return; const w = canvas.width, h = canvas.height; size(); if (canvas.width !== w || canvas.height !== h) draw(); });
    document.addEventListener("visibilitychange", () => { last = performance.now(); slow = count = 0; kick(); });
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); dead = true; opts.fail && opts.fail(); });

    try {
      const url = URL.createObjectURL(new Blob(["postMessage((" + build + ")())"], { type: "text/javascript" })), wk = new Worker(url);
      wk.onmessage = e => { start(e.data); wk.terminate(); URL.revokeObjectURL(url); };
      wk.onerror = () => setTimeout(() => start(build()), 0);
    } catch (e) { setTimeout(() => start(build()), 0); }

    return {
      env(name) { target = ENV[name] || target; if (!moving) { cur = copy(target); if (ready && !dead) draw(); } },
      travel(v) { travelTo = v; },
      play(on) { moving = on; if (on) { last = performance.now(); kick(); } },
      get info() { return { ready, dead, quality, w: canvas.width, h: canvas.height }; }
    };
  };
})();
