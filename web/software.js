/*
 * Transparent fallback for browsers without WebGL2. The scene and orbit camera
 * are shared with the GPU path. Rotate into the body's pole-aligned frame once
 * per draw, so axial spin is just a circular offset into each texture row.
 */
function createSoftware(canvas) {
  'use strict';
  const ctx = canvas.getContext('2d', { alpha: true });
  const { min, max, sqrt, cos, sin, atan2, round, abs, PI } = Math,
    TAU = 2 * PI;
  const textures = new WeakMap(),
    images = new Map(),
    tints = new Map();
  const surface = () => document.createElement('canvas');
  const rgba = (t, a) => 'rgba(' + t.join(',') + ',' + a + ')';
  let frame = 0;

  // Tables keep pitch changes inexpensive on machines without a graphics driver.
  const latitude = new Float32Array(16385),
    octant = new Float32Array(2049);
  for (let i = 0; i < latitude.length; i++) latitude[i] = Math.acos(i / 8192 - 1) / PI;
  for (let i = 0; i < octant.length; i++) octant[i] = Math.atan(i / 2048) / TAU;
  function longitude(z, x) {
    const X = abs(x),
      Z = abs(z);
    let u = X > Z ? octant[round((2048 * Z) / X)] : Z ? 0.25 - octant[round((2048 * X) / Z)] : 0;
    if (x < 0) u = 0.5 - u;
    return z < 0 ? 1 - u : u;
  }
  function color(hex) {
    if (!tints.has(hex)) {
      const n = parseInt(hex.slice(1), 16);
      tints.set(hex, [(n >> 16) & 255, (n >> 8) & 255, n & 255]);
    }
    return tints.get(hex);
  }
  function pixels(image) {
    if (!image || !image.width || !image.height) return null;
    if (textures.has(image)) return textures.get(image);
    const tmp = surface();
    const w = (tmp.width = min(2048, image.width)),
      h = (tmp.height = round((w * image.height) / image.width));
    const c = tmp.getContext('2d');
    c.drawImage(image, 0, 0, w, h);
    const result = { w, h, data: c.getImageData(0, 0, w, h).data };
    textures.set(image, result);
    tmp.width = tmp.height = 1;
    return result;
  }

  // The local north pole is the second column of the object-to-camera rotation.
  // Its projected direction sets the image roll and the near side of the rings.
  function axes(q, L) {
    const { x, y, z, w } = q;
    const px = 2 * (x * y - z * w),
      py = 1 - 2 * (x * x + z * z),
      pz = 2 * (y * z + x * w);
    const d = Math.hypot(px, py);
    const a = d > 1e-8 ? py / d : 1,
      b = d > 1e-8 ? px / d : 0;
    const ex = a * (1 - 2 * (y * y + z * z)) - b * 2 * (x * y + z * w),
      ez = a * 2 * (x * z + y * w) - b * 2 * (y * z - x * w);
    return {
      roll: atan2(b, a),
      pole: pz,
      tilt: atan2(pz, d),
      offset: -atan2(ez, ex) / TAU,
      lx: a * L.x - b * L.y,
      ly: b * L.x + a * L.y,
      lz: L.z,
    };
  }
  function buffer(side) {
    const plane = surface();
    plane.width = plane.height = side;
    const c = plane.getContext('2d'),
      n = side * side;
    const image = c.createImageData(side, side),
      z = new Float32Array(n),
      rim = new Float32Array(n);
    const radius = side * 0.5;
    for (let k = 0, y = 0; y < side; y++) {
      const ny = (radius - y - 0.5) / radius;
      for (let x = 0; x < side; x++, k++) {
        const nx = (x + 0.5 - radius) / radius,
          zz = 1 - nx * nx - ny * ny;
        if (zz <= 0) continue;
        z[k] = sqrt(zz);
        rim[k] = (1 - z[k]) ** 2.4;
        image.data[k * 4 + 3] = min(255, zz * radius * 150);
      }
    }
    return {
      side,
      plane,
      c,
      image,
      z,
      rim,
      uv: new Uint32Array(n),
      light: new Float32Array(n),
      fog: new Uint8ClampedArray(3 * n),
    };
  }
  function sphere(obj, A, map, tint, resolution) {
    const side = min(768, max(24, round((2 * obj.r * resolution) / 16) * 16));
    let entry = images.get(obj.id);
    if (!entry || entry.side !== side) {
      entry = buffer(side);
      images.set(obj.id, entry);
    }
    entry.last = frame;
    const { z, uv, light, fog, rim } = entry,
      { data, w, h } = map;
    const moved = !entry.view || abs(A.tilt - entry.view.tilt) > 0.58 / side;
    const relit =
      !entry.lamp ||
      abs(A.lx - entry.lamp.lx) + abs(A.ly - entry.lamp.ly) + abs(A.lz - entry.lamp.lz) > 0.009;
    const project = moved || entry.map !== map;
    const shade = relit || entry.tint !== tint || entry.material !== obj.i;
    const shift = (round(A.offset * w) + w) % w;
    if (!project && !shade && entry.shift === shift) return entry.plane;

    if (project || shade) {
      const rock = obj.i === 1 || obj.i === 6 || obj.i === 5;
      const p = sin(A.tilt),
        s = cos(A.tilt),
        radius = side * 0.5;
      for (let k = 0, y = 0; y < side; y++) {
        const ny = (radius - y - 0.5) / radius;
        for (let x = 0; x < side; x++, k++) {
          const nz = z[k];
          if (nz === 0) continue;
          const nx = (x + 0.5 - radius) / radius;
          if (project) {
            const v = latitude[round((ny * s + nz * p + 1) * 8192)];
            const u = longitude(nz * s - ny * p, -nx);
            uv[k] = min(w - 1, (u * w) | 0) + min(h - 1, (v * h) | 0) * w;
          }
          if (shade) {
            const dot = nx * A.lx + ny * A.ly + nz * A.lz;
            const illumination = max(0, dot + 0.07);
            light[k] = 0.093 + 0.965 * illumination ** 0.69 + 0.043 * nz;
            const haze = rim[k] * (0.15 + 1.45 * illumination) + 0.1 * abs(dot) * (1 - nz);
            const spec = rock ? 86 * max(0, dot * 0.55 + nz * 0.5) ** 43 : 0;
            fog[k * 3] = tint[0] * haze + spec + 1;
            fog[k * 3 + 1] = tint[1] * haze + spec + 2;
            fog[k * 3 + 2] = tint[2] * haze + spec + 10;
          }
        }
      }
      if (project) entry.view = A;
      if (shade) entry.lamp = A;
      entry.map = map;
      entry.material = obj.i;
      entry.tint = tint;
    }
    const out = entry.image.data;
    const fire = obj.i === 2,
      ice = obj.i === 7;
    for (let k = 0; k < uv.length; k++) {
      let m = light[k];
      if (!m) continue;
      const at = (uv[k] + shift - ((uv[k] % w) + shift >= w ? w : 0)) * 4;
      if (fire || ice) {
        const emission = fire ? max(0, (data[at] - 152) / 103) : max(0, (data[at + 2] - 190) / 70);
        m += 0.84 * (1 - m) * emission;
      }
      out[4 * k] = data[at] * m + fog[3 * k];
      out[4 * k + 1] = data[at + 1] * m + fog[3 * k + 1];
      out[4 * k + 2] = data[at + 2] * m + fog[3 * k + 2];
    }
    entry.shift = shift;
    entry.c.putImageData(entry.image, 0, 0);
    return entry.plane;
  }

  // Paint opposite semicircles before and after the globe. The flattening is
  // signed so the visible arc swaps when the camera crosses the equator.
  function belts(r, count, A, tint, front) {
    const start = front ? 0 : PI,
      end = start + PI;
    const inner = r * 1.23,
      span = r * (0.16 + 0.066 * count);
    const samples = min(152, max(count * 6, round(span * 1.38), 18));
    const flatten = (A.pole < 0 ? -1 : 1) * max(abs(A.pole), min(0.09, 1 / r));
    const warm = tint.map((c) => round(0.52 * c + 118));
    ctx.save();
    ctx.scale(1, flatten);
    let seed = 341 + count;
    for (let j = 0; j < samples; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const t = (j + 0.5) / samples;
      let alpha =
        (0.19 + (0.45 * seed) / 4294967296) * (0.9 - 0.31 * t) * (0.65 + 0.4 * cos((t * count - 0.42) * TAU));
      if (abs(t - 0.695) < 0.02 || abs(t - 0.22) < 0.015) alpha *= 0.095;
      ctx.strokeStyle = rgba(j % 3 ? tint : warm, alpha * (front ? 1 : 0.8));
      ctx.lineWidth = max((span / samples) * 1.55, 0.65);
      ctx.beginPath();
      ctx.arc(0, 0, inner + t * span, start, end);
      ctx.stroke();
    }
    ctx.lineWidth = max(0.78, 0.32 / abs(flatten));
    ctx.strokeStyle = rgba(warm, front ? 0.58 : 0.42);
    for (let j = 0; j < count; j++) {
      ctx.beginPath();
      ctx.arc(0, 0, inner + (span * (j + 0.42)) / count, start, end);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBody(body, image, px) {
    const { r, x, y, light, orientation } = body;
    const A = axes(orientation, light),
      tint = color(body.color);
    const tex = pixels(image);
    const disk = tex ? sphere(body, A, tex, tint, px) : null;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(A.roll);
    ctx.globalAlpha = body.opacity ?? 1;
    const hx = A.lx * r * 0.39,
      hy = -A.ly * r * 0.39,
      halo = ctx.createRadialGradient(hx, hy, 0, hx, hy, r * 1.72);
    halo.addColorStop(0, rgba(tint, 0.41));
    halo.addColorStop(0.42, rgba(tint, 0.18));
    halo.addColorStop(0.68, rgba(tint, 0.047));
    halo.addColorStop(1, rgba(tint, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(hx - 1.72 * r, hy - 1.72 * r, 3.44 * r, 3.44 * r);
    if (body.rings) belts(r, body.rings, A, tint, false);
    if (disk) ctx.drawImage(disk, -r, -r, r * 2, r * 2);
    else {
      ctx.fillStyle = body.color;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
    }
    const g = ctx.createLinearGradient(-r * A.lx, r * A.ly, r * A.lx, -r * A.ly);
    g.addColorStop(0, rgba(tint, 0.13));
    g.addColorStop(0.53, rgba(tint, 0.08));
    g.addColorStop(1, 'rgba(255,239,222,.78)');
    ctx.strokeStyle = g;
    ctx.lineWidth = min(2.6, max(0.45, r * 0.011));
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
    if (body.rings) belts(r, body.rings, A, tint, true);
    ctx.restore();
  }
  return function render({ bodies, sun, sunImage, corona, maps, width, height, pixelRatio = 1 }) {
    frame++;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.imageSmoothingEnabled = true;
    const visible = (b, f) =>
      b &&
      b.depth > 0 &&
      b.r > 0.05 &&
      (b.opacity ?? 1) > 0 &&
      b.x + b.r * f >= 0 &&
      b.x - b.r * f <= width &&
      b.y + b.r * f >= 0 &&
      b.y - b.r * f <= height;
    let pending = sunImage && visible(sun, 10);
    function drawStar() {
      const radius = 10 * sun.r;
      ctx.save();
      ctx.globalAlpha = sun.opacity ?? 1;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(sunImage, sun.x - radius, sun.y - radius, 2 * radius, 2 * radius);
      const rim = 2 * sun.r;
      ctx.translate(sun.x, sun.y);
      ctx.rotate(sun.angle);
      ctx.globalAlpha = sun.opacity * sun.flare;
      ctx.drawImage(corona, -rim, -rim, 2 * rim, 2 * rim);
      ctx.restore();
      pending = false;
    }
    for (const obj of bodies) {
      if (pending && obj.depth < sun.depth) drawStar();
      if (visible(obj, 2.25)) drawBody(obj, maps[obj.i], pixelRatio);
    }
    if (pending) drawStar();
    for (const [id, entry] of images) {
      if (frame - entry.last > 3) images.delete(id);
    }
  };
}
