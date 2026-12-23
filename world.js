/* Prisma PTGI site background: a small voxel world ray traced live in WebGL2.
   A worker builds the blocks and floods colored light through them; the fragment shader walks the
   voxels for the camera, the sun shadows, the light shafts and the water, and the frames are combined into one
   sharp image. All the 16x16 block textures are original and drawn by paint(). The page sets the time of day. */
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

    // ---- grass, flowers, sugar cane and lily pads (thin blocks: light passes through them)
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const y = top[x + N * z], d = dist(x, z), g = id[at(x, y, z)], r = hash(x, z, 71);
      if (y < H - 4 && g === 1 && !id[at(x, y + 1, z)]) {
        const f = noise(x, z, 16, 72); if (r < .16 + f * .34) id[at(x, y + 1, z)] = f > .6 && r < .16 ? 21 + (noise(x, z, 8, 73) * 2.99 | 0) : 20; }
      if ((g === 1 || g === 4) && y >= WL && y <= WL + 1 && d > 8 && d < 11.5 && noise(x, z, 16, 74) > .62 && r > .55 && !(id[at(x, y + 1, z)] && id[at(x, y + 1, z)] < 20)) for (let k = 1; k <= 2 + (r * 13 | 0) % 2; k++) set(x, y + k, z, 24);
      if (y < WL && d > 4.5 && d < 9 && noise(x, z, 16, 75) > .55 && r > .8 && !id[at(x, WL + 1, z)]) id[at(x, WL + 1, z)] = 25;
    }

    // colored light spreads block by block, like in the shaderpack
    const pass = v => v === 0 || v === 10 || v === 6 || v === 7 || v === 17 || v > 19;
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
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { let o = 1; for (let y = H - 1; y >= 0; y--) { const i = at(x, y, z), v = id[i]; if (v && v !== 10 && v < 20) o = v === 6 || v === 7 ? o * .55 : 0; sky[i] = o; } }
    for (let r = 0; r < 2; r++) for (const s of [0, 1, 2]) {
      for (let z = 0; z < N; z++) for (let y = 0; y < H; y++) for (let x = 0; x < N; x++) {
        const a = s === 0 ? at(x - 1, y, z) : s === 1 ? at(x, Math.max(0, y - 1), z) : at(x, y, z - 1), b = s === 0 ? at(x + 1, y, z) : s === 1 ? at(x, Math.min(H - 1, y + 1), z) : at(x, y, z + 1), i = at(x, y, z);
        tmp[i] = (sky[a] + sky[i] * 2 + sky[b]) / 4;
      }
      [sky, tmp] = [tmp, sky];
    }
    const light = new Uint8Array(N * H * N * 4);
    for (let i = 0; i < N * H * N; i++) { for (let k = 0; k < 3; k++) light[i * 4 + k] = Math.min(255, Math.sqrt(acc[i * 3 + k] / 1.6) * 255); light[i * 4 + 3] = Math.min(255, sky[i] * 255); }
    // how far the nearest block is, so rays can leap over empty air
    const vox = new Uint8Array(N * H * N * 2); let full = new Uint8Array(N * H * N), next = new Uint8Array(N * H * N);
    for (let i = 0; i < full.length; i++) { full[i] = id[i] ? 1 : 0; vox[i * 2] = id[i]; vox[i * 2 + 1] = id[i] ? 0 : 15; }
    for (let k = 1; k < 15; k++) {
      for (let a = 0; a < 3; a++) {
        for (let z = 0; z < N; z++) for (let y = 0; y < H; y++) { const row = N * (y + H * z), lo = a === 1 ? (y ? -N : 0) : a === 2 ? (z ? -N * H : N * H * (N - 1)) : 0, hi = a === 1 ? (y < H - 1 ? N : 0) : a === 2 ? (z < N - 1 ? N * H : -N * H * (N - 1)) : 0;
          for (let x = 0; x < N; x++) { const i = row + x; next[i] = full[i] | (a ? full[i + lo] | full[i + hi] : full[row + (x + 127 & 127)] | full[row + (x + 1 & 127)]); } }
        [full, next] = [next, full];
      }
      for (let i = 0; i < full.length; i++) if (full[i] && vox[i * 2 + 1] === 15 && !id[i]) vox[i * 2 + 1] = k;
    }
    return { vox, light };
  }

  // ---------------------------------------------------------------- 16x16 block textures, drawn here pixel by pixel
  // alpha: relief height on solid blocks, holes on leaves and plants, glow on lights
  function paint() {
    const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695040); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const R = (x, y, s) => hash(x & 15, y & 15, s), mod = (a, b) => ((a % b) + b) % b;
    const nz = (x, y, cx, cy, s) => { const fx = x / 16 * cx, fy = y / 16 * cy, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, g = (a, b) => hash(mod(i + a, cx), mod(j + b, cy), s); return (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v; };
    const hex = h => [h >> 16, h >> 8 & 255, h & 255], q = (v, n) => Math.round(v * n) / n;
    // one step of a pixel art ramp: shadows drift to blue, lights to yellow
    const tone = (h, v, a) => { const c = hex(h), k = 1 + v; return [c[0] * k + v * 10, c[1] * k + v * 5, c[2] * k - v * 12, a === undefined ? 128 + v * 260 : a * 255]; };
    const L = [], tile = f => { const d = new Uint8ClampedArray(1024); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) d.set(f(x, y), ((15 - y) * 16 + x) * 4); L.push(d); };
    const mottled = (h, amp, s, c) => (x, y) => tone(h, q((nz(x, y, c || 5, c || 5, s) * .55 + R(x, y, s + 1) * .45 - .5) * 2, 3) * amp);
    const cells = (s, n, kx, ky) => { const p = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) p.push([(i + .5 + (hash(i, j, s) - .5) * .75 + (j % 2) * .5) * 16 / n, (j + .5 + (hash(i, j, s + 1) - .5) * .6) * 16 / n, hash(i, j, s + 2)]);
      return (x, y) => { let a = 99, b = 99, o = null; for (const c of p) { const dx = mod(x - c[0] + 24, 16) - 8, dy = mod(y - c[1] + 24, 16) - 8, d = Math.hypot(dx * kx, dy * ky); if (d < a) { b = a; a = d; o = [dx, dy, c[2]]; } else if (d < b) b = d; } return [b - a, o]; }; };
    const grain = (x, y, s) => nz(x, y, 3, 16, s) * .6 + R(x, y, s + 5) * .4 - .5;
    const boards = (h, s) => (x, y) => { const b = y >> 2, r = y & 3, seam = [3, 11, 7, 14][b], d = mod(x - seam, 16);
      if (r === 3) return tone(h, -.36 - R(x, b, s) * .08, .12); if (d === 0) return tone(h, -.28, .2);
      if ((d === 2 || d === 14) && r === 1) return tone(h, -.22, .35); return tone(h, q(grain(x, y, s) * .5 + (hash(b, 3, s) - .5) * .16 + (r === 0 ? .09 : 0), 14), .62 + grain(x, y, s) * .3); };
    const over = (cap, under, s, lo, hi) => { const depth = x => lo + Math.floor(hash(x, 1, s) * (hi - lo + 1)); return (x, y) => { const d = depth(x); if (y < d) return cap(x, y); const c = under(x, y); return y === d ? [c[0] * .66, c[1] * .66, c[2] * .66, c[3] * .5] : c; }; };
    const bark = (h, s) => (x, y) => { const g = nz(x, y, 8, 3, s) * .7 + R(x, y >> 1, s + 1) * .3, v = g < .36 ? -.36 : g < .5 ? -.14 : g < .72 ? .04 : .2; return tone(h, v); };
    const rings = (wood, rind, s) => (x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return d > 7 ? bark(rind, s)(x, y) : tone(wood, (Math.floor(d + R(x, y, s) * .6) % 2 ? -.17 : .06) + (R(x, y, s + 1) - .5) * .08); };
    const leaves = (h, s, holes, amp) => (x, y) => { const n = nz(x, y, 6, 6, s) * .45 + R(x, y, s + 1) * .55; return n < holes ? tone(h, -.45, 0) : tone(h, q((n - holes) / (1 - holes) * 1.7 - .95, 4) * amp, 1); };
    const gem = (h, s) => (x, y) => { const d = Math.min(x, y, 15 - x, 15 - y), lt = x + y < 15; if (d === 0) return tone(h, -.42, .45); if (d === 1) return tone(h, lt ? .42 : -.2, lt ? 1 : .6); if (d === 5) return tone(h, lt ? -.25 : .35, lt ? .6 : 1); return tone(h, (R(x, y, s) - .5) * .22 + (d > 5 ? .16 : 0), .82); };
    const EMPTY = [0, 0, 0, 0];
    const art = (rows, pal, first) => (x, y) => { const c = (rows[y - first] || "")[x]; return pal[c] ? [...hex(pal[c]), 255] : EMPTY; };
    const blades = (dark, light, s, n) => { const m = new Map(); for (let i = 0; i < n; i++) { const x0 = 1 + hash(i, 0, s) * 14, h = 6 + hash(i, 1, s) * 9, lean = (hash(i, 2, s) - .5) * 6; for (let k = 0; k < h; k++) m.set(Math.round(x0 + lean * (k / h) * (k / h)) + 16 * (15 - k), [k / 14, hash(i, 3, s)]); }
      return (x, y) => { const b = m.get(x + 16 * y); if (!b) return EMPTY; const a = hex(dark), c = hex(light), k = q(Math.min(1, b[0] * .85 + b[1] * .3), 5); return [0, 1, 2].map(i => a[i] + (c[i] - a[i]) * k).concat(255); }; };

    const dirt = mottled(0x86654a, .24, 11, 6), grass = mottled(0x76a34a, .24, 3, 6), rack = (x, y) => { const n = nz(x, y, 6, 6, 80) * .6 + R(x, y, 81) * .4; return tone(0x6f2c2c, n < .34 ? -.4 : n < .5 ? -.1 : n < .7 ? .1 : .34); };
    const cob = cells(30, 3, 1, 1.15), brk = (h, s) => (x, y) => { const b = y >> 2, d = mod(x + (b & 1) * 4, 8); return (y & 3) === 3 || d === 7 ? tone(h, -.45, .1) : tone(h, ((y & 3) === 0 ? .16 : 0) + (hash(b, (x + (b & 1) * 4) >> 3, s) - .5) * .2 + (R(x, y, s) - .5) * .14, .7); };
    tile(grass); tile(over(grass, dirt, 5, 2, 5)); tile((x, y) => R(x, y, 15) > .955 ? tone(0x9a9086, .1) : dirt(x, y));
    tile((x, y) => { const n = nz(x, y, 3, 7, 20) * .62 + R(x, y, 21) * .38; return tone(0x858589, n < .33 ? -.24 : n < .5 ? -.07 : n < .72 ? .05 : .16); });
    tile(mottled(0xd9cb9f, .085, 25, 8));
    tile(bark(0x715a40, 40)); tile(rings(0xb1935c, 0x715a40, 42));
    tile(leaves(0x568a35, 50, .3, .42)); tile(leaves(0xeba9c4, 53, .24, .2));
    tile(boards(0xb0905c, 60));
    tile((x, y) => { const [e, o] = cob(x, y); return e < 1.25 ? tone(0x86868a, -.42, .08) : tone(0x8b8b8f, q((o[2] - .5) * .3 - (o[0] + o[1]) * .035 + (R(x, y, 33) - .5) * .16, 12), .8 - (o[0] + o[1]) * .03); });
    tile((x, y) => x === 0 || y === 0 || x === 15 || y === 15 || x === 7 || x === 8 || y === 7 || y === 8 ? [...tone(0x5b4430, (R(x, y, 62) - .5) * .2).slice(0, 3), 0] : [...tone(0xffd68a, ((x % 8) + (y % 8) < 6 ? .1 : -.06) + (R(x, y, 63) - .5) * .08).slice(0, 3), 235]);
    { const g = cells(66, 4, 1, 1); tile((x, y) => { const e = g(x, y), d = Math.min(x, y, 15 - x, 15 - y); return d === 0 ? [92, 58, 30, 70] : e[0] < 1 ? [182, 106, 42, 130] : [255, 196 + e[1][2] * 40, 104 + e[1][2] * 60, 255]; }); }
    tile((x, y) => { const c = gem(0xc4200f, 68)(x, y), dot = (x % 5 === 2) && (y % 5 === 2); return dot ? [255, 92, 60, 255] : c; });
    { const g = cells(69, 4, 1, 1); tile((x, y) => { const e = g(x, y), d = Math.min(x, y, 15 - x, 15 - y); return d === 0 ? tone(0x1c3f9c, -.3, .4) : R(x, y, 70) > .95 ? [190, 205, 255, 255] : tone(0x2450bf, q((e[1][2] - .5) * .7 - (e[0] < .8 ? .22 : 0), 6), .8); }); }
    tile(gem(0x1fbf58, 71));
    tile((x, y) => { const n = nz(x, y, 5, 5, 76) * .65 + R(x, y, 77) * .35; return tone(0x2b2140, n < .5 ? -.45 : n < .7 ? -.05 : n < .82 ? .4 : .95); });
    const snow = mottled(0xeef3fa, .035, 78, 5); tile(snow); tile(over(snow, dirt, 79, 3, 6)); tile(boards(0x674733, 64));
    tile(blades(0x3f6d28, 0x9cc45c, 90, 13));
    tile(art(["......RRR.......", ".....RRrRR......", ".....RrkrRR.....", ".....RRrRR......", "......RrR.......", ".......g........", ".......g.gg.....", "...gg..ggg......", "....gg.g........", ".....ggg........", ".......g........", ".......g........"], { R: 0xe2321f, r: 0xa81c14, k: 0x2a1712, g: 0x4d8a32 }, 4));
    tile(art(["......YYY.......", ".....YYyYY......", ".....YyyyY......", "......YYY.......", ".......g........", "....g..g........", "....gg.g..g.....", ".....ggg.gg.....", ".......ggg......", ".......g........"], { Y: 0xffe04a, y: 0xe9a51e, g: 0x4d8a32 }, 6));
    tile(art([".....B.B.B......", "......BbB.......", ".....BbwbB......", "......BbB.......", ".....B.g.B......", ".......g........", ".......g.g......", "...g...ggg......", "...ggg.g........", ".....ggg........", ".......g........", ".......g........"], { B: 0x5b7cf0, b: 0x3a52c4, w: 0xdfe8ff, g: 0x4d8a32 }, 4));
    tile((x, y) => { const s = [[2, 91], [7, 92], [12, 93]].find(k => x >= k[0] && x < k[0] + 2); if (s) { const node = mod(y + s[1] * 3, 5) === 0; return tone(0x8fbf62, node ? -.32 : x === s[0] ? .12 : -.08, 1); } return R(x, y, 94) > .93 && y < 13 ? tone(0x79ab4e, -.05, 1) : EMPTY; });
    tile((x, y) => { const a = x - 7.5, b = y - 7.5, d = Math.hypot(a, b); if (d > 7.3 || (b < 0 && Math.abs(a - .5) < -b * .34)) return EMPTY; return tone(0x3f8a3a, d > 6.3 ? -.25 : Math.abs(Math.atan2(a, b) * 2.6 % 1) < .22 ? .2 : (R(x, y, 95) - .5) * .16, 1); });
    // the Nether
    const nyl = mottled(0x7a2027, .36, 96, 6); tile(nyl); tile(over(nyl, rack, 97, 3, 6)); tile(rack);
    tile((x, y) => { const n = nz(x, y, 4, 6, 100) * .6 + R(x, y, 101) * .4; return tone(0x3a3238, n < .35 ? -.4 : n < .6 ? -.05 : .28); });
    { const g = cells(103, 3, 1, 1.3); tile((x, y) => { const e = g(x, y); return e[1][2] > .55 && Math.hypot(e[1][0], e[1][1]) < 1.8 ? tone(0x55413a, -.5, .1) : tone(0x5e4a40, q((R(x, y, 104) - .5) * .5, 5)); }); }
    tile((x, y) => { const v = nz(x, y, 6, 2, 106); return v > .80 && R(x, y, 109) > .25 ? [190, 48, 62, 200] : bark(0x5e2340, 107)(x, y); }); tile(rings(0x7d3a56, 0x5e2340, 108));
    tile(leaves(0x188a80, 110, .02, .42)); tile(leaves(0x84121a, 112, .02, .45)); tile(boards(0x74324a, 114)); tile(brk(0x3b1c22, 116));
    tile(blades(0x4a0f16, 0xa8323a, 118, 10));
    tile(art(["......CCCC......", "....CCCoCCCC....", "...CCoCCCCoCC...", "...CC.CwwC.CC...", "......wwww......", ".......ww.......", ".......ww.......", ".......ww......."], { C: 0xb3202a, o: 0xffa03c, w: 0xe2b3a0 }, 8));
    const out = new Uint8Array(L.length * 1024); L.forEach((d, i) => out.set(d, i * 1024)); return { tex: out, layers: L.length };
  }

  const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
  // ---------------------------------------------------------------- pass 1: the world, one jittered ray per pixel
  const FS = `
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2DArray;
uniform sampler3D uVox, uLit; uniform sampler2DArray uTex; uniform highp sampler2D uNoise; uniform vec2 uRes, uJ; uniform float uT, uAsp, uPix, uFrame;
uniform vec3 uPos, uR, uU, uF, uSun, uSunC, uZen, uHor;
uniform float uStar, uAur, uLamp, uNeth, uFog, uExp, uCloud, uFov;
out vec4 o;
const float WL = 13.; const vec3 DIM = vec3(128., 48., 128.);
// texture layer of every block: side, top, and the same in the Nether
const int SIDE[26] = int[26](0,1,2,3,4,5,7,8,9,10,0,11,12,13,14,15,16,0,18,19,20,21,22,23,24,25);
const int TOP[26] = int[26](0,0,2,3,4,6,7,8,9,10,0,11,12,13,14,15,16,0,17,19,20,21,22,23,24,25);
const int NSIDE[26] = int[26](0,27,28,29,30,31,33,34,35,36,0,11,12,13,14,15,16,0,29,36,37,38,37,38,37,25);
const int NTOP[26] = int[26](0,26,28,29,30,32,33,34,35,36,0,11,12,13,14,15,16,0,29,36,37,38,37,38,37,25);
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float h31(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float ign(float k){ vec2 p = gl_FragCoord.xy + 5.588238 * (mod(uFrame, 64.) + k * 17.); return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return textureLod(uNoise, (i + f + .5) / 256., 0.).r; }
float N(ivec2 i){ return texelFetch(uNoise, i & 255, 0).r; }
float wave(vec2 p){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(N(i), N(i + ivec2(1, 0)), f.x), mix(N(i + ivec2(0, 1)), N(i + ivec2(1, 1)), f.x), f.y); } // same noise, exact enough for slopes
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a * vn(p); p = p * 2.03 + 17.; a *= .5; } return s; }
int vox(ivec3 c){ if (c.y < 0) return 3; if (c.y > 47) return 0; return int(texelFetch(uVox, ivec3(c.x & 127, c.y, c.z & 127), 0).r * 255. + .5); }
vec2 face(vec3 l, vec3 n){ return abs(n.y) > .5 ? l.xz : abs(n.x) > .5 ? l.zy : l.xy; }
int layerOf(int id, bool top, bool neth){ return neth ? (top ? NTOP[id] : NSIDE[id]) : (top ? TOP[id] : SIDE[id]); }
bool solidTexel(int id, vec2 f){ return texelFetch(uTex, ivec3(clamp(ivec2(f * 16.), 0, 15), layerOf(id, false, uNeth > .5)), 0).a > .5; }

// Walks the voxels. The green channel of uVox holds how far the nearest block is, so empty air is crossed in leaps.
// cut: leaves have holes and plants are thin. wet: look through water.
bool march(vec3 ro, vec3 rd, int n, float far, bool cut, bool wet, out float t, out vec3 nor, out int id, out ivec3 cell){
  t = 0.; nor = vec3(0, 1, 0); id = 0; float t0 = 0.;
  if (ro.y > 47.9){ if (rd.y >= 0.) { cell = ivec3(0); return false; } t0 = (47.9 - ro.y) / rd.y; ro += rd * t0; }
  rd += vec3(lessThan(abs(rd), vec3(1e-5))) * 1e-5;
  cell = ivec3(floor(ro)); vec3 inv = 1. / rd; ivec3 up = ivec3(step(vec3(0.), rd) + .5), st = up * 2 - 1; int r = 0;
  for (int i = 0; i < n; i++){
    vec3 e = (vec3(cell + up * (r + 1) - (1 - up) * r) - ro) * inv; ivec3 lo = cell - r, hi = cell + r; vec3 m;
    if (e.x < e.y && e.x < e.z){ t = e.x; m = vec3(1, 0, 0); } else if (e.y < e.z){ t = e.y; m = vec3(0, 1, 0); } else { t = e.z; m = vec3(0, 0, 1); }
    ivec3 im = ivec3(m), nx = clamp(ivec3(floor(ro + rd * t)), lo, hi); cell = nx * (1 - im) + (cell + st * (r + 1)) * im;
    if (t + t0 > far || (cell.y > 47 && st.y > 0)) return false;
    if (cell.y > 47){ r = 0; continue; }
    if (cell.y < 0){ id = 3; t += t0; nor = -vec3(st) * m; return true; }
    vec2 v = texelFetch(uVox, ivec3(cell.x & 127, cell.y, cell.z & 127), 0).rg * 255. + .5; id = int(v.x); r = max(int(v.y) - 1, 0);
    if (id == 0) continue;
    r = 0;
    if (id == 10 && wet) continue;
    if (id > 19){
      if (!cut || t > 60.) continue;
      vec3 l = ro - vec3(cell); float best = 1e9; vec3 bn = vec3(0);
      if (id == 25){ if (uNeth > .5) continue; float s = (.04 - l.y) * inv.y; vec3 h = l + rd * s; if (s > 0. && h.x > 0. && h.z > 0. && h.x < 1. && h.z < 1. && solidTexel(id, h.xz)){ best = s; bn = vec3(0, 1, 0); } }
      else {
        float a = (l.z - l.x) / (rd.x - rd.z + 1e-6), b = (1. - l.x - l.z) / (rd.x + rd.z + 1e-6); vec3 h = l + rd * a;
        if (a > 0. && h.x > 0. && h.x < 1. && h.y > 0. && h.y < 1. && solidTexel(id, h.xy)){ best = a; bn = vec3(.7, 0, -.7); }
        h = l + rd * b; if (b > 0. && b < best && h.x > 0. && h.x < 1. && h.y > 0. && h.y < 1. && solidTexel(id, h.xy)){ best = b; bn = vec3(.7, 0, .7); }
      }
      if (best < 1e8){ t = best + t0; nor = bn; return true; }
      continue;
    }
    if (cut && (id == 6 || id == 7) && t < 56.){ if (!solidTexel(id, face(clamp(ro + rd * t - vec3(cell), 0., .9999), m))) continue; }
    t += t0; nor = -vec3(st) * m; return true;
  }
  return false;
}
vec3 haze(vec3 rd){
  float s = max(dot(rd, uSun), 0.);
  vec3 c = uHor + uSunC * (pow(s, 5.) * .08 + pow(s, 24.) * .13);
  float n = .82 + .36 * vn(vec2(atan(rd.x, rd.z) * 3., rd.y * 7. - uT * .05));
  return mix(c, vec3(.085, .014, .010) * n, uNeth);
}
vec3 sky(vec3 rd, bool full){
  float h = max(rd.y, 0.), s = max(dot(rd, uSun), 0.);
  vec3 c = mix(uHor, uZen, 1. - exp(-h * 3.4)) + uSunC * (pow(s, 5.) * .10 + pow(s, 24.) * .16) * exp(-h * 1.2);
  if (full){
    vec3 a = normalize(cross(uSun, vec3(0, 1, 0))), b = cross(a, uSun);
    vec2 q = vec2(dot(rd, a), dot(rd, b)) / max(dot(rd, uSun), .001);
    float d = max(abs(q.x), abs(q.y));
    if (dot(rd, uSun) > 0.){
      vec2 px = floor((q / .046 * .5 + .5) * 8.); float crater = mix(1., .62 + .38 * step(.34, h21(px + 3.)), smoothstep(.3, .9, uStar)); // the moon has a face, the sun does not
      c += uSunC * (step(d, .046) * 5. * crater + .05 / (d * d * 60. + .06) * .22);
    }
    if (uStar > .01 && rd.y > 0.){
      vec3 g = rd * 190.; vec3 i = floor(g); float r = h31(i); float f = length(fract(g) - .5);
      c += uStar * step(.984, r) * smoothstep(.40, .0, f) * (1.6 + sin(uT * 1.5 + r * 900.)) * mix(vec3(.6, .75, 1.3), vec3(1.3, .9, .6), fract(r * 77.)) * smoothstep(0., .2, rd.y);
      vec3 mw = normalize(vec3(.75, .25, -.6)); float band = exp(-pow(dot(rd, mw) * 3.4, 2.)); // a faint milky way
      c += uStar * band * vec3(.020, .021, .036) * (.4 + 1.6 * fbm(rd.xz * 5. + rd.y * 3.)) * smoothstep(0., .3, rd.y);
    }
    if (uAur > .01 && rd.y > .03){
      vec3 au = vec3(0); float jit = ign(3.);
      for (int i = 0; i < 14; i++){
        float fi = float(i) + jit, k = (1.1 + fi * .07) / (rd.y + .22); vec2 p = rd.xz * k * 1.5; p.x += .35 * sin(p.y * 1.3 + uT * .06);
        float v = vn(vec2(p.x * 2.6 + uT * .05, p.y * .35)); v = pow(smoothstep(.45, .95, v), 2.) * (.7 + .6 * vn(vec2(p.x * 16. + uT * .3, p.y * 2.)));
        au += v * mix(vec3(.08, 1., .42), vec3(.45, .2, 1.), fi / 13.) * exp(-fi * .12);
      }
      c += au * .23 * uAur * smoothstep(.03, .22, rd.y) * smoothstep(.95, .4, rd.y);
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
vec3 glow(int i){
  if (i == 11) return vec3(1., .50, .16) * 1.25; if (i == 12) return vec3(1., .52, .18) * 2.1; if (i == 13) return vec3(1.2, .035, .015) * 1.25;
  if (i == 14) return vec3(.03, .10, 1.3) * 1.15; if (i == 15) return vec3(.02, .95, .12) * 1.05; if (i == 17) return vec3(.26, .03, .95) * 1.1; return vec3(0);
}
vec3 lava(vec2 p){ vec2 q = floor(p * 16.) / 16.; float n = fbm(q * .55 + vec2(uT * .05, uT * .03)) + (h21(floor(p * 16.)) - .5) * .13; n = floor(n * 14.) / 14.; return mix(mix(vec3(.16, .010, .003), vec3(1.1, .13, .012), smoothstep(.30, .52, n)), vec3(2.5, .74, .09), smoothstep(.50, .82, n)); }
// pixel art sampling: crisp texels up close, smooth mip levels far away
vec4 pixel(int l, vec2 f, float w, float lod){ vec2 x = f * 16., s = floor(x + .5); x = s + clamp((x - s) / clamp(w, .02, 1.), -.5, .5); return textureLod(uTex, vec3(x / 16., float(l)), lod); }
float occ(ivec3 c){ int v = vox(c); return v == 0 || v == 10 || v > 19 ? 0. : v == 6 || v == 7 ? .6 : 1.; }
float corner(float a, float b, float c){ return (a + b + max(c, a * b)) / 3.; }
float ambient(vec3 p, vec3 n, ivec3 cell){
  ivec3 iu = ivec3(abs(n.yzx)), iv = ivec3(abs(n.zxy)), c = cell + ivec3(n); vec3 l = clamp(p - vec3(cell), 0., 1.); vec2 f = vec2(dot(l, vec3(iu)), dot(l, vec3(iv)));
  float a = occ(c - iu), b = occ(c + iu), d = occ(c - iv), e = occ(c + iv);
  return mix(mix(corner(a, d, occ(c - iu - iv)), corner(b, d, occ(c + iu - iv)), f.x), mix(corner(a, e, occ(c - iu + iv)), corner(b, e, occ(c + iu + iv)), f.x), f.y);
}
vec3 sunRay(){ float a = ign(1.) * 6.2832, r = sqrt(ign(2.)) * .012; vec3 u = normalize(cross(uSun, vec3(.01, 1, .02))); return normalize(uSun + (u * cos(a) + cross(u, uSun) * sin(a)) * r); }

// light that needs the sun goes to 'sun'; it is multiplied by the shadow afterwards
vec3 shade(vec3 p, vec3 rd, vec3 n, int id, ivec3 cell, float t, bool first, out vec3 sun){
  sun = vec3(0);
  bool plant = id > 19, top = abs(n.y) > .5, light = id > 10 && id < 16; vec3 l = clamp(p - vec3(cell), 0., .9999);
  vec2 f = plant && id != 25 ? l.xy : face(l, n);
  float w = t * uPix * 16., lod = max(log2(w / max(plant ? 1. : abs(dot(rd, n)), .2)) - .6, 0.);
  if (top && (id < 5 || id == 18)){ float r = h31(vec3(cell)); if (r > .5) f = f.yx; if (fract(r * 7.) > .5) f.x = .9999 - f.x; if (fract(r * 13.) > .5) f.y = .9999 - f.y; } // turned at random, so the pattern does not repeat
  int la = id == 1 && n.y < -.5 ? 2 : layerOf(id, top, false), lb = layerOf(id, top, true); vec4 s;
  if (plant){ s = texelFetch(uTex, ivec3(clamp(ivec2(f * 16.), 0, 15), uNeth > .5 ? lb : la), 0); lod = 0.; }
  else { s = uNeth < .99 ? pixel(la, f, w, lod) : vec4(0); if (uNeth > .01) s = mix(s, pixel(lb, f, w, lod), uNeth); }
  vec3 a = s.rgb;
  if ((id == 1 || id == 6 || id == 20) && a.g > a.r) a *= mix(vec3(1), mix(vec3(1.22, 1.02, .72), vec3(.80, .98, .98), smoothstep(.25, .75, vn(p.xz * .06))), 1. - uNeth);
  a *= .93 + .14 * h31(vec3(cell) + 7.);
  // relief: every texel leans by the height of its neighbours
  vec3 nn = n;
  if (!plant && !light && id != 17 && id != 6 && id != 7 && w < .9){
    ivec2 c = ivec2(f * 16.); int q = uNeth > .5 ? lb : la;
    #define HT(x, y) texelFetch(uTex, ivec3(clamp(c + ivec2(x, y), 0, 15), q), 0).a
    vec2 g = vec2(HT(-1, 0) - HT(1, 0), HT(0, -1) - HT(0, 1)) * 1.1 * (1. - smoothstep(.35, .9, w));
    nn = normalize(n + (top ? vec3(g.x, 0, g.y) : abs(n.x) > .5 ? vec3(0, g.y, g.x) : vec3(g.x, g.y, 0)));
  }
  vec4 lv = texture(uLit, (plant ? vec3(cell) + vec3(.5, .8, .5) : p + n * .5) / DIM);
  float nl = plant ? .34 + .22 * uSun.y : dot(n, uSun) > 0. ? max(dot(nn, uSun), 0.) : 0., day = 1. - uNeth;
  float ao = first && !plant ? ambient(p, n, cell) : plant ? .5 * (1. - l.y) : .25;
  vec3 up = plant ? vec3(0, 1, 0) : nn, amb = (mix(uHor, uZen, .5 + .5 * up.y) * .78 + uSunC * .05 * (.6 + .4 * max(-up.y, 0.))) * (1. - .72 * ao);
  vec3 S = uSunC * nl * day, L = mix(amb * (.10 + .90 * lv.a * lv.a), vec3(.30, .13, .11) * (.3 + .7 * lv.a) * (1. - .7 * ao), uNeth);
  L += uNeth * vec3(1.7, .50, .12) * exp(-max(p.y - WL, 0.) * .17) * (.42 - .36 * up.y) * (1. - .5 * ao);
  L += lv.rgb * lv.rgb * uLamp * 5.5 * (1. - .6 * ao);
  if (id == 6 || id == 7 || plant) { vec3 g = uSunC * pow(max(dot(rd, uSun), 0.), 3.) * day; L += g * .07; S += g * (plant ? .16 : .26); } // light through the leaves
  if (id == 17){ vec2 q = floor(f * 16.) / 16. + vec2(cell.x, cell.y); float v = vn(q * 1.6 + vec2(sin(uT * .4 + q.y), uT * .35)), z = vn(q * 3.1 - vec2(uT * .25, uT * .5)); return glow(17) * (.35 + 1.5 * v * v + .9 * smoothstep(.62, .9, z)) / max(uExp, .75); }
  if (light) { sun = a * S * .3; return a * L * .30 + a * glow(id) * (.45 + .4 * uLamp) * 2.1 * s.a * s.a / max(uExp, .75); }
  if (id == 5) a += uNeth * vec3(.22, .012, .018) * step(.75, s.a) * step(a.g * 3., a.r);
  vec3 c = a * L; sun = a * S;
  if (id == 16 || id == 18){ float fr = pow(1. - max(dot(-rd, nn), 0.), 4.); c += mix(uHor, uZen, .4) * fr * .35 * day; sun += uSunC * pow(max(dot(reflect(rd, nn), uSun), 0.), 40.) * .5 * day; }
  return c;
}
vec3 fog(vec3 c, vec3 rd, float t){ float f = 1. - exp(-pow(t * uFog, 1.7)); return mix(c, haze(rd), clamp(f, 0., 1.)); }
// One loop follows every kind of ray (camera, shadow or reflection, refraction, light shaft): the walk and the
// shading appear once in the program, which makes it several times faster to compile.
void main(){
  vec2 q = ((gl_FragCoord.xy + uJ) / uRes * 2. - 1.) * vec2(uAsp, 1.);
  vec3 rd = normalize(uF * uFov + uR * q.x + uU * q.y), col = vec3(0), sunny = vec3(0), p0 = vec3(0), wn = vec3(0, 1, 0), mirror = vec3(0), bed = vec3(0), seen = vec3(0); float dist = 9000., bedT = -1.; bool water = false, side = false;
  for (int k = 0; k < RAYS; k++){
    vec3 a = uPos, d = rd; float far = 150., from = 0.; int n = STEPS; bool cut = true, wet = false, go = true;
    if (k == 1){
      if (water){ a = p0 + vec3(0, .02, 0); d = reflect(rd, wn); d.y = abs(d.y) + .004; d = normalize(d); n = 48; far = 80.; cut = false; from = dist; go = uNeth < .98; }
      else { a = p0; d = sunRay(); n = SHADOW; far = 60.; wet = true; go = sunny.r + sunny.g + sunny.b > .002; }
    } else if (k == 2){ a = p0 - vec3(0, .01, 0); d = refract(rd, wn, .75); n = 18; far = 14.; cut = false; wet = true; from = dist; go = water && dist < 60. && uNeth < .98; }
    else if (k == 3){ float m = min(dist, 70.); a = uPos + rd * m * ign(4.); d = uSun; n = SHADOW; far = 60.; wet = true; go = uNeth < .9 && uSunC.r > .5; } // a random point along the view, averaged over many frames
    if (go){
      float t; vec3 no; int id; ivec3 cell; bool hit = a.y < 47.9 || d.y < 0. ? march(a, d, n, far, cut, wet, t, no, id, cell) : false;
      if (k == 1 && !water){ if (!hit) seen = sunny; }
      else if (k == 3){ if (!hit) col += uSunC * min(dist, 70.) * (.00012 + .0020 * pow(max(dot(rd, uSun), 0.), 6.)) * (1. - uNeth) * exp(-dist * .004); }
      else if (hit && id == 10 && k == 0){
        dist = t; p0 = a + d * t; side = no.y < .5; water = !side;
        if (water){
          float fade = exp(-t * .028), e = .1; vec2 w = p0.xz * 1.3;
          vec3 h = vec3(0);
          for (int i = 0; i < 3; i++){ vec2 v = w + vec2(i == 1 ? e : 0., i == 2 ? e : 0.); h[i] = wave(v + uT * .55) + .5 * wave(v * 2.3 - uT * .7) + .22 * wave(v * 5.1 + uT * vec2(.9, -.6)); }
          wn = normalize(vec3((h.x - h.y) * .62 * fade, 1., (h.x - h.z) * .62 * fade));
        }
      }
      else {
        vec3 c, s = vec3(0);
        if (hit){
          vec3 p = a + d * t; c = shade(p, d, no, id, cell, from + t, k == 0, s);
          if (k == 0){ dist = t; p0 = p + (id > 19 ? vec3(0) : no * .012); sunny = s; }
          else { c += s * smoothstep(.3, .9, texture(uLit, (p + no * .5) / DIM).a);
            if (k == 2){ float ca = vn(p.xz * 2.2 + uT * .5) - vn(p.xz * 2.2 + 9. - uT * .45); c *= 1. + 1.3 * pow(1. - min(abs(ca) * 2.2, 1.), 5.) * smoothstep(.0, .5, uSun.y) * (1. - uStar); bedT = t; } }
        } else if (k != 2) c = sky(d, k == 0);
        if (k == 0) col = c; else if (k == 1) mirror = hit ? fog(c, d, t) : c; else bed = c;
      }
    }
    // the surface is complete once its shadow or its reflections are known
    if (k == RAYS_SURFACE){
      if (water){
        vec3 lv = texture(uLit, (p0 + vec3(0, .5, 0)) / DIM).rgb, deep = vec3(.010, .085, .105) * (uHor + uZen + uSunC * max(uSun.y, .05) * .5) + lv * lv * uLamp * .5;
        if (bedT >= 0.){ vec3 ab = exp(-(bedT + .3) * vec3(.46, .15, .12)); deep = deep * (1. - ab) + bed * ab * .85; }
        vec3 rr = reflect(rd, wn); mirror += uSunC * pow(max(dot(normalize(vec3(rr.x, abs(rr.y) + .004, rr.z)), uSun), 0.), 420.) * 7. * (1. - uNeth);
        col = mix(deep, mirror, .025 + .975 * pow(1. - max(dot(-rd, wn), 0.), 5.)); if (uNeth > .01) col = mix(col, lava(p0.xz) * 1.15, uNeth);
      } else if (side) col = mix(vec3(.02, .1, .14) * uHor, lava(p0.xy), uNeth);
      else col += seen;
      if (dist < 8999.) col = fog(col, rd, dist);
    }
  }
  if (water) dist = -dist; // negative distance: moving surface
  col = min(max(col, 0.) * uExp, 24.);
  #ifdef DIRECT
  col = (col * (2.51 * col + .03)) / (col * (2.43 * col + .59) + .14); o = vec4(pow(clamp(col, 0., 1.), vec3(1. / 2.2)), 1.);
  #else
  o = vec4(col / (1. + max(col.r, max(col.g, col.b))), dist);
  #endif
}`;
  // ---------------------------------------------------------------- pass 2: gather the frames into a sharp image at screen size
  const RESOLVE = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uCur, uHist; uniform vec2 uS, uO, uJ; uniform vec3 uR, uU, uF, uPR, uPU, uPF, uOff; uniform float uFov, uAsp, uBlend; out vec4 o;
