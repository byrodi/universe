window.surfaceURL = (i) => window.ORBIT_MAPS?.[i] || 'map' + i + '.jpg';
function createSky(host, onPick, onLeave) {
  'use strict';
  const T = THREE,
    V = T.Vector3,
    Q = T.Quaternion;
  const cv = host.querySelector('canvas'),
    ctx = cv.getContext('2d', { alpha: false }),
    markers = host.querySelector('.labels');
  let foreground = document.createElement('canvas');
  foreground.setAttribute('aria-hidden', 'true');
  host.insertBefore(foreground, markers);
  const TAU = Math.PI * 2,
    { sin, cos, abs, min, max, round, pow } = Math;
  const clamp = (a, b, c) => min(c, max(b, a)),
    mix = (a, b, t) => a + (b - a) * t;
  let reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seed = 4119;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const surface = () => document.createElement('canvas'),
    maps = [],
    backdrop = surface(),
    star = surface(),
    corona = surface();
  let W = 1,
    H = 1,
    phone = false,
    sz = 0,
    px = 1,
    galaxy,
    renderer,
    gl,
    objects = [],
    dirty = true,
    stopped = reduce,
    hidden = false;
  const palette = [
    '#ffc084',
    '#8acaff',
    '#ff6139',
    '#bbbbcd',
    '#c0abff',
    '#fb88b0',
    '#62f8ed',
    '#83deff',
    '#ff7094',
    '#ff5177',
  ];
  const camera = new T.PerspectiveCamera(32, 1, 1, 25000);
  const homeDistance = 2100,
    principal = new V(),
    pivot = new V(),
    flightOrigin = new V(),
    inverseQ = new Q(),
    axis = new V(0, 1, 0),
    origin = new V();
  let focus = '',
    hover = '',
    pings = [],
    timer = 0,
    flight = 0,
    flightRemaining = 0,
    cameraMoving = false,
    focal,
    screenX,
    screenY,
    xHome,
    yHome,
    homePitch,
    homeRoll,
    full = false,
    switched = false;
  const current = { yaw: 0, pitch: 0.6, distance: homeDistance, roll: -0.28 },
    aim = { ...current };
  let zoom = 1,
    velocityX = 0,
    velocityY = 0,
    last = 0;
  const homeRotation = new Q();
  const rotation = (yaw, pitch, roll) => new Q().setFromEuler(new T.Euler(-pitch, yaw, roll, 'YXZ'));
  let scheduled = false;
  function scheduleFrame() {
    if (scheduled || !renderer || hidden || document.hidden) return;
    scheduled = true;
    requestAnimationFrame(loop);
  }
  function invalidate() {
    dirty = true;
    scheduleFrame();
  }
  document.addEventListener('visibilitychange', invalidate);
  function rgb(col, a) {
    return 'rgba(' + col + ',' + a + ')';
  }
  function glow(c, x, y, r, col, a) {
    let g = c.createRadialGradient(x, y, 0, x, y, r);
    for (const [e, v] of [
      [0, 1],
      [0.22, 0.63],
      [0.5, 0.21],
      [0.8, 0.042],
      [1, 0],
    ])
      g.addColorStop(e, rgb(col, a * v));
    c.fillStyle = g;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  function starburst(c, x, y, l, a, clr) {
    c.save();
    c.translate(x, y);
    for (let i = 0; i < 4; i++) {
      c.rotate(TAU / 4);
      let gr = c.createLinearGradient(0, 0, l, 0);
      gr.addColorStop(0, rgb(clr, a));
      gr.addColorStop(1, rgb(clr, 0));
      c.fillStyle = gr;
      c.beginPath();
      c.moveTo(0, -l * 0.055);
      c.lineTo(l, 0);
      c.lineTo(0, l * 0.055);
      c.fill();
    }
    c.restore();
  }
  function background() {
    if (!W) return;
    let b = backdrop.getContext('2d');
    backdrop.width = W * px;
    backdrop.height = H * px;
    b.scale(px, px);
    seed = 9588;
    b.fillStyle = '#050711';
    b.fillRect(0, 0, W, H);
    if (galaxy) {
      b.globalAlpha = 0.72;
      b.drawImage(galaxy, 0, 0, W, H);
      b.globalAlpha = 1;
    }
    let f = b.createLinearGradient(0, 0, 0, H);
    for (let [x, v] of [
      [0, 0.78],
      [0.18, 0.16],
      [0.58, 0.015],
      [0.8, 0.18],
      [1, 0.93],
    ])
      f.addColorStop(x, rgb('3,5,12', v));
    b.fillStyle = f;
    b.fillRect(0, 0, W, H);
    b.globalCompositeOperation = 'lighter';
    let density = max(3800, (W * H) / 133),
      hues = ['204,223,255', '252,227,219', '156,180,255', '253,236,255', '254,179,161'];
    for (let i = 0; i < density * 1.6; i++) {
      let x = rand() * W,
        y = rand() * H;
      let milky = abs(y / H - 0.88 + (0.75 * x) / W);
      if (i > density * 0.55 && milky > rand() * 0.21) continue;
      let t = rand(),
        r = 0.18 + pow(t, 9) * 0.95,
        col = hues[i % hues.length],
        a = 0.24 + rand() * 0.48;
      if (i > density * 0.55) {
        a *= 0.5;
        r *= 0.69;
      }
      if (t > 0.981) {
        glow(b, x, y, r * 6, col, a * 0.55);
        if (t > 0.996) starburst(b, x, y, r * (5 + rand() * 6), a, col);
      }
      b.fillStyle = rgb(col, a);
      b.beginPath();
      b.arc(x, y, r, 0, TAU);
      b.fill();
    }
    b.globalCompositeOperation = 'source-over';
    glow(b, 0, H * 0.25, 0.54 * max(W, H), '3,5,12', 0.95);
    if (!phone) {
      glow(b, 0.164 * W, 0.29 * H, sz * 0.5, '3,5,11', 0.62);
    }
  }
  function drawSun() {
    const c = star.getContext('2d');
    star.width = star.height = 1200;
    c.translate(600, 600);
    c.scale(1.5, 1.5);
    seed = 3123;
    glow(c, 0, 0, 400, '242,57,104', 0.32);
    glow(c, 0, 0, 236, '246,79,120', 0.45);
    glow(c, 0, 0, 120, '255,106,108', 0.75);
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 350; i++) {
      let l = 53 + rand() ** 4 * 156;
      c.rotate(rand() * TAU);
      let g = c.createLinearGradient(28, 0, l, 0);
      g.addColorStop(0, rgb('235,101,123', rand() * 0.16));
      g.addColorStop(1, '#ff836100');
      c.strokeStyle = g;
      c.lineWidth = rand() * 2;
      c.beginPath();
      c.moveTo(35, 0);
      c.lineTo(l, 0);
      c.stroke();
    }
    for (let i = 0; i < 210; i++) {
      c.rotate(rand() * TAU);
      c.strokeStyle = rgb('245,67,79', rand() * 0.45);
      c.lineWidth = rand() * 1.7;
      c.beginPath();
      c.ellipse(31 + rand() * 7, 0, 1 + rand() * 5, rand() * 17, rand(), 0, TAU);
      c.stroke();
    }
    glow(c, 0, 0, 68, '255,125,124', 1);
    glow(c, 0, 0, 47, '255,115,91', 1);
    c.setTransform(1.5, 0, 0, 1.5, 600, 600);
    c.rotate(-0.16);
    for (let i = 0; i < 2; i++) {
      c.scale(1, 0.012);
      glow(c, 0, 0, 364, '253,128,156', 0.58);
      c.scale(1, 1 / 0.012);
      c.rotate(0.008);
    }
    c.globalCompositeOperation = 'source-over';
    let gr = c.createRadialGradient(0, 0, 5, 0, 0, 40);
    gr.addColorStop(0, '#fff9e6');
    gr.addColorStop(0.79, '#fff0d4');
    gr.addColorStop(0.92, '#ffba98');
    gr.addColorStop(1, '#ffa0a000');
    c.fillStyle = gr;
    c.beginPath();
    c.arc(0, 0, 40, 0, TAU);
    c.fill();
    c.globalCompositeOperation = 'multiply';
    for (let i = 0; i < 9000; i++) {
      let x = rand() * 75 - 37.5,
        y = rand() * 75 - 37.5;
      if (x * x + y * y > 1369) continue;
      c.fillStyle = rgb('246,64,78', rand() * 0.16);
      c.fillRect(x, y, rand() * 2, rand() * 1.6);
    }
  }

  // The corona is baked once. Its asymmetry lets a single slow rotation
  // move the highlights around the limb without regenerating the rays.
  function drawCorona() {
    corona.width = corona.height = 256;
    const c = corona.getContext('2d');
    c.translate(128, 128);
    c.globalCompositeOperation = 'lighter';
    seed = 12361;
    for (let i = 0; i < 9; i++) {
      c.rotate(0.38 + rand() * 0.65);
      const color = i % 3 ? '255,148,74' : '255,78,143';
      const size = 21 + rand() * 35;
      glow(c, 63, 0, size, color, 0.44);
      glow(c, 64, 0, size * 0.38, '255,221,141', 0.48);
      for (let j = 0; j < 7; j++) {
        c.save();
        c.rotate((rand() - 0.5) * 0.49);
        c.scale(1, 0.03 + rand() * 0.067);
        glow(c, 68, 0, 18 + rand() * 36, color, 0.24 + rand() * 0.21);
        c.restore();
      }
    }
  }

  // Composition guides for the first view. A slot only sets the initial orbital
  // phase and semi-major axis. Sizes, visibility and subsequent motion are independent.
  const staging = [
    [0.762, 0.58, 0.709, 0.607],
    [0.45, 0.294, 0.274, 0.435],
    [0.698, 0.198, 0.804, 0.335],
    [0.321, 0.654, 0.208, 0.713],
    [0.536, 0.751, 0.551, 0.813],
    [0.908, 0.32, 0.822, 0.183],
    [0.111, 0.735, 0.103, 0.545],
    [0.362, 0.477, 0.191, 0.846],
    [0.617, 0.365, 0.617, 0.425],
    [0.865, 0.759, 0.819, 0.759],
    [0.602, 0.643, 0.478, 0.741],
    [0.895, 0.476, 0.931, 0.522],
    [0.479, 0.59, 0.09, 0.423],
    [0.824, 0.136, 0.628, 0.237],
    [0.625, 0.134, 0.69, 0.131],
    [0.417, 0.815, 0.436, 0.697],
    [0.286, 0.543, 0.426, 0.62],
    [0.939, 0.664, 0.94, 0.691],
  ];
  function additionalSlot(rank, placed) {
    let best = -Infinity,
      point;
    for (let j = 0; j < 90; j++) {
      let x = 0.063 + ((rank * 0.531 + j * 0.61803399) % 1) * 0.874;
      let y = 0.14 + ((rank * 0.731 + j * 0.41389) % 1) * 0.676;
      if (phone ? x < 0.58 && y < 0.39 : x < 0.335 && y < 0.58) continue;
      let score = Math.hypot(x * W - xHome, y * H - yHome) - 48;
      for (let v of placed) {
        score = min(score, Math.hypot((x - v.fx) * W, (y - v.fy) * H) - (v.radius * focal) / homeDistance);
      }
      if (score > best) {
        best = score;
        point = [x, y];
      }
    }
    return point || [0.85, 0.61];
  }
  function layout() {
    const placed = [];
    for (const d of objects) {
      let loc = staging[d.rank];
      const [fx, fy] = loc ? loc.slice(phone ? 2 : 0) : additionalSlot(d.rank, placed);
      d.fx = fx;
      d.fy = fy;
      placed.push(d);
      const incline = ((d.key % 100) / 100 - 0.5) * 0.136;
      const plane = new Q().setFromEuler(new T.Euler(incline, 0, ((d.key % 23) - 11) * 0.006));
      // Unproject the initial camera ray into this project's own tilted orbit plane.
      const from = new V(0, 0, homeDistance).applyQuaternion(homeRotation);
      const ray = new V((fx * W - xHome) / focal, (yHome - fy * H) / focal, -1).applyQuaternion(homeRotation);
      const N = axis.clone().applyQuaternion(plane);
      const loc3D = from.clone().addScaledVector(ray, -N.dot(from) / N.dot(ray));
      d.a = max(96, loc3D.length());
      d.X = loc3D.normalize().multiplyScalar(d.a);
      d.Z = d.X.clone().cross(N).normalize().multiplyScalar(d.a);
      d.speed = 0.00235 * clamp((425 / d.a) ** 1.5, 0.29, 3.8);
      const lean = d.i === 0 ? 0.285 : ((d.key % 99) / 99 - 0.5) * 0.85;
      d.base = homeRotation.clone().multiply(rotation(0, -(0.204 + (d.key % 5) * 0.034), lean));
    }
  }
  function resize() {
    const initial = W === 1;
    W = max(1, host.clientWidth);
    H = max(1, host.clientHeight);
    px = min(1.9, devicePixelRatio || 1);
    cv.width = round(W * px);
    cv.height = round(H * px);
    ctx.setTransform(px, 0, 0, px, 0, 0);
    if (!gl) {
      foreground.width = cv.width;
      foreground.height = cv.height;
    }
    phone = W <= 740 && H > W;
    sz = phone ? min(W * 2.03, H) : min(W * 0.7, H);
    xHome = W * (phone ? 0.526 : 0.548);
    yHome = H * (phone ? 0.516 : 0.462);
    homePitch = phone ? 0.91 : 0.585;
    homeRoll = phone ? -0.54 : -0.285;
    homeRotation.copy(rotation(0, homePitch, homeRoll));
    focal = homeDistance * (phone ? min(W / 645, H / 1250) : min(W / 1440, H / 900));
    camera.fov = (Math.atan((0.5 * H) / focal) * 360) / Math.PI;
    camera.aspect = W / H;
    if (initial || !switched) {
      aim.pitch = homePitch;
      aim.roll = homeRoll;
      aim.yaw = 0;
      current.pitch = homePitch;
      current.roll = homeRoll;
      current.yaw = 0;
    }
    background();
    layout();
    invalidate();
  }
  function set(items) {
    const old = new Map(objects.map((o) => [o.id, o]));
    objects = items
      .map((item, k) => {
        const m = Orbits.model(item),
          id = item.id;
        const prev = old.get(id),
          el = prev?.el || document.createElement('button');
        if (!prev) {
          el.type = 'button';
          el.className = 'bodyLabel';
          el.dataset.world = id;
          el.innerHTML = '<span class="caption"><b></b><small></small></span>';
          el.addEventListener('pointerenter', (e) => {
            if (e.pointerType === 'mouse' && !drag) {
              hover = id;
              invalidate();
            }
          });
          el.addEventListener('pointerleave', () => {
            if (hover === id) hover = '';
            invalidate();
          });
          el.onfocus = () => {
            hover = id;
            invalidate();
          };
          el.onblur = () => {
            if (hover === id) hover = '';
            invalidate();
          };
          el.onclick = (e) => {
            if (!wasDrag || e.detail === 0) onPick(id);
          };
          markers.append(el);
        }
        el.setAttribute('aria-label', item.title);
        el.querySelector('b').textContent = item.title;
        el.querySelector('small').textContent = item.caption;
        el.dataset.radius = m.radius.toFixed(5);
        el.dataset.rings = m.rings;
        el.dataset.moons = m.moons;
        old.delete(id);
        return {
          ...m,
          rank: item.rank ?? k,
          id,
          el,
          title: item.title,
          caption: item.caption,
          position: new V(),
          i: m.material,
          color: palette[m.material],
          hovered: false,
        };
      })
      .sort((a, b) => a.rank - b.rank);
    for (const d of old.values()) d.el.remove();
    if (!objects.some((d) => d.id === hover)) hover = '';
    layout();
    invalidate();
  }
  function select(id) {
    if (focus === id) return;
    approachPoint = null;
    full = false;
    zoom = 1;
    velocityY = velocityX = 0;
    hover = '';
    flightOrigin.copy(pivot);
    flightRemaining = 1;
    if (focus && id) flight = 0.55;
    focus = id;
    host.classList.toggle('approaching', !!focus && !reduce);
    invalidate();
  }
  function clearMotion() {
    velocityX = velocityY = 0;
  }
  function reset() {
    clearMotion();
    zoom = 1;
    hover = '';
    const nearby = (v, to) => to + round((v - to) / TAU) * TAU;
    aim.pitch = nearby(current.pitch, homePitch);
    aim.yaw = nearby(current.yaw, 0);
    aim.roll = homeRoll;
    switched = false;
    host.classList.remove('shifted');
    invalidate();
  }
  function free() {
    host.classList.add('shifted');
    switched = true;
  }
  // Zoom is relative to each planet's framed size, including its rings.
  // Leave some room for small wheel reversals before returning to the map.
  function zoomTo(z) {
    if (focus && z <= 0.84) {
      onLeave();
      return true;
    }
    zoom = clamp(z, 0.54, focus ? 4.6 : 8);
    if (!focus) free();
    invalidate();
    return false;
  }
  function rotateBy(yaw, pitch) {
    aim.yaw += yaw;
    aim.pitch += pitch;
    free();
    invalidate();
  }
  function point(P, R) {
    const v = P.clone().sub(camera.position).applyQuaternion(inverseQ);
    let depth = -v.z,
      scale = focal / max(0.1, depth);
    return { x: screenX + v.x * scale, y: screenY - v.y * scale, depth, r: R * scale };
  }
  function advanceCamera(delta) {
    const selected = focus && objects.find((o) => o.id === focus);
    const coasting = !drag && !stopped && !reduce && abs(velocityX) + abs(velocityY) > 0.0001;
    if (coasting) {
      aim.yaw += delta * velocityX;
      aim.pitch += delta * velocityY;
      velocityX *= Math.exp(-delta * 8);
      velocityY *= Math.exp(-delta * 8);
    }
    const turn = reduce ? 1 : 1 - Math.exp(-delta * (drag ? 28 : 18)),
      fly = reduce ? 1 : 1 - Math.exp(-delta * 7.9);
    for (const k of ['yaw', 'pitch', 'roll']) current[k] = mix(current[k], aim[k], turn);
    const target = selected ? 1 : 0;
    flight = mix(flight, target, fly);
    if (abs(flight - target) < 0.0008) flight = target;
    if (selected) {
      const size = selected.rings ? 1.39 + 0.066 * selected.rings : 1;
      const field = full
        ? min(W * 0.435, H * 0.386)
        : phone
          ? min(W * 0.414, H * 0.149)
          : min(W * (selected.moons ? 0.206 : 0.24), H * 0.331);
      const sizePx = min(
        field / size,
        full ? min(W, H) * 0.304 : phone ? H * 0.126 : min(W * 0.183, H * 0.268),
      );
      aim.distance = clamp(
        (focal * selected.radius) / (sizePx * zoom),
        selected.radius * 1.52,
        homeDistance * 0.93,
      );
    } else {
      aim.distance = homeDistance / zoom;
    }
    current.distance = mix(current.distance, aim.distance, fly);
    // Follow the moving destination throughout the flight. Chasing its last
    // position and snapping to it on arrival causes a jump at high zoom.
    flightRemaining *= 1 - fly;
    if (flightRemaining < 0.000005) flightRemaining = 0;
    pivot.copy(selected ? selected.position : origin).lerp(flightOrigin, flightRemaining);
    const sx = full ? 0.5 : phone ? 0.5 : 0.266,
      sy = full ? 0.49 : phone ? 0.235 : 0.478;
    const destX = switched ? W * 0.5 : xHome,
      destY = switched ? H * 0.501 : yHome;
    principal.x = mix(principal.x || xHome, mix(destX, W * sx, flight), turn);
    principal.y = mix(principal.y || yHome, mix(destY, H * sy, flight), turn);
    cameraMoving =
      coasting ||
      flightRemaining > 0 ||
      abs(current.distance - aim.distance) >= 0.033 ||
      abs(current.yaw - aim.yaw) + abs(current.pitch - aim.pitch) + abs(current.roll - aim.roll) >= 0.0002 ||
      abs(principal.x - (selected ? W * sx : destX)) >= 0.1 ||
      abs(principal.y - (selected ? H * sy : destY)) >= 0.1;
    screenX = principal.x;
    screenY = principal.y;
    camera.quaternion.copy(rotation(current.yaw, current.pitch, current.roll));
    inverseQ.copy(camera.quaternion).invert();
    camera.position.set(0, 0, current.distance).applyQuaternion(camera.quaternion).add(pivot);
    camera.setViewOffset(W, H, W * 0.5 - screenX, H * 0.5 - screenY, W, H);
    camera.updateMatrixWorld();
    // Reveal details once the planet spans most of its destination size.
    if (
      selected &&
      host.classList.contains('approaching') &&
      flight > 0.58 &&
      current.distance <= 1.48 * aim.distance
    )
      host.classList.remove('approaching');
    host.classList.toggle('zoomed', !!focus && zoom > 1.17);
    host.dataset.camera = JSON.stringify({ ...current, target: focus });
  }
  function path(X, Z, center, strong, dashed, opacity) {
    if (opacity < 0.004) return;
    const A = X.clone().applyQuaternion(inverseQ),
      B = Z.clone().applyQuaternion(inverseQ),
      C = center.clone().sub(camera.position).applyQuaternion(inverseQ);
    ctx.beginPath();
    let pen = false,
      n = strong ? 212 : 136;
    for (let j = 0; j <= n; j++) {
      const a = (TAU * j) / n,
        c = cos(a),
        s = sin(a),
        z = -C.z - A.z * c - B.z * s;
      if (z < 10) {
        pen = false;
        continue;
      }
      const x = screenX + (focal * (C.x + A.x * c + B.x * s)) / z,
        y = screenY - (focal * (C.y + A.y * c + B.y * s)) / z;
      if (pen) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
      pen = true;
    }
    ctx.lineWidth = strong ? 1.05 : 0.75;
    if (dashed) ctx.setLineDash([2, 5]);
    ctx.strokeStyle = rgb(strong ? '255,145,186' : '201,206,244', opacity);
    ctx.stroke();
    if (dashed) ctx.setLineDash([]);
  }
  function spaceBackground() {
    const j = sin(current.yaw) * W * 0.038,
      k = sin(current.pitch - homePitch) * H * 0.052;
    ctx.drawImage(backdrop, j - 0.04 * W, k - 0.053 * H, W * 1.08, H * 1.106);
    ctx.globalCompositeOperation = 'lighter';
    const veil = full ? 0.33 : clamp(1 - flight * 1.25, 0, 1);
    for (const o of objects) {
      const highlight = (hover || pings[0]) === o.id;
      if (o.rank > 60 && !highlight) continue;
      path(
        o.X,
        o.Z,
        origin,
        highlight,
        !highlight && o.rank > 6,
        veil * (highlight ? 0.77 : o.rank > 6 ? 0.166 : 0.342),
      );
    }
    seed = 829;
    for (let i = 0; i < 800 && veil > 0.01; i++) {
      const radius = 354 + 28 * rand() + sin(i * 3) * 17,
        angle = TAU * rand() + timer * 0.0071;
      const P = new V(cos(angle) * radius, (rand() - 0.5) * 25, sin(angle) * radius);
      const p = point(P, 1);
      if (p.depth < 90) continue;
      const w = clamp(p.r * 0.9, 0.4, 2.4);
      ctx.fillStyle = rgb('255,209,187', (0.06 + 0.55 * rand()) * veil);
      ctx.fillRect(p.x, p.y, w, w);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function projectBody(d, position, radius, rotation, opacity, moonIndex) {
    const proj = point(position, radius);
    const moon = moonIndex != null;
    const obj = {
      ...proj,
      id: moon ? d.id + ':' + moonIndex : d.id,
      moon,
      position,
      rotation,
      radius,
      orientation: inverseQ.clone().multiply(rotation),
      light: position.clone().negate().normalize().applyQuaternion(inverseQ),
      i: moon ? 3 : d.i,
      color: moon ? '#b4b1bf' : d.color,
      rings: moon ? 0 : d.rings,
      glow: d.glow,
      opacity,
    };
    // A dim fill on the night side keeps surface details legible at conjunction.
    if (!moon) {
      d.visible = opacity > 0.3 && proj.depth > radius * 1.03 && opacity > 0.002 && proj.r > 0.08;
      Object.assign(d, proj);
    }
    if (opacity < 0.001 || proj.depth <= radius * 1.03 || proj.r < 0.08) return;
    const c = obj.color;
    if (proj.r > 6) {
      ctx.globalCompositeOperation = 'lighter';
      const color = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)).join(',');
      glow(
        ctx,
        proj.x + proj.r * obj.light.x * 0.48,
        proj.y - proj.r * obj.light.y * 0.48,
        proj.r * (1.72 + d.glow * 0.65),
        color,
        (0.29 + d.glow * 0.31) * opacity,
      );
      ctx.globalCompositeOperation = 'source-over';
    }
    return obj;
  }
  function distant(o) {
    return o.id !== focus && o.r < Math.max(W, H) * 0.39;
  }
  function labels(sun) {
    const safe = phone ? 15 : 24;
    const taken = [];
    if (!switched && !document.body.classList.contains('inHistory')) {
      taken.push([0, 0, phone ? W * 0.587 : W * 0.292, H * (phone ? 0.354 : 0.613)]);
    }
    const visible = objects.filter((o) => o.visible);
    const sorted = [...objects].sort(
      (a, b) =>
        Number(b.id === hover || b.id === pings.includes(b.id)) -
          Number(a.id === hover || a.id === pings.includes(a.id)) || a.rank - b.rank,
    );
    for (const o of sorted) {
      const { x, y, r, id, el } = o,
        isHot = hover === id || pings.includes(id);
      const blocked =
        visible.some(
          (other) => other.depth < o.depth && Math.hypot(x - other.x, y - other.y) < other.r * 0.87,
        ) ||
        (sun.opacity > 0.2 && sun.depth < o.depth && Math.hypot(x - sun.x, y - sun.y) < sun.r);
      const shown =
        o.visible &&
        x > -r &&
        y > -r &&
        x < W + r &&
        y < H + r &&
        !blocked &&
        (flight < 0.45 || (full && distant(o)));
      el.style.visibility = shown ? 'visible' : 'hidden';
      el.tabIndex = shown ? 0 : -1;
      if (!shown) continue;
      el.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0)';
      const mr = max(r, phone ? 16 : 13);
      el.style.setProperty('--diam', (mr * 2).toFixed(1) + 'px');
      el.style.zIndex = String(isHot ? 10000 : Math.max(1, round(8500 - o.depth)));
      let show = isHot || (!full && (o.rank < (phone ? 5 : 7) || (switched && r > (phone ? 19 : 20))));
      let up = false,
        shift = 0;
      if (show) {
        const w = min(
          phone ? 166 : 210,
          max(o.title.length * (phone ? 6.25 : 7.8), o.caption.length * (phone ? 4.8 : 5.8)) + 14,
        );
        const center = clamp(x, w / 2 + safe, W - w / 2 - safe);
        shift = center - x;
        const h = phone ? 32 : 43;
        let allowed = false;
        for (const above of [false, true]) {
          const left = center - w / 2,
            right = center + w / 2,
            top = above ? y - mr - h - 8 : y + mr + 8,
            bottom = top + h;
          const fits = top > (phone ? 64 : 76) && bottom < H - (phone ? 74 : 86);
          const overlap = taken.some((b) => left < b[2] && b[0] < right && top < b[3] && b[1] < bottom);
          const collision = visible.some(
            (k) =>
              k !== o &&
              Math.hypot(clamp(k.x, left, right) - k.x, clamp(k.y, top, bottom) - k.y) <
                (isHot ? k.r * 0.55 : k.r + 3),
          );
          if (fits && ((!overlap && !collision) || isHot)) {
            up = above;
            allowed = true;
            taken.push([left, top, right, bottom]);
            break;
          }
        }
        show = allowed;
      }
      el.classList.toggle('show', show);
      el.classList.toggle('up', up);
      el.classList.toggle('highlight', isHot);
      el.classList.toggle('pin', true);
      el.style.setProperty('--shift', round(shift) + 'px');
      el.classList.toggle('marked', isHot);
    }
  }
  function frame(dt) {
    if (!stopped) {
      timer += dt * speed;
      surfaceTime += dt * min(3, Math.sqrt(speed));
    }
    for (const o of objects) {
      const a = timer * o.speed;
      o.position.copy(o.X).multiplyScalar(cos(a)).addScaledVector(o.Z, sin(a));
    }
    advanceCamera(dt);
    spaceBackground();
    const otherFade = clamp((0.92 - flight) * 2.1, 0, 1);
    const nearby = full ? flight * 0.68 : 0;
    // While circling a planet, keep the parent system in view. Fade only foreground
    // objects whose projected discs would obstruct the selected planet.
    const selected = objects.find((o) => o.id === focus);
    const radius = selected ? (focal * selected.radius) / current.distance : 0;
    function surroundings(position, r) {
      if (!nearby) return otherFade;
      const proj = point(position, r);
      if (proj.depth < r * 1.25) return 0;
      const distance = Math.hypot(proj.x - screenX, proj.y - screenY);
      const visible =
        proj.depth < current.distance
          ? clamp((distance - radius - proj.r) / max(15, radius * 0.65), 0, 1)
          : 1;
      return max(nearby * visible, otherFade);
    }
    const sunRadius = 44;
    const sun = { ...point(origin, sunRadius), opacity: surroundings(origin, sunRadius), radius: sunRadius };
    if (sun.depth < sunRadius) sun.opacity = 0;
    if (sun.opacity > 0) {
      if (!stopped && !reduce) starTime += dt;
      // Use real time even when the orbital simulation is accelerated.
      const ripple = sin(starTime * 1.72),
        glint = sin(starTime * 3.13 + 0.6);
      sun.angle = starTime * 0.21 + ripple * 0.035;
      sun.flare = 0.65 + 0.22 * ripple + 0.12 * glint;
      sun.opacity *= 0.966 + 0.024 * ripple + 0.01 * glint;
    }
    const bodies = [];
    for (const d of objects) {
      const focusOn = d.id === focus;
      const spin = (d.key % 100) / 16 + surfaceTime * (0.06 + (d.key % 4) * 0.009);
      const rotation = d.base.clone().multiply(new Q().setFromAxisAngle(axis, spin));
      let opacity = focusOn ? 1 : surroundings(d.position, d.radius);
      if (!focus && !switched && !document.body.classList.contains('inHistory') && hover !== d.id) {
        const screen = point(d.position, d.radius);
        const dx = screen.x / W,
          dy = screen.y / H;
        const box = max((dx - (phone ? 0.55 : 0.283)) * W, (dy - (phone ? 0.378 : 0.594)) * H);
        opacity *= 0.12 + 0.88 * clamp((box + 12) / 42, 0, 1);
      }
      const p = projectBody(d, d.position, d.radius, rotation, opacity);
      if (!p) continue;
      bodies.push(p);
      for (let j = 0; j < d.moons; j++) {
        const orbit = d.radius * ((d.rings ? 1.39 + 0.066 * d.rings : 1) + 0.46 + j * 0.41),
          arg = 2.88 + j * 2.39 + surfaceTime * (0.129 / (1 + j * 0.29));
        const pole = d.base
          .clone()
          .multiply(new Q().setFromEuler(new T.Euler(0.12 + j * 0.11, 0, j * 0.06 - 0.08)));
        const X = new V(orbit, 0, 0).applyQuaternion(pole),
          Z = new V(0, 0, orbit).applyQuaternion(pole);
        const loc = d.position.clone().addScaledVector(X, cos(arg)).addScaledVector(Z, sin(arg));
        path(X, Z, d.position, false, true, opacity * (focusOn ? 0.49 : 0.28));
        const m = projectBody(d, loc, d.radius * (0.125 + 0.023 * ((j + 1) % 3)), rotation, opacity, j);
        if (m) bodies.push(m);
      }
    }
    bodies.sort((a, b) => b.depth - a.depth);
    if (renderer)
      renderer({
        bodies,
        sun,
        sunImage: star,
        corona,
        maps,
        width: W,
        height: H,
        pixelRatio: px,
        time: timer,
        camera,
      });
    labels(sun);
  }
  let speed = 1,
    starTime = 0,
    surfaceTime = 0;
  function loop(t) {
    scheduled = false;
    if (document.hidden || hidden || !renderer) return;
    // Throttle only ambient animation. Wheel and pointer events stop before
    // the camera finishes easing, and can arrive slower than the display.
    const idle = !dirty && !cameraMoving;
    if (idle && stopped) return;
    scheduleFrame();
    if (idle && !drag && t - last < 1000 / (focus ? 48 : 32) - 1) return;
    const delta = min(0.067, max(0.001, (t - last) / 1000));
    dirty = false;
    last = t;
    frame(delta);
  }
  // Pointer capture keeps a drag continuous when the cursor crosses a label.
  let drag = null,
    wasDrag = false,
    pinch = 0,
    startZoom = 1,
    pinchTarget = null;
  const fingers = new Map();
  function gap() {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  window.addEventListener('pointerdown', (e) => {
    approachPoint = null;
    wheelTime = -Infinity;
    const onScene = host.contains(e.target);
    if (
      hidden ||
      e.button !== 0 ||
      (!onScene && !(focus && e.pointerType === 'touch' && e.target.closest('#detail')))
    )
      return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    clearMotion();
    if (fingers.size > 1) {
      drag = null;
      wasDrag = true;
      pinch = max(1, gap());
      startZoom = zoom;
      const [a, b] = fingers.values();
      pinchTarget = canApproach() && closest((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 26);
      return;
    }
    if (!onScene) return;
    wasDrag = false;
    drag = { x: e.clientX, y: e.clientY, t: e.timeStamp, target: e.target };
  });
  window.addEventListener('pointermove', (e) => {
    if (approachPoint && Math.hypot(e.clientX - approachPoint.x, e.clientY - approachPoint.y) > 24)
      approachPoint = null;
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && fingers.size >= 2) {
      const ratio = gap() / pinch;
      if (pinchTarget && ratio >= 1.13 && canApproach()) {
        onPick(pinchTarget);
        pinch = 0;
      } else if (zoomTo(startZoom * ratio)) pinch = 0;
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!wasDrag && Math.hypot(dx, dy) < 5) return;
    if (!wasDrag) {
      try {
        host.setPointerCapture(e.pointerId);
      } catch {}
    }
    wasDrag = true;
    hover = '';
    const factor = TAU / (min(W, H) * (phone ? 1.83 : 1.55)),
      t = max(0.012, (e.timeStamp - drag.t) / 1000);
    const yaw = -dx * factor,
      pitch = dy * factor;
    velocityX = clamp(yaw / t, -2.5, 2.5);
    velocityY = clamp(pitch / t, -2, 2);
    rotateBy(yaw, pitch);
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.t = e.timeStamp;
  });
  function release(e) {
    if (!fingers.delete(e.pointerId)) return;
    if (drag && e.timeStamp - drag.t > 80) clearMotion();
    if (fingers.size < 2) pinch = 0;
    drag = null;
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('blur', () => {
    fingers.clear();
    pinch = 0;
    drag = null;
    clearMotion();
  });
  function canApproach() {
    return !focus && flight < 0.05 && !document.body.classList.contains('inHistory');
  }
  function closest(x, y, padding = 14) {
    let best = null,
      dist = Infinity;
    for (const d of objects) {
      if (!d.visible || d.el.style.visibility === 'hidden') continue;
      const r = Math.hypot(x - d.x, y - d.y) - d.r;
      if (r < dist) {
        dist = r;
        best = d.id;
      }
    }
    return dist < padding ? best : null;
  }
  // A trackpad can send many inertial deltas for a single gesture. Latch
  // its target at the start and stop consuming zoom after crossing views.
  let approachPoint = null,
    wheelTime = -Infinity,
    wheelDirection = 0,
    wheelTarget = null,
    wheelAmount = 0,
    wheelFinished = false,
    wheelX = 0,
    wheelY = 0;
  window.addEventListener(
    'wheel',
    (e) => {
      if (hidden || !e.deltaY || (!host.contains(e.target) && !(focus && e.target.closest('#detail'))))
        return;
      const card = e.target.closest('.fact');
      // The panel may slide under the stationary cursor during the flight.
      // Keep that gesture on the camera. Moving onto the text scrolls it normally.
      if (card && !approachPoint && !e.ctrlKey && card.scrollHeight > card.clientHeight + 1) return;
      e.preventDefault();
      const dy = e.deltaY * (e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? H : e.ctrlKey ? 4 : 1);
      const dir = Math.sign(dy);
      if (
        e.timeStamp - wheelTime > 180 ||
        dir !== wheelDirection ||
        Math.hypot(wheelX - e.clientX, wheelY - e.clientY) > 42
      ) {
        wheelTarget =
          dir < 0 &&
          canApproach() &&
          (e.target.closest('.bodyLabel')?.dataset.world || closest(e.clientX, e.clientY));
        wheelX = e.clientX;
        wheelY = e.clientY;
        wheelDirection = dir;
        wheelAmount = 0;
        wheelFinished = false;
      }
      wheelTime = e.timeStamp;
      if (wheelFinished) return;
      if (wheelTarget && canApproach()) {
        wheelAmount -= dy;
        if (wheelAmount >= 44) {
          onPick(wheelTarget);
          if (focus) approachPoint = { x: e.clientX, y: e.clientY };
          wheelFinished = true;
        }
        return;
      }
      wheelFinished = zoomTo(zoom * Math.exp(-clamp(dy, -210, 210) * 0.00225));
    },
    { passive: false },
  );
  window.addEventListener('resize', resize);
  drawSun();
  drawCorona();
  resize();
  function fallback() {
    if (gl) {
      const replacement = foreground.cloneNode(false);
      foreground.replaceWith(replacement);
      foreground = replacement;
      gl = null;
    }
    foreground.width = cv.width;
    foreground.height = cv.height;
    renderer = createSoftware(foreground);
    host.dataset.engine = 'software';
    invalidate();
  }
  async function start() {
    const imgs = await Promise.all(
      Array.from(
        { length: 11 },
        (_, k) =>
          new Promise((resolve) => {
            let im = new Image();
            im.onload = () => resolve(im);
            im.onerror = () => resolve(null);
            im.src = window.surfaceURL(k - 1);
          }),
      ),
    );
    galaxy = imgs.shift();
    maps.push(...imgs);
    background();
    try {
      gl = foreground.getContext('webgl2', {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        powerPreference: 'low-power',
      });
      if (!gl) fallback();
      else {
        renderer = createGPU(foreground, gl, maps, star, corona);
        host.dataset.engine = 'webgl2';
        foreground.addEventListener(
          'webglcontextlost',
          (e) => {
            e.preventDefault();
            fallback();
          },
          { once: true },
        );
      }
    } catch (e) {
      fallback();
    }
    frame(0.016);
    host.dataset.loaded = '1';
    scheduleFrame();
  }
  start();
  return {
    set,
    select,
    zoomBy(n) {
      const id = n > 1 && canApproach() && (hover || closest(screenX, screenY, 0));
      if (id) onPick(id);
      else zoomTo(zoom * n);
    },
    reset,
    highlight(ids) {
      pings = ids;
      invalidate();
    },
    pause(value) {
      stopped = value;
      invalidate();
    },
    hide(value) {
      hidden = value;
      invalidate();
    },
    rotate: rotateBy,
    expand(v) {
      full = v;
      zoom = 1;
      invalidate();
    },
    speed(v) {
      speed = v;
      invalidate();
    },
  };
}