vec3 hist(vec2 uv){ // Catmull-Rom, keeps texels crisp while the camera moves
  vec2 p = uv * uO, c = floor(p - .5) + .5, f = p - c, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2, a = (c - 1.) / uO, b = (c + w2 / w12) / uO, d = (c + 2.) / uO;
  vec4 s = vec4(textureLod(uHist, vec2(b.x, a.y), 0.).rgb, 1.) * w12.x * w0.y + vec4(textureLod(uHist, vec2(a.x, b.y), 0.).rgb, 1.) * w0.x * w12.y + vec4(textureLod(uHist, b, 0.).rgb, 1.) * w12.x * w12.y + vec4(textureLod(uHist, vec2(d.x, b.y), 0.).rgb, 1.) * w3.x * w12.y + vec4(textureLod(uHist, vec2(b.x, d.y), 0.).rgb, 1.) * w12.x * w3.y;
  return max(s.rgb / s.a, 0.);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uO, sp = uv * uS; ivec2 b = ivec2(floor(sp - uJ)), top = ivec2(uS) - 1;
  vec3 sum = vec3(0), m1 = vec3(0), m2 = vec3(0); float ws = 0., conf = 0., near = 1e9; bool wet = false;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){
    ivec2 i = b + ivec2(x, y); vec4 s = texelFetch(uCur, clamp(i, ivec2(0), top), 0); vec2 d = vec2(i) + .5 + uJ - sp; float w = exp(-dot(d, d) * 2.8);
    sum += s.rgb * w; ws += w; m1 += s.rgb; m2 += s.rgb * s.rgb; if (x == 0 && y == 0) conf = w; if (abs(s.a) < near){ near = abs(s.a); wet = s.a < 0.; }
  }
  vec3 cur = sum / ws; m1 /= 9.; vec3 sd = sqrt(max(m2 / 9. - m1 * m1, 0.));
  vec2 q = (uv * 2. - 1.) * vec2(uAsp, 1.); vec3 d = normalize(uF * uFov + uR * q.x + uU * q.y) * near + uOff;
  float z = dot(d, uPF); vec2 pv = vec2(dot(d, uPR), dot(d, uPU)) / max(z, .001) * uFov / vec2(uAsp, 1.) * .5 + .5;
  float a = uBlend; vec3 h = cur;
  if (a < 0.){ a = mix(.045, .11, conf) * (wet ? 1.7 : 1.); if (z <= 0. || any(lessThan(pv, vec2(0))) || any(greaterThan(pv, vec2(1)))) a = 1.; else h = clamp(hist(pv), m1 - sd * 1.4, m1 + sd * 1.4); }
  else if (a < 1.) h = textureLod(uHist, uv, 0.).rgb;
  o = vec4(mix(h, cur, a), 1.);
}`;
  // ---------------------------------------------------------------- pass 3: glow, sharpening, film curve
  const SHOW = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uImg; uniform vec2 uO; uniform float uT, uGlow; out vec4 o;
vec3 lin(vec3 c){ return c / max(1. - max(c.r, max(c.g, c.b)), .03); }
vec3 soft(vec2 uv, float l){ vec2 e = exp2(l) / uO * .75; return (textureLod(uImg, uv + e, l).rgb + textureLod(uImg, uv - e, l).rgb + textureLod(uImg, uv + vec2(e.x, -e.y), l).rgb + textureLod(uImg, uv + vec2(-e.x, e.y), l).rgb) * .25; }
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), m = ivec2(uO) - 1; vec2 uv = gl_FragCoord.xy / uO;
  #define P(x, y) texelFetch(uImg, clamp(p + ivec2(x, y), ivec2(0), m), 0).rgb
  vec3 c = P(0, 0), n = P(0, 1), s = P(0, -1), e = P(1, 0), w = P(-1, 0), lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w)));
  c = clamp(c + (c * 4. - n - s - e - w) * .16, lo, hi);
  vec3 col = lin(c), b = lin(soft(uv, 2.)) * .30 + lin(soft(uv, 3.5)) * .30 + lin(soft(uv, 5.)) * .25 + lin(soft(uv, 6.)) * .15;
  col = mix(col, b, uGlow) + max(b - .75, 0.) * uGlow * .9;
  col = (col * (2.51 * col + .03)) / (col * (2.43 * col + .59) + .14); col = pow(clamp(col, 0., 1.), vec3(1. / 2.2));
  o = vec4(col + (fract(52.9829189 * fract(dot(gl_FragCoord.xy + fract(uT) * 61., vec2(.06711056, .00583715)))) - .5) / 200., 1.);
}`;

  // ---------------------------------------------------------------- times of day (linear light)
  // el/az: sun or moon height and heading in degrees (az 0 = straight down the river)
  const ENV = {
    dawn:   { el: 9,  az: 17,  sun: [6.2, 2.7, 1.0],  zen: [.13, .20, .44], hor: [.80, .42, .30], star: 0,  aur: 0,  lamp: .55, neth: 0, fog: .0092, exp: .74, cloud: 1 },
    noon:   { el: 52, az: 38,  sun: [3.7, 3.4, 2.9],  zen: [.09, .24, .66], hor: [.50, .68, .90], star: 0,  aur: 0,  lamp: .15, neth: 0, fog: .0068, exp: .78, cloud: 1 },
    late:   { el: 24, az: -34, sun: [4.8, 3.3, 1.9],  zen: [.11, .23, .56], hor: [.68, .58, .52], star: 0,  aur: 0,  lamp: .3,  neth: 0, fog: .0076, exp: .78, cloud: 1 },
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
    const coarse = matchMedia("(pointer: coarse)").matches, half = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    const par = gl.getExtension("KHR_parallel_shader_compile"), clockExt = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const program = src => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, src)); gl.bindAttribLocation(p, 0, "p"); gl.linkProgram(p); return { p, u: new Proxy({}, { get: (o, k) => o[k] !== undefined ? o[k] : (o[k] = gl.getUniformLocation(p, k)) }) }; };
    const scene = program("#version 300 es\n#define STEPS " + (coarse ? 90 : 130) + "\n#define SHADOW " + (coarse ? 26 : 40) + (coarse ? "\n#define RAYS 2\n#define RAYS_SURFACE 1" : "\n#define RAYS 4\n#define RAYS_SURFACE 2") + (half ? "" : "\n#define DIRECT") + FS), resolve = half && program(RESOLVE), show = half && program(SHOW);
    let cur = copy(ENV[opts.env] || ENV.dawn), target = ENV[opts.env] || ENV.dawn, ready = false, moving = !opts.still, dead = false, weak = false;
    let quality = 1, ceiling = 9, calm = 0, last = 0, clock = opts.clock || 0, travel = 0, travelTo = 0, slow = 0, count = 0, warm = 0, raf = 0, n = 0, settle = 0, step = 0, fresh = true, prev = null;
    let W = 2, H = 2, w = 2, h = 2, cam = null, flip = 0, gpu = 0, query = null; const T = {}, F = {};

    // W x H: the image on screen. w x h: the rays really traced; the frames are combined into the bigger image
    function target2D(k, x, y, mips) {
      if (T[k]) gl.deleteTexture(T[k]); T[k] = gl.createTexture(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, T[k]);
      gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(x, y))) + 1 : 1, gl.RGBA16F, x, y);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mips ? gl.LINEAR : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      F[k] = F[k] || gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, F[k]); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, T[k], 0);
    }
    function size() {
      const cw = canvas.clientWidth || innerWidth, ch = canvas.clientHeight || innerHeight, s = Math.min(devicePixelRatio || 1, coarse ? 1.6 : 1.5, Math.sqrt((coarse ? 9e5 : 3.2e6) / (cw * ch)));
      const budget = (coarse ? 260000 : 700000) * quality; let X = Math.max(2, Math.round(cw * s)), Y = Math.max(2, Math.round(ch * s)); const k = Math.min(1, Math.sqrt(budget / (X * Y))), x = Math.max(2, Math.round(X * k)), y = Math.max(2, Math.round(Y * k));
      if (!half) { X = x; Y = y; }
      const big = X !== W || Y !== H, small = x !== w || y !== h; W = X; H = Y; w = x; h = y;
      if (big) { canvas.width = W; canvas.height = H; if (half) { target2D("a", W, H, true); target2D("b", W, H, true); } fresh = true; }
      if (half && (small || !T.s)) target2D("s", w, h, false);
      return big || small;
    }
    function start(d) {
      if (par && !gl.getProgramParameter(scene.p, par.COMPLETION_STATUS_KHR)) { setTimeout(() => start(d), 30); return; } // compiling must not freeze the page
      for (const g of [scene, resolve, show]) if (g && !gl.getProgramParameter(g.p, gl.LINK_STATUS)) { console.warn("world:", gl.getProgramInfoLog(g.p)); dead = true; opts.fail && opts.fail(); return; }
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      const vol = (unit, inner, fmt, data, filter) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_3D, gl.createTexture()); gl.texImage3D(gl.TEXTURE_3D, 0, inner, 128, 48, 128, 0, fmt, gl.UNSIGNED_BYTE, data);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, filter); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.REPEAT); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
      vol(0, gl.RG8, gl.RG, d.vox, gl.NEAREST); vol(1, gl.RGBA8, gl.RGBA, d.light, gl.LINEAR);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture()); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.SRGB8_ALPHA8, 16, 16, d.layers, 0, gl.RGBA, gl.UNSIGNED_BYTE, d.tex); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const grain = new Uint8Array(65536); let seed = 7; for (let i = 0; i < 65536; i++) { seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9 | 0; grain[i] = (Math.imul(seed ^ (seed >>> 13), 3266489917) >>> 24); }
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, grain); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.useProgram(scene.p); gl.uniform1i(scene.u.uNoise, 3); gl.uniform1i(scene.u.uVox, 0); gl.uniform1i(scene.u.uLit, 1); gl.uniform1i(scene.u.uTex, 2);
      if (half) { gl.useProgram(resolve.p); gl.uniform1i(resolve.u.uCur, 5); gl.uniform1i(resolve.u.uHist, 6); gl.useProgram(show.p); gl.uniform1i(show.u.uImg, 6); }
      ready = true; size(); if (moving) draw(); else hold(); opts.ready && opts.ready(); kick();
    }
    const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
    // blend: -1 while moving; 1/n to average the frames of a still picture
    function draw(blend) {
      const z = 118 + clock * .9 + travel, river = q => 64 + 9 * Math.sin(q / 128 * Math.PI * 2);
      const pos = [river(z) + Math.sin(clock * .07) * 1.6, 20.5 + Math.sin(clock * .11) * .7, z], look = [river(z + 34), 21.2, z + 34];
      const f = norm([look[0] - pos[0], look[1] - pos[1], look[2] - pos[2]]), r = norm(cross([0, 1, 0], f)), u = cross(f, r), fov = W < H ? 1.75 : 1.45, asp = W / H;
      const el = cur.el * Math.PI / 180, az = cur.az * Math.PI / 180 + Math.atan2(f[0], f[2]), J = half ? [halton(n % 32 + 1, 2) - .5, halton(n % 32 + 1, 3) - .5] : [0, 0];
      const timing = clockExt && !query && n % 12 === 0; if (timing) { query = gl.createQuery(); gl.beginQuery(clockExt.TIME_ELAPSED_EXT, query); }
      let U = scene.u; gl.useProgram(scene.p); gl.bindFramebuffer(gl.FRAMEBUFFER, half ? F.s : null); gl.viewport(0, 0, w, h);
      gl.uniform2f(U.uRes, w, h); gl.uniform2fv(U.uJ, J); gl.uniform1f(U.uAsp, asp); gl.uniform1f(U.uPix, 2 / (H * fov)); gl.uniform1f(U.uFrame, half ? n : 0); gl.uniform1f(U.uT, clock); gl.uniform3fv(U.uPos, [((pos[0] % 128) + 128) % 128, pos[1], ((pos[2] % 128) + 128) % 128]);
      gl.uniform3fv(U.uR, r); gl.uniform3fv(U.uU, u); gl.uniform3fv(U.uF, f); gl.uniform1f(U.uFov, fov);
      gl.uniform3f(U.uSun, Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
      gl.uniform3fv(U.uSunC, cur.sun); gl.uniform3fv(U.uZen, cur.zen); gl.uniform3fv(U.uHor, cur.hor);
      gl.uniform1f(U.uStar, cur.star); gl.uniform1f(U.uAur, cur.aur); gl.uniform1f(U.uLamp, cur.lamp); gl.uniform1f(U.uNeth, cur.neth); gl.uniform1f(U.uFog, cur.fog); gl.uniform1f(U.uExp, cur.exp); gl.uniform1f(U.uCloud, cur.cloud);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (half) {
        const from = flip ? "a" : "b", to = flip ? "b" : "a", p = prev || { pos, r, u, f }; flip ^= 1;
        U = resolve.u; gl.useProgram(resolve.p); gl.bindFramebuffer(gl.FRAMEBUFFER, F[to]); gl.viewport(0, 0, W, H);
        gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, T.s); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, T[from]);
        gl.uniform2f(U.uS, w, h); gl.uniform2f(U.uO, W, H); gl.uniform2fv(U.uJ, J); gl.uniform3fv(U.uR, r); gl.uniform3fv(U.uU, u); gl.uniform3fv(U.uF, f); gl.uniform3fv(U.uPR, p.r); gl.uniform3fv(U.uPU, p.u); gl.uniform3fv(U.uPF, p.f);
        gl.uniform3f(U.uOff, pos[0] - p.pos[0], pos[1] - p.pos[1], pos[2] - p.pos[2]); gl.uniform1f(U.uFov, fov); gl.uniform1f(U.uAsp, asp); gl.uniform1f(U.uBlend, fresh ? 1 : blend === undefined ? -1 : blend);
        gl.drawArrays(gl.TRIANGLES, 0, 3); fresh = false; prev = { pos, r, u, f };
        gl.bindTexture(gl.TEXTURE_2D, T[to]); gl.generateMipmap(gl.TEXTURE_2D);
        U = show.u; gl.useProgram(show.p); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.uniform2f(U.uO, W, H); gl.uniform1f(U.uT, clock); gl.uniform1f(U.uGlow, .065 + .055 * cur.lamp + .04 * cur.neth); gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (timing) gl.endQuery(clockExt.TIME_ELAPSED_EXT);
      n++;
    }
    function hold() { if (!ready || dead) return; settle = weak || !half ? 1 : 24; step = 0; kick(); } // a still picture: average a few frames, then rest
    function frame(now) {
      raf = 0; if (dead || !ready || document.hidden) return;
      if (!moving) { if (settle > 0) { settle--; step++; if (step === 1) fresh = true; draw(1 / step); kick(); } return; }
      const dt = now - last;
      if (dt < (coarse ? 30 : 12)) { kick(); return; }
      last = now; const s = Math.min(dt, 100) / 1000;
      clock += s; travel += (travelTo - travel) * (1 - Math.exp(-s * 3));
      const k = 1 - Math.exp(-s * 1.9); KEYS.forEach(q => cur[q] += (target[q] - cur[q]) * k); VEC.forEach(q => { for (let i = 0; i < 3; i++) cur[q][i] += (target[q][i] - cur[q][i]) * k; });
      draw();
      if (query && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(clockExt.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6; gpu = gpu ? gpu * .7 + ms * .3 : ms; } gl.deleteQuery(query); query = null; }
      // keep it smooth and light: measure 45 frames, or one second on slow devices, then trace fewer or more rays
      if (dt < 1500) {
        slow += dt; count++;
        if (count >= 45 || (slow > 1000 && count >= 4)) {
          const a = slow / count, ok = coarse ? 42 : 27, goal = coarse ? 13 : 7; // phones draw at 30 fps on purpose; goal: milliseconds of graphics card per frame
          slow = count = 0;
          if (a < ok * .8 && ++calm > 7) { calm = 0; ceiling *= 1.5; } // a passing hiccup must not leave the picture blurry
          if (warm < 2) warm++; // the first rounds only cover start-up
          else if (a > ok && quality > .15) { quality = Math.max(.14, quality * Math.min(.78, Math.max(.35, ok / a))); ceiling = quality; calm = 0; size(); }
          else if (a > 95) { moving = false; weak = true; quality = .5; size(); hold(); opts.weak && opts.weak(); } // too slow even so: keep a still picture
          else if (gpu > goal * 1.35 && quality > .3) { quality *= Math.max(.6, goal / gpu); size(); }
          else if (gpu && gpu < goal * .7 && quality < ceiling && w < W) { quality = Math.min(ceiling, quality * Math.min(1.4, goal * .9 / gpu)); size(); }
        }
      }
      kick();
    }
    function kick() { if (!raf && !dead) raf = requestAnimationFrame(frame); }
    addEventListener("resize", () => { if (ready && !dead && size() && !moving) hold(); });
    document.addEventListener("visibilitychange", () => { last = performance.now(); slow = count = 0; kick(); });
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); dead = true; opts.fail && opts.fail(); });

    const make = () => Object.assign(build(), paint());
    try {
      const url = URL.createObjectURL(new Blob([build + "\n" + paint + "\nconst d = Object.assign(build(), paint()); postMessage(d, [d.vox.buffer, d.light.buffer, d.tex.buffer]);"], { type: "text/javascript" })), wk = new Worker(url);
      wk.onmessage = e => { start(e.data); wk.terminate(); URL.revokeObjectURL(url); };
      wk.onerror = () => setTimeout(() => start(make()), 0);
    } catch (e) { setTimeout(() => start(make()), 0); }

    return {
      env(name) { target = ENV[name] || target; if (!moving) { cur = copy(target); hold(); } },
      travel(v) { travelTo = v; },
      play(on) { moving = on; settle = 0; weak = weak && !on; if (on) { last = performance.now(); warm = 0; slow = count = 0; kick(); } },
      get info() { return { ready, dead, quality: +quality.toFixed(3), w, h, W, H, gpu: +gpu.toFixed(2), frames: n }; }
    };
  };
})();
