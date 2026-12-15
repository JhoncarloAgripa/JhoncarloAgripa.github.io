/* =====================================================================
   EZEEKIEL'S STUDIO — the paint and the code behind his art and coding tricks, and the props for his hello
   (js/chatbot.js flies him around and calls this; without this file he simply doesn't paint or write programs.)

   PAINTING: a canvas laid over a picture on the page. The picture itself is never changed, and its pixels are never
   read (browsers don't allow that when the page is opened straight from a folder): each brush stroke is coloured from
   a tiny copy of the picture, where one pixel is already the average colour of that spot.
   Nothing is saved or sent anywhere, and the paint always comes off again.
   ===================================================================== */
window.EzStudio = (() => {
  'use strict';
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (v) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
  const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

  /* ---------- Canvases and what can be done to a picture without reading its pixels ---------- */
  function sheet(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }
  const pen = (c) => c.getContext('2d');
  function copyOf(src) {
    const c = sheet(src.width, src.height);
    pen(c).drawImage(src, 0, 0);
    return c;
  }
  // Lay a colour (or another canvas) over a canvas with one of the canvas blend modes
  function blend(c, mode, what, alpha = 1) {
    const g = pen(c);
    g.save();
    g.globalCompositeOperation = mode;
    g.globalAlpha = alpha;
    if (typeof what === 'string') { g.fillStyle = what; g.fillRect(0, 0, c.width, c.height); } else g.drawImage(what, 0, 0, c.width, c.height);
    g.restore();
    return c;
  }
  // A small copy, n pixels wide. It's halved step by step, so each pixel is the average of the spot it stands for
  function shrink(src, n) {
    let c = src;
    while (c.width > n * 2) {
      const d = sheet(c.width / 2, c.height / 2), g = pen(d);
      g.imageSmoothingEnabled = true;
      g.drawImage(c, 0, 0, d.width, d.height);
      c = d;
    }
    const d = sheet(n, (n * src.height) / src.width), g = pen(d);
    g.imageSmoothingEnabled = true;
    g.drawImage(c, 0, 0, d.width, d.height);
    return d;
  }
  function blurred(src, px) {                        // down to a small copy and back up: a soft blur
    const s = shrink(src, Math.max(4, Math.round(src.width / px))), c = sheet(src.width, src.height), g = pen(c);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(s, 0, 0, c.width, c.height);
    return c;
  }
  const grayOf = (src) => blend(copyOf(src), 'saturation', '#808080');
  const richOf = (src, k = 0.4) => { const c = copyOf(src); return blend(c, 'overlay', src, k); };     // more contrast
  // Two inks: everything dark in one colour, everything light in the other
  function duotone(src, dark, light) {
    const c = grayOf(src);
    blend(c, 'overlay', copyOf(c), 0.9);
    blend(c, 'multiply', light);
    return blend(c, 'lighten', dark);
  }
  // Pencil lines: white wherever the picture is even, dark along every edge (px: how wide an edge may be)
  function pencilOf(src, px) {
    const gray = blend(blurred(grayOf(src), 2), 'lighten', '#191919');             // (the deepest blacks lifted: no speckles in a dark suit)
    const soft = blurred(blend(copyOf(gray), 'difference', '#ffffff'), px);
    const c = blend(copyOf(gray), 'color-dodge', soft), dark = copyOf(c);
    blend(c, 'multiply', dark);
    blend(c, 'multiply', dark);
    return blend(c, 'multiply', dark, 0.6);
  }
  // Only a soft oval of a canvas (round the face), fading out at its edge
  function ovalOf(src, x, y, rx, ry) {
    const m = sheet(src.width, src.height), g = pen(m), c = copyOf(src);
    g.translate(x, y);
    g.scale(rx, ry);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    r.addColorStop(0, '#000');
    r.addColorStop(0.7, '#000');
    r.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = r;
    g.fillRect(-1, -1, 2, 2);
    return blend(c, 'destination-in', m);
  }

  /* Where a picture sits in its box, and how much of it shows: the same sums the browser does for object-fit and
     object-position (the box's own pixels; "cover" hangs over the edges, "contain" leaves room around it) */
  function fit(img, w, h) {
    const cs = getComputedStyle(img), iw = img.naturalWidth, ih = img.naturalHeight;
    const k = (cs.objectFit === 'cover' ? Math.max : Math.min)(w / iw, h / ih);
    const [px, py] = (cs.objectPosition || '50% 50%').split(' ').map((v) => (/%$/.test(v) ? parseFloat(v) / 100 : 0.5));
    return { x: (w - iw * k) * px, y: (h - ih * k) * (py == null ? 0.5 : py), w: iw * k, h: ih * k };
  }

  /* Where the eyes are in a photo, as fractions of the whole image (left eye, right eye): that's all he needs to put a
     crown on a head or sunglasses on a nose. A photo that isn't listed gets doodles that don't need a face.
     New photo? Add a line: part of its file name, then both eyes (0 = left/top edge, 1 = right/bottom edge). */
  const FACES = [
    [/Agripa_Formal/i, [0.396, 0.404], [0.6, 0.404]]
  ];
  function eyesOf(img, at, x0, y0, k) {              // → the point between the eyes and the distance between them, in canvas px
    const f = FACES.find(([re]) => re.test(decodeURIComponent(img.currentSrc || img.src || '')));
    if (!f) return null;
    const p = (e) => ({ x: (at.x + e[0] * at.w - x0) * k, y: (at.y + e[1] * at.h - y0) * k }), a = p(f[1]), b = p(f[2]);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, e: Math.hypot(b.x - a.x, b.y - a.y) };
  }

  /* ---------- Brush marks ---------- */
  // One unit long and one unit thick: a rounded start, wavy sides and a ragged, bristly end
  let MARKS = null;
  function marks() {
    if (MARKS) return MARKS;
    MARKS = Array.from({ length: 9 }, () => {
      const p = new Path2D(), top = [], end = [], bottom = [];
      for (let i = 0; i <= 4; i++) top.push([lerp(-0.38, 0.34, i / 4), -0.46 + rnd(-0.06, 0.06)]);
      for (let i = 0; i <= 6; i++) end.push([i % 2 ? rnd(0.36, 0.44) : rnd(0.46, 0.56), lerp(-0.36, 0.36, i / 6)]);
      for (let i = 0; i <= 4; i++) bottom.push([lerp(0.34, -0.38, i / 4), 0.46 + rnd(-0.06, 0.06)]);
      p.moveTo(-0.5, 0);
      p.quadraticCurveTo(-0.52, -0.44, top[0][0], top[0][1]);
      top.concat(end, bottom).forEach(([x, y]) => p.lineTo(x, y));
      p.quadraticCurveTo(-0.52, 0.44, -0.5, 0);
      p.closePath();
      return p;
    });
    return MARKS;
  }
  // A stroke of thick paint in the colour of that spot (one pixel of the small copy, stretched over the whole mark)
  function stroke(g, src, W, H, d) {
    const sx = clamp(Math.floor((d.x / W) * src.width), 0, src.width - 1), sy = clamp(Math.floor((d.y / H) * src.height), 0, src.height - 1);
    g.save();
    g.translate(d.x, d.y);
    g.rotate(d.a);
    g.scale(d.L, d.T);
    g.clip(d.m);
    g.imageSmoothingEnabled = false;
    g.drawImage(src, sx, sy, 1, 1, -0.6, -0.6, 1.2, 1.2);
    if (d.tint) { g.globalAlpha = 0.09; g.fillStyle = d.tint; g.fillRect(-0.6, -0.6, 1.2, 1.2); g.globalAlpha = 1; }
    g.fillStyle = 'rgba(255, 255, 255, .12)';        // light on the ridges the bristles leave
    g.fillRect(-0.46, d.r1, 0.9, 0.09);
    g.fillStyle = 'rgba(0, 0, 0, .06)';
    g.fillRect(-0.46, d.r2, 0.92, 0.09);
    if (d.fine) {                                    // a careful stroke: some of the real detail of that spot comes through
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = d.k;
      const R = d.L, x = clamp(Math.floor(d.x - R), 0, W - 1), y = clamp(Math.floor(d.y - R), 0, H - 1), w = Math.min(W - x, Math.ceil(R * 2)), h = Math.min(H - y, Math.ceil(R * 2));
      g.drawImage(d.fine, x, y, w, h, x, y, w, h);
    }
    g.restore();
  }
  // Uncover a part of a finished layer, in the shape of a brush mark
  function uncover(g, layer, d) {
    const R = Math.max(d.L, d.T) * 0.62, x = Math.floor(d.x - R), y = Math.floor(d.y - R), s = Math.ceil(R * 2);
    const x0 = clamp(x, 0, layer.width), y0 = clamp(y, 0, layer.height), w = clamp(x + s, 0, layer.width) - x0, h = clamp(y + s, 0, layer.height) - y0;
    if (w <= 0 || h <= 0) return;
    g.save();
    g.translate(d.x, d.y);
    g.rotate(d.a);
    g.scale(d.L, d.T);
    g.clip(d.m);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(layer, x0, y0, w, h, x0, y0, w, h);
    g.restore();
  }

  /* ---------- The way his brush goes over the canvas ----------
     at(u): where the brush is at u (0…1), in fractions of the canvas, and which way it's heading;
     when(x, y): the moment it gets to a spot, so the paint appears right under the brush. */
  function rowsPath(n, x0 = 0, x1 = 1, y0 = 0, y1 = 1) {                  // back and forth, row by row, from the top down
    return {
      at(u) {
        const s = clamp(u, 0, 0.9999) * n, r = Math.floor(s), f = s - r, e = lerp(f, smooth(f), 0.35);
        const turn = f < 0.14 ? -0.5 * smooth((0.14 - f) / 0.14) : f > 0.86 ? 0.5 * smooth((f - 0.86) / 0.14) : 0;
        return { x: lerp(x0, x1, r % 2 ? 1 - e : e), y: lerp(y0, y1, (r + 0.5 + turn) / n), dir: r % 2 ? -1 : 1 };
      },
      when(x, y) {
        const f = clamp((x - x0) / (x1 - x0), 0, 1), r = clamp(Math.floor(((y - y0) / (y1 - y0)) * n), 0, n - 1);
        return (r + (r % 2 ? 1 - f : f)) / n;
      }
    };
  }
  function swirlPath(cx, cy, rx, ry, turns) {                            // round and round, inwards: the last touches on a face
    return {
      at(u) {
        const a = u * turns * TAU, q = 1 - u * 0.86;
        return { x: cx + Math.cos(a) * rx * q, y: cy + Math.sin(a) * ry * q, dir: Math.sin(a) < 0 ? 1 : -1 };
      },
      when(x, y) {
        const dx = (x - cx) / rx, dy = (y - cy) / ry, q = Math.min(1, Math.hypot(dx, dy)), a = (Math.atan2(dy, dx) / TAU + 1) % 1;
        return clamp((Math.round(((1 - q) / 0.86) * turns - a) + a) / turns, 0, 1);
      }
    };
  }

  /* ---------- Styles: each one is a few passes over the canvas ----------
     A pass: { ms, path, dabs: [{ u, go(g) }] }, with the dabs in the order the brush gets to them. */
  const TINTS = ['#ff7a59', '#ffd166', '#5ad1c8', '#6aa9ff', '#c792ea', '#ff8fb1'];
  // Spots all over an area, evenly spread but not in straight lines: each(x, y) in canvas px
  function spots(x0, y0, w, h, stepX, stepY, each) {
    const nx = Math.ceil(w / stepX), ny = Math.ceil(h / stepY);
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) each(clamp(x0 + (i + rnd(-0.45, 0.45) + (j % 2 ? 0.5 : 0)) * stepX, x0, x0 + w), clamp(y0 + (j + rnd(-0.4, 0.4)) * stepY, y0, y0 + h));
    }
  }
  const inOrder = (dabs) => dabs.sort((a, b) => a.u - b.u);

  const STYLES = {
    oil: {
      name: 'oil paint', medium: 'oil on pixels',
      passes(p) {
        const { W, H, eyes } = p, rich = richOf(p.base, 0.35);
        // which way a stroke runs: round the face, and in slow waves everywhere else
        const cx = eyes ? eyes.x : W / 2, cy = eyes ? eyes.y + eyes.e * 0.35 : H * 0.45, reach = eyes ? eyes.e * 1.9 : W * 0.4;
        const flow = (x, y) => {
          const wave = Math.sin(x / W * 5 + Math.cos(y / H * 4) * 1.5) * 0.8 - 0.5, round = Math.atan2(y - cy, x - cx) + Math.PI / 2;
          const k = Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (reach * reach));
          const s = lerp(Math.sin(wave * 2), Math.sin(round * 2), k), c = lerp(Math.cos(wave * 2), Math.cos(round * 2), k);
          return Math.atan2(s, c) / 2;
        };
        const layer = (n, len, thick, path, area, loose, fine) => {
          const src = shrink(rich, n), L = len * W, T = thick * W, dabs = [];
          const [x0, y0, w, h] = area || [0, 0, W, H];
          spots(x0, y0, w, h, L * 0.62, T * 0.66, (x, y) => {
            if (loose && loose(x, y)) return;
            const d = { x, y, L: L * rnd(0.8, 1.25), T: T * rnd(0.8, 1.2), a: flow(x, y) + rnd(-0.22, 0.22), m: pickOne(marks()), r1: rnd(-0.42, -0.1), r2: rnd(0.08, 0.38),
              tint: Math.random() < 0.45 ? pickOne(TINTS) : '', fine, k: 0.5 };
            d.u = clamp(path.when(x / W, y / H) + rnd(-0.02, 0.02), 0, 1);
            d.go = (g) => stroke(g, src, W, H, d);
            dabs.push(d);
          });
          return inOrder(dabs);
        };
        const big = rowsPath(6), mid = rowsPath(8), list = [
          { ms: 2500, path: big, say: 'Big shapes first… 🖌️', dabs: layer(13, 0.24, 0.085, big) },
          { ms: 3200, path: mid, say: 'Now with feeling! 🎨', dabs: layer(60, 0.085, 0.026, mid, null, null, copyOf(rich)) }
        ];
        if (eyes) {                                  // …and the face, with a tiny brush
          const { x, y, e } = eyes, rx = e * 1.55, ry = e * 2.1, yc = y + e * 0.05, round = swirlPath(x / W, yc / H, rx / W, ry / H, 4);
          list.push({ ms: 2800, path: round, say: 'Careful… the details… 🤏',
            dabs: layer(120, 0.034, 0.011, round, [x - rx, yc - ry, rx * 2, ry * 2], (px, py) => Math.hypot((px - x) / rx, (py - yc) / ry) > 1, ovalOf(rich, x, yc, rx, ry)) });
          list[list.length - 1].dabs.forEach((d) => { d.k = 0.62; });
        } else {
          const fine = rowsPath(9);
          list.push({ ms: 2800, path: fine, say: 'Careful… the details… 🤏', dabs: layer(90, 0.05, 0.016, fine, null, null, copyOf(rich)) });
        }
        return list;
      }
    },
    pop: {
      name: 'pop art', medium: 'four colours, one very tired robot', grid: true,
      passes(p) {
        const { W, H } = p, inks = [['#2a0a5e', '#ffd60a'], ['#7a0f3c', '#7bf1c0'], ['#0b2f7a', '#ff9ecb'], ['#6b1d00', '#7fdcff']];
        const layer = sheet(W, H), g = pen(layer);
        inks.forEach(([dark, light], i) => g.drawImage(duotone(p.base, dark, light), (i % 2) * (W / 2), Math.floor(i / 2) * (H / 2), W / 2, H / 2));
        return inks.map((_, i) => {
          const x0 = (i % 2) / 2, y0 = Math.floor(i / 2) / 2, path = rowsPath(3, x0, x0 + 0.5, y0, y0 + 0.5);
          return { ms: 1350, path, say: ['One…', 'Two…', 'Three…', 'FOUR! 🎨'][i], dabs: coverWith(p, layer, path, [x0 * W, y0 * H, W / 2, H / 2], 0.15, 0.085),
            end: (c) => c.drawImage(layer, x0 * W, y0 * H, W / 2, H / 2, x0 * W, y0 * H, W / 2, H / 2) };
        });
      }
    },
    sketch: {
      name: 'a pencil sketch', medium: 'pencil and a little watercolour',
      passes(p) {
        const { W, H } = p, paper = sheet(W, H), lines = pencilOf(p.base, Math.max(5, W / 90)), all = [0, 0, W, H];
        blend(paper, 'source-over', '#f7efdc');
        blend(lines, 'multiply', '#f7efdc');
        const tinted = copyOf(lines);
        blend(tinted, 'multiply', blend(blurred(richOf(p.base, 0.5), W / 80), 'screen', '#3d3935'), 0.8);
        const a = rowsPath(5), b = rowsPath(9), c = rowsPath(6);
        return [
          { ms: 1500, path: a, say: 'A fresh sheet of paper… 📄', dabs: coverWith(p, paper, a, all, 0.3, 0.13), end: (g) => g.drawImage(paper, 0, 0) },
          { ms: 3300, path: b, say: 'Scribble scribble… ✏️', dabs: coverWith(p, lines, b, all, 0.17, 0.02, -0.9), end: (g) => g.drawImage(lines, 0, 0) },
          { ms: 2300, path: c, say: 'And a splash of colour! 💧', dabs: coverWith(p, tinted, c, all, 0.2, 0.11), end: (g) => g.drawImage(tinted, 0, 0) }
        ];
      }
    },
    neon: {
      name: 'neon lights', medium: 'light on a dark page',
      passes(p) {
        const { W, H, eyes } = p, night = sheet(W, H), glow = blend(pencilOf(p.base, Math.max(4, W / 130)), 'difference', '#ffffff'), all = [0, 0, W, H];
        const ng = pen(night), bg = ng.createLinearGradient(0, 0, W * 0.4, H);
        bg.addColorStop(0, '#0b0620');
        bg.addColorStop(1, '#03110d');
        ng.fillStyle = bg;
        ng.fillRect(0, 0, W, H);
        const ink = sheet(W, H), ig = pen(ink), col = ig.createLinearGradient(0, 0, W, H);
        [['#34f5c5', 0], ['#38bdf8', 0.35], ['#c084fc', 0.65], ['#ff5fa2', 1]].forEach(([c, at]) => col.addColorStop(at, c));
        ig.fillStyle = col;
        ig.fillRect(0, 0, W, H);
        blend(glow, 'multiply', ink);
        const lit = copyOf(night), face = blend(blurred(p.base, 3), 'multiply', ink);
        blend(lit, 'lighter', eyes ? ovalOf(face, eyes.x, eyes.y + eyes.e * 0.25, eyes.e * 1.12, eyes.e * 1.5) : face, 0.3);      // (a little light on the face itself)
        blend(lit, 'lighter', blurred(glow, W / 60));
        blend(lit, 'lighter', glow);
        blend(lit, 'lighter', glow, 0.5);
        const a = rowsPath(5), b = rowsPath(9);
        return [
          { ms: 1700, path: a, say: 'Lights off… 🌑', dabs: coverWith(p, night, a, all, 0.3, 0.13), end: (g) => g.drawImage(night, 0, 0) },
          { ms: 4000, path: b, say: 'Neon on! ⚡', dabs: coverWith(p, lit, b, all, 0.12, 0.05), end: (g) => g.drawImage(lit, 0, 0) }
        ];
      }
    },
    pixel: {
      name: 'pixel art', medium: 'pixels, placed by hand',
      passes(p) {
        const { W, H } = p, rich = richOf(p.base, 0.55);
        return [[8, 1500, 'Really big pixels… 🟩', 4], [18, 2000, 'Smaller pixels… 🟨', 6], [46, 3000, 'Tiny pixels! Phew… 🟦', 9]].map(([n, ms, say, rows]) => {
          const src = shrink(rich, n), s = W / n, path = rowsPath(rows), dabs = [];
          for (let j = 0; j < Math.ceil(H / s); j++) {
            for (let i = 0; i < n; i++) {
              dabs.push({ u: clamp(path.when((i + 0.5) / n, ((j + 0.5) * s) / H) + rnd(-0.015, 0.015), 0, 1),
                go(g) {
                  g.imageSmoothingEnabled = false;
                  g.drawImage(src, i, Math.min(j, src.height - 1), 1, 1, i * s, j * s, s + 0.5, s + 0.5);
                  g.fillStyle = 'rgba(0, 0, 0, .05)';                      // (a whisper of a grid)
                  g.fillRect(i * s, (j + 1) * s - 1, s, 1);
                  g.fillRect((i + 1) * s - 1, j * s, 1, s);
                } });
            }
          }
          return { ms, path, say, dabs: inOrder(dabs) };
        });
      }
    },
    poly: {
      name: 'low poly', medium: 'a lot of triangles',
      passes(p) {
        const { W, H, eyes } = p, rich = richOf(p.base, 0.45);
        const mesh = (n, path, area, inside, fine, k) => {
          const src = shrink(rich, Math.round(n * 2.4)), [x0, y0, w, h] = area, s = w / n, rows = Math.ceil(h / s), dabs = [], pt = [];
          for (let j = 0; j <= rows; j++) {
            for (let i = 0; i <= n; i++) {
              const edge = i === 0 || j === 0 || i === n || j === rows;
              pt.push([x0 + (i + (edge ? 0 : rnd(-0.36, 0.36))) * s, y0 + (j + (edge ? 0 : rnd(-0.36, 0.36))) * s]);
            }
          }
          const tri = (a, b, c) => {
            const x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3;
            if (inside && !inside(x, y)) return;
            const out = [a, b, c].map(([px, py]) => { const d = Math.hypot(px - x, py - y) || 1; return [px + (px - x) / d, py + (py - y) / d]; });   // (a hair bigger: no gaps)
            dabs.push({ u: clamp(path.when(x / W, y / H) + rnd(-0.015, 0.015), 0, 1),
              go(g) {
                const sx = clamp(Math.floor((x / W) * src.width), 0, src.width - 1), sy = clamp(Math.floor((y / H) * src.height), 0, src.height - 1);
                g.save();
                g.beginPath();
                out.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
                g.closePath();
                g.clip();
                g.imageSmoothingEnabled = false;
                g.drawImage(src, sx, sy, 1, 1, x - s * 2, y - s * 2, s * 4, s * 4);
                if (fine) {
                  const bx = clamp(Math.floor(x - s * 1.5), 0, W - 1), by = clamp(Math.floor(y - s * 1.5), 0, H - 1), bw = Math.min(W - bx, Math.ceil(s * 3)), bh = Math.min(H - by, Math.ceil(s * 3));
                  g.globalAlpha = k;
                  g.drawImage(fine, bx, by, bw, bh, bx, by, bw, bh);
                }
                g.restore();
              } });
          };
          const at = (i, j) => pt[j * (n + 1) + i];
          for (let j = 0; j < rows; j++) {
            for (let i = 0; i < n; i++) {
              const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
              if ((i + j) % 2) { tri(a, b, d); tri(a, d, c); } else { tri(a, b, c); tri(b, d, c); }
            }
          }
          return inOrder(dabs);
        };
        const a = rowsPath(5), b = rowsPath(7), all = [0, 0, W, H], list = [
          { ms: 1700, path: a, say: 'Triangles! 🔺', dabs: mesh(6, a, all) },
          { ms: 2600, path: b, say: 'More triangles! 🔺🔺', dabs: mesh(22, b, all, null, copyOf(rich), 0.22) }
        ];
        if (eyes) {
          const { x, y, e } = eyes, rx = e * 1.5, ry = e * 1.95, yc = y + e * 0.05, round = swirlPath(x / W, yc / H, rx / W, ry / H, 4);
          list.push({ ms: 2600, path: round, say: 'ALL the triangles! 🔺🔺🔺', dabs: mesh(30, round, [x - rx, yc - ry, rx * 2, ry * 2], (px, py) => Math.hypot((px - x) / rx, (py - yc) / ry) < 1, ovalOf(rich, x, yc, rx, ry), 0.5) });
        }
        return list;
      }
    }
  };
  // Brush marks that uncover a finished layer, all over an area (fractions of the width: how long and how thick)
  function coverWith(p, layer, path, area, len, thick, angle) {
    const { W, H } = p, L = len * W, T = thick * W, dabs = [];
    spots(area[0], area[1], area[2], area[3], L * 0.5, T * 0.55, (x, y) => {
      const d = { x, y, L: L * rnd(0.85, 1.25), T: T * rnd(0.85, 1.25), a: (angle == null ? rnd(-0.35, 0.35) : angle + rnd(-0.25, 0.25)), m: pickOne(marks()) };
      // (a mark near the edge of its panel doesn't spill into the next one)
      d.x = clamp(d.x, area[0] + (area[2] < W ? L * 0.5 : 0), area[0] + area[2] - (area[2] < W ? L * 0.5 : 0));
      d.u = clamp(path.when(x / W, y / H) + rnd(-0.02, 0.02), 0, 1);
      d.go = (g) => uncover(g, layer, d);
      dabs.push(d);
    });
    return inOrder(dabs);
  }

  /* ---------- Doodles: drawn on the finished painting, in one go, with a fat brush ----------
     Points are in "eyes": (0, 0) is between the eyes and 1 is the distance between them (so −1.7 is the top of the hair
     and 1 is the mouth). Always cheerful, never mean, and gone again a moment later.
     A stroke: { pts, col, w (thickness), w2 (thickness at its end), fill, closed, raw (don't round the corners) } */
  const arc = (cx, cy, rx, ry, a0, a1, n = 28) => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
  const dot = (x, y, r, col) => ({ pts: arc(x, y, r * 0.5, r * 0.5, 0, TAU, 10), col, w: r, closed: true, fill: col, raw: true });
  const heart = (x, y, s, col) => ({ pts: [[0, 0.95], [-0.62, 0.45], [-1, 0], [-0.94, -0.55], [-0.5, -0.8], [-0.12, -0.6], [0, -0.28], [0.12, -0.6], [0.5, -0.8], [0.94, -0.55], [1, 0], [0.62, 0.45], [0, 0.95]]
    .map(([a, b]) => [x + a * s, y + b * s]), col: '#fff', w: s * 0.22, closed: true, fill: col });
  const star = (x, y, s, col, line = '#7c2d12') => ({ pts: Array.from({ length: 11 }, (_, i) => { const a = -Math.PI / 2 + (i * TAU) / 10, r = i % 2 ? 0.45 : 1; return [x + Math.cos(a) * r * s, y + Math.sin(a) * r * s]; }),
    col: line, w: s * 0.2, closed: true, fill: col, raw: true });
  const DOODLES = {
    crown: { say: 'Every king needs a crown! 👑', face: true, strokes: () => [
      { pts: [[-0.9, -1.36], [-1.06, -2.02], [-0.54, -1.7], [0, -2.22], [0.54, -1.7], [1.06, -2.02], [0.9, -1.36], [0.5, -1.27], [0, -1.24], [-0.5, -1.27], [-0.9, -1.36]], col: '#7c2d12', w: 0.085, closed: true, fill: '#fbbf24', raw: true },
      dot(-0.5, -1.45, 0.15, '#f43f5e'), dot(0, -1.43, 0.17, '#38bdf8'), dot(0.5, -1.45, 0.15, '#22c55e'),
      dot(-1.06, -2.06, 0.13, '#fde68a'), dot(0, -2.25, 0.13, '#fde68a'), dot(1.06, -2.06, 0.13, '#fde68a')] },
    shades: { say: 'Now THAT is cool. 😎', face: true, strokes: () => [
      { pts: [[-1.24, -0.16], [-0.98, -0.14]], col: '#0b0f0e', w: 0.1 },
      { pts: [[-0.98, -0.2], [-0.1, -0.16], [-0.14, 0.14], [-0.36, 0.36], [-0.7, 0.36], [-0.92, 0.16], [-0.98, -0.2]], col: '#0b0f0e', w: 0.09, closed: true, fill: '#111827', raw: true },
      { pts: [[-0.1, -0.1], [0, -0.14], [0.1, -0.1]], col: '#0b0f0e', w: 0.1 },
      { pts: [[0.1, -0.16], [0.98, -0.2], [0.92, 0.16], [0.7, 0.36], [0.36, 0.36], [0.14, 0.14], [0.1, -0.16]], col: '#0b0f0e', w: 0.09, closed: true, fill: '#111827', raw: true },
      { pts: [[0.98, -0.14], [1.24, -0.16]], col: '#0b0f0e', w: 0.1 },
      { pts: [[-0.78, 0.16], [-0.58, -0.06]], col: '#f8fafc', w: 0.07 }, { pts: [[0.3, 0.16], [0.5, -0.06]], col: '#f8fafc', w: 0.07 }] },
    moustache: { say: 'Oh là là, très chic! 🤵', face: true, strokes: () => [1, -1].map((s) => (
      { pts: [[0, 0.66], [0.2, 0.58], [0.42, 0.66], [0.62, 0.8], [0.86, 0.82], [1.04, 0.68], [1.02, 0.48], [0.86, 0.44], [0.8, 0.56]].map(([x, y]) => [x * s, y]), col: '#1f130c', w: 0.23, w2: 0.06 })) },
    'party-hat': { say: 'Party time! 🥳', face: true, strokes: () => [
      { pts: [[-0.64, -1.36], [0.08, -2.22], [0.6, -1.3], [0.3, -1.2], [-0.1, -1.19], [-0.45, -1.26], [-0.64, -1.36]], col: '#9d174d', w: 0.08, closed: true, fill: '#f472b6', raw: true },
      { pts: [[-0.33, -1.66], [0, -1.58], [0.34, -1.7]], col: '#fde047', w: 0.09 }, { pts: [[-0.14, -1.91], [0.06, -1.86], [0.22, -1.95]], col: '#38bdf8', w: 0.08 },
      dot(-0.2, -1.42, 0.13, '#4ade80'), dot(0.24, -1.42, 0.13, '#fff'), dot(0.08, -2.22, 0.2, '#fde047'),
      dot(-1.6, -1.8, 0.11, '#4ade80'), dot(-1.3, -2.15, 0.1, '#38bdf8'), dot(1.35, -2.0, 0.11, '#fb923c'), dot(1.7, -1.5, 0.1, '#f472b6')] },
    headphones: { say: 'Coding needs good music! 🎧', face: true, strokes: () => [
      { pts: arc(0, -0.1, 1.36, 1.86, Math.PI, TAU), col: '#0f172a', w: 0.17 },
      { pts: arc(0, -0.1, 1.36, 1.86, Math.PI * 1.06, TAU * 0.97), col: '#34d399', w: 0.06 },
      ...[-1, 1].map((s) => ({ pts: [[1.22, -0.3], [1.5, -0.24], [1.62, 0.08], [1.5, 0.42], [1.22, 0.48], [1.22, -0.3]].map(([x, y]) => [x * s, y]), col: '#0f172a', w: 0.09, closed: true, fill: '#34d399' }))] },
    halo: { say: 'An angel… mostly. 😇', face: true, strokes: () => [
      { pts: arc(0, -2.02, 0.92, 0.24, -0.4, TAU - 0.4), col: '#b45309', w: 0.19 }, { pts: arc(0, -2.02, 0.92, 0.24, -0.4, TAU - 0.4), col: '#fde047', w: 0.11 },
      { pts: [[-1.35, -2.1], [-1.6, -2.2]], col: '#fef9c3', w: 0.07 }, { pts: [[1.35, -2.1], [1.6, -2.2]], col: '#fef9c3', w: 0.07 }, { pts: [[0, -2.36], [0, -2.5]], col: '#fef9c3', w: 0.07 }] },
    hearts: { say: 'Somebody is a fan! 💚', strokes: (f) => [heart(f.l + 0.5, f.t + 0.7, 0.3, '#f43f5e'), heart(f.r - 0.55, f.t + 0.95, 0.24, '#f472b6'), heart(f.r - 0.45, f.t + 2.2, 0.17, '#fb7185')] },
    stars: { say: 'Five stars! ⭐', strokes: (f) => [star(f.l + 0.5, f.t + 0.55, 0.32, '#fde047'), star(f.r - 0.55, f.t + 0.65, 0.26, '#facc15'), star(f.r - 0.4, f.t + 1.6, 0.16, '#fef08a')] },
    aplus: { say: 'A+! Top of the class! 💯', plain: true, strokes: (f) => {
      const x = f.r - 1.75, y = f.b - 0.45, c = '#dc2626';
      return [{ pts: [[x, y], [x + 0.36, y - 1.05], [x + 0.74, y]], col: c, w: 0.13, raw: true }, { pts: [[x + 0.16, y - 0.38], [x + 0.6, y - 0.38]], col: c, w: 0.12 },
        { pts: [[x + 0.95, y - 0.72], [x + 1.4, y - 0.72]], col: c, w: 0.12 }, { pts: [[x + 1.175, y - 0.95], [x + 1.175, y - 0.5]], col: c, w: 0.12 },
        { pts: arc(x + 0.66, y - 0.46, 1.1, 0.82, -0.6, TAU - 0.35, 36), col: c, w: 0.09 }];
    } }
  };
  // His signature in the corner: "EZ" and a swoosh under it
  const SIGNATURE = (x, y, s, col) => [
    { pts: [[0.42, 0.04], [0.1, 0.02], [0, 0.22], [0.2, 0.44], [0.02, 0.6], [0.04, 0.92], [0.44, 0.94]], col, w: 0.13 },
    { pts: [[0.62, 0.08], [1.08, 0.06], [0.62, 0.92], [1.16, 0.9]], col, w: 0.13, raw: true },
    { pts: [[-0.1, 1.22], [0.5, 1.12], [1.3, 1.2], [1.5, 1.08]], col, w: 0.09, w2: 0.03 }
  ].map((k) => Object.assign(k, { pts: k.pts.map(([a, b]) => [x + a * s, y + b * s]), w: k.w * s, w2: (k.w2 || k.w) * s }));

  // A few points → many, close together, with the corners rounded off (Catmull-Rom), and how far along each one is
  function dense(pts, raw, step) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
      for (let j = 0; j < n; j++) {
        const t = j / n, t2 = t * t, t3 = t2 * t;
        out.push(raw ? [lerp(p1[0], p2[0], t), lerp(p1[1], p2[1], t)] : [0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3)));
      }
    }
    out.push(pts[pts.length - 1].slice());
    return out;
  }
  /* Some strokes as one pass of his brush: { ms, at(u), go(u), colour(u) }. Between two strokes the brush hops over. */
  function linePass(g, W, H, strokes, speed) {
    const HOP = W * 0.12, runs = [];
    let total = 0;
    strokes.forEach((s) => {
      const pts = dense(s.pts, s.raw, 3), len = pts.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
      if (runs.length) total += HOP;
      runs.push({ s, pts, from: total, to: total + Math.max(len, W * 0.02), done: 0 });
      total += Math.max(len, W * 0.02);
    });
    const draw = (r, a, b) => {                      // points a…b of a stroke
      const { s, pts } = r;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.strokeStyle = s.col;
      if (s.w2 == null || s.w2 === s.w) {
        g.lineWidth = s.w;
        g.beginPath();
        g.moveTo(pts[a][0], pts[a][1]);
        for (let i = a + 1; i <= b; i++) g.lineTo(pts[i][0], pts[i][1]);
        g.stroke();
        return;
      }
      for (let i = a + 1; i <= b; i++) {             // (it gets thinner towards the end)
        g.lineWidth = lerp(s.w, s.w2, i / (pts.length - 1));
        g.beginPath();
        g.moveTo(pts[i - 1][0], pts[i - 1][1]);
        g.lineTo(pts[i][0], pts[i][1]);
        g.stroke();
      }
    };
    const finish = (r) => {
      if (r.s.fill) {
        g.fillStyle = r.s.fill;
        g.beginPath();
        r.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
        g.fill();
        draw(r, 0, r.pts.length - 1);
      }
    };
    const runAt = (d) => runs.find((r) => d <= r.to) || runs[runs.length - 1];
    let px = 0;
    return {
      ms: clamp((total / W) * speed, 700, 5200),
      at(u) {
        const d = clamp(u, 0, 1) * total, r = runAt(d), k = clamp((d - r.from) / (r.to - r.from), 0, 1);
        let p = r.pts[Math.round(k * (r.pts.length - 1))];
        const i = runs.indexOf(r);
        if (d < r.from && i > 0) { const q = runs[i - 1].pts, t = smooth(1 - (r.from - d) / HOP); p = [lerp(q[q.length - 1][0], r.pts[0][0], t), lerp(q[q.length - 1][1], r.pts[0][1], t)]; }
        const dir = p[0] - px;
        px = p[0];
        return { x: p[0] / W, y: p[1] / H, dir, lift: d < r.from };
      },
      go(u) {
        const d = clamp(u, 0, 1) * total;
        runs.forEach((r) => {
          if (d < r.from || r.over) return;
          const to = Math.round(clamp((d - r.from) / (r.to - r.from), 0, 1) * (r.pts.length - 1));
          if (to > r.done) { draw(r, r.done, to); r.done = to; }
          if (d >= r.to || u >= 1) { r.over = true; finish(r); }
        });
      },
      colour: (u) => runAt(clamp(u, 0, 1) * total).s.col
    };
  }

  /** Start a painting over a picture. box: the element the picture fills (the canvas goes into it, over the picture).
      → { el, style, medium, passes, go(i, u), doodle(name), sign(), wash(u) } or null if there's nothing to paint. */
  function start(img, box, want) {
    const bw = box ? box.clientWidth : 0, bh = box ? box.clientHeight : 0;
    if (!img || !img.complete || !img.naturalWidth || bw < 60 || bh < 60) return null;
    const at = fit(img, bw, bh), x0 = Math.max(0, at.x), y0 = Math.max(0, at.y);
    const vw = Math.min(bw, at.x + at.w) - x0, vh = Math.min(bh, at.y + at.h) - y0;
    const k = Math.min(clamp(window.devicePixelRatio || 1, 1.5, 2), 780 / vw), W = Math.round(vw * k), H = Math.round(vh * k);
    const el = sheet(W, H), g = pen(el), base = sheet(W, H);
    pen(base).drawImage(img, (at.x - x0) * k, (at.y - y0) * k, at.w * k, at.h * k);
    el.className = 'ez-canvas';
    el.setAttribute('aria-hidden', 'true');
    Object.assign(el.style, { left: (x0 / bw) * 100 + '%', top: (y0 / bh) * 100 + '%', width: (vw / bw) * 100 + '%', height: (vh / bh) * 100 + '%' });
    const style = STYLES[want] ? want : pickOne(Object.keys(STYLES)), eyes = eyesOf(img, at, x0, y0, k);
    const p = { W, H, base, eyes }, passes = STYLES[style].passes(p), seen = passes.map(() => 0);
    let wet = null;
    // Doodles are measured in "eyes"; a picture without a known face gets a ruler of its own, from its middle
    const ruler = eyes || { x: W / 2, y: H / 2, e: W / (W > H ? 8 : 5) };
    const edges = (r, w, h, ox, oy) => ({ l: (ox - r.x) / r.e, r: (ox + w - r.x) / r.e, t: (oy - r.y) / r.e, b: (oy + h - r.y) / r.e });
    const placed = (name, r, f) => DOODLES[name].strokes(f).map((s) => Object.assign({}, s, { pts: s.pts.map(([x, y]) => [r.x + x * r.e, r.y + y * r.e]), w: s.w * r.e, w2: s.w2 == null ? undefined : s.w2 * r.e }));
    return {
      el, style, title: STYLES[style].name, medium: STYLES[style].medium, face: !!eyes, grid: !!STYLES[style].grid,
      passes: passes.map((q) => ({ ms: q.ms, at: q.path.at, say: q.say })),
      /** Paint pass i as far as u (0…1). */
      go(i, u) {
        const q = passes[i];
        if (!q) return;
        while (seen[i] < q.dabs.length && (q.dabs[seen[i]].u <= u || u >= 1)) q.dabs[seen[i]++].go(g);
        if (u >= 1 && q.end) q.end(g);
      },
      /** A doodle on top, as one more pass: { ms, at(u), go(u), colour(u), say }. Pop art has four faces: each one gets its own. */
      doodle(name) {
        const faces = Object.keys(DOODLES).filter((n) => DOODLES[n].face), plain = eyes ? ['hearts', 'stars'] : ['aplus', 'hearts', 'stars'];
        const ok = DOODLES[name] && (eyes || !DOODLES[name].face);
        if (STYLES[style].grid && eyes && (!ok || DOODLES[name].face)) {
          const four = ok ? [name, name, name, name] : ['crown', 'shades', 'moustache', 'party-hat'];
          const strokes = four.flatMap((n, i) => placed(n, { x: eyes.x / 2 + (i % 2) * (W / 2), y: eyes.y / 2 + Math.floor(i / 2) * (H / 2), e: eyes.e / 2 }, {}));
          return Object.assign(linePass(g, W, H, strokes, 330), ok ? { say: DOODLES[name].say, name } : { say: 'One of each! 👑😎🤵🥳', name: 'all four' });
        }
        const n = ok ? name : pickOne(eyes ? faces.concat(plain) : plain);
        return Object.assign(linePass(g, W, H, placed(n, ruler, edges(ruler, W, H, 0, 0)), 620), { say: DOODLES[n].say, name: n });
      },
      /** His signature in the bottom-right corner, as one more pass. */
      sign() {
        const s = W * (W > H ? 0.055 : 0.085);
        return linePass(g, W, H, SIGNATURE(W - s * 1.95, H - s * 1.75, s, eyes ? '#fef3c7' : '#b45309'), 900);
      },
      /** Wash the paint off: u from 0 to 1. It runs down in streaks, and the real picture is underneath, as it always was. */
      wash(u) {
        if (!wet) {
          const n = 56, a = rnd(0, TAU), b = rnd(0, TAU);
          wet = { src: copyOf(el), n, late: Array.from({ length: n }, (_, i) => clamp(0.22 + Math.sin(i * 0.31 + a) * 0.11 + Math.sin(i * 0.83 + b) * 0.08 + rnd(-0.05, 0.05), 0, 0.45)) };
        }
        g.clearRect(0, 0, W, H);
        const sw = W / wet.n;
        for (let i = 0; i < wet.n; i++) {
          const t = clamp((u - wet.late[i]) / 0.55, 0, 1), y = t * t * H * 1.04;
          if (y < H) g.drawImage(wet.src, i * sw, 0, sw, H - y, i * sw, y, sw + 0.6, H - y);
        }
      }
    };
  }

  /* ---------- Doodles in the air: lines of light he draws with his brush, and then they come alive ----------
     Lines on a 100 × 100 grid, in the order he draws them (how each one comes alive is in js/chatbot.js) */
  const AIR = {
    heart: { col: '#fb7185', d: ['M50 86C14 60 4 38 20 22C34 10 48 20 50 34C52 20 66 10 80 22C96 38 86 60 50 86'] },
    star: { col: '#fde047', d: ['M50 8L61.5 38L93 39.5L68 59.5L77 90L50 72.5L23 90L32 59.5L7 39.5L38.5 38L50 8'] },
    smiley: { col: '#facc15', d: ['M50 8A42 42 0 1 1 49.8 8', 'M36 36V46', 'M64 36V46', 'M28 58Q50 84 72 58'] },
    cat: { col: '#7dd3fc', d: ['M20 46L22 12L42 28Q50 26 58 28L78 12L80 46Q82 86 50 88Q18 86 20 46', 'M36 48V56', 'M64 48V56', 'M46 64H54L50 69L46 64', 'M50 69Q46 77 40 72', 'M50 69Q54 77 60 72', 'M27 62L6 56', 'M27 69L8 74', 'M73 62L94 56', 'M73 69L92 74'] },
    rocket: { col: '#a5b4fc', d: ['M50 4Q72 26 67 64H33Q28 26 50 4', 'M50 26A9 9 0 1 1 49.9 26', 'M32 46L16 70L34 64', 'M68 46L84 70L66 64', 'M42 66Q40 84 50 96Q60 84 58 66'] },
    butterfly: { col: '#c084fc', d: ['M50 40C34 4 2 8 8 36C11 52 34 54 50 48', 'M50 48C30 52 14 62 22 80C30 94 48 78 50 58', 'M50 40C66 4 98 8 92 36C89 52 66 54 50 48', 'M50 48C70 52 86 62 78 80C70 94 52 78 50 58', 'M50 34V70', 'M50 34Q46 22 38 20', 'M50 34Q54 22 62 20'] }
  };

  /* ---------- His code editor: what's on the screen while he writes a program ----------
     One state, two screens: the 3D laptop on the first page (js/scene.js draws it) or a little window beside him (code()).
     state: { file, lines: ['const x = 1;'], row, col (the caret), bad: [row, from, to] (a red squiggle), out, kind: '' | 'run' | 'err' | 'ok' } */
  const INK = { text: '#e6f4ee', word: '#2dd4bf', str: '#bef264', num: '#fbbf24', call: '#7dd3fc', note: '#6b8f82' };
  const WORDS = /^(const|let|var|while|for|of|if|else|return|true|false|new|function)$/;
  /** A line of code as coloured pieces: [[text, colour], …] (the pieces put together are exactly the line). */
  function pieces(line) {
    return line.split(/(\/\/.*|"[^"]*"?|\b\d+(?:\.\d+)?\b|[A-Za-z_$][\w$]*)/).filter(Boolean).map((t, i, all) => [t,
      /^\/\//.test(t) ? INK.note : t[0] === '"' ? INK.str : /^\d/.test(t) ? INK.num : WORDS.test(t) ? INK.word : /^[A-Za-z_$]/.test(t) && /^\(/.test(all[i + 1] || '') ? INK.call : INK.text]);
  }
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  /** The little window beside him, as HTML. */
  function code(st) {
    const line = (text, r) => {
      let at = 0, html = '';
      const mark = (a, b) => st.bad && st.bad[0] === r && b > st.bad[1] && a < st.bad[2];
      pieces(text).forEach(([t, col]) => {
        let s = t;
        if (st.row === r && st.col > at && st.col < at + t.length) {      // (the caret is inside this piece)
          const k = st.col - at;
          html += `<i style="color:${col}">${esc(s.slice(0, k))}</i><b></b>`;
          s = s.slice(k);
        } else if (st.row === r && st.col === at) html += '<b></b>';
        html += `<i${mark(at, at + t.length) ? ' class="bad"' : ''} style="color:${col}">${esc(s)}</i>`;
        at += t.length;
      });
      if (st.row === r && st.col >= at) html += '<b></b>';
      return `<span class="ln"><u>${r + 1}</u><span>${html || ' '}</span></span>`;
    };
    return `<span class="bar"><i></i><i></i><i></i><em>${esc(st.file)}</em><strong${st.kind === 'run' ? ' class="on"' : ''}>▶ Run</strong></span>` +
      `<span class="src">${st.lines.map(line).join('')}</span><span class="out ${esc(st.kind || '')}">${esc(st.out || '') || '&nbsp;'}</span>`;
  }

  /* ---------- What he needs to say hello (the entrances themselves are in js/chatbot.js: ANTICS hello-…) ---------- */
  const PROPS = {
    // a present: the box, and the lid with its bow
    box: '<svg viewBox="0 0 100 76"><path d="M3 2H97L93 70Q92.6 75 88 75H12Q7.4 75 7 70Z" fill="#fb7185" stroke="#881337" stroke-width="2"/><path d="M3 2H97L96.2 13H3.8Z" fill="#881337" opacity=".38"/>' +
      '<g fill="#fff" opacity=".4"><circle cx="21" cy="31" r="4.4"/><circle cx="79" cy="27" r="4.4"/><circle cx="26" cy="57" r="4.4"/><circle cx="75" cy="55" r="4.4"/></g>' +
      '<path d="M41 2H59V75H41Z" fill="#fde047" stroke="#a16207" stroke-width="1.5"/></svg>',
    lid: '<svg viewBox="0 0 112 46"><path d="M56 23C44 1 17-1 20 13C22 25 44 25 56 23Z" fill="#facc15" stroke="#a16207" stroke-width="1.7"/><path d="M56 23C68 1 95-1 92 13C90 25 68 25 56 23Z" fill="#facc15" stroke="#a16207" stroke-width="1.7"/>' +
      '<rect x="1.2" y="22" width="109.6" height="22.6" rx="4.5" fill="#f43f5e" stroke="#881337" stroke-width="2"/><path d="M46 22H66V44.6H46Z" fill="#fde047" stroke="#a16207" stroke-width="1.5"/>' +
      '<circle cx="56" cy="21.5" r="6.8" fill="#fef08a" stroke="#a16207" stroke-width="1.7"/></svg>',
    // a top hat, upside down: things come out of it
    hat: '<svg viewBox="0 0 100 84"><path d="M20 17L27 74Q28 82.5 36 82.5H64Q72 82.5 73 74L80 17Z" fill="#1e1b4b" stroke="#a5b4fc" stroke-width="1.7"/><path d="M21.8 31Q50 41 78.2 31L76.8 43Q50 53 23.2 43Z" fill="#f43f5e"/>' +
      '<path d="M31 47L35 76" stroke="#6366f1" stroke-width="3" stroke-linecap="round" opacity=".55"/><ellipse cx="50" cy="16" rx="47.5" ry="13" fill="#312e81" stroke="#a5b4fc" stroke-width="1.7"/>' +
      '<ellipse cx="50" cy="16" rx="31.5" ry="7.6" fill="#05030f" stroke="#818cf8" stroke-width="1.4"/></svg>',
    // a parachute: striped, with its strings down to his hands
    chute: '<svg viewBox="0 0 120 100"><path d="M5 49L60 98M23.5 49L60 98M41.5 49L60 98M78.5 49L60 98M96.5 49L60 98M115 49L60 98" stroke="#e2e8f0" stroke-width="1" opacity=".8"/>' +
      '<path d="M4 50C4 18 30 3 60 3S116 18 116 50Q106 42 97 50Q88 42 79 50Q69.5 42 60 50Q50.5 42 41 50Q32 42 23 50Q14 42 4 50Z" fill="#fb7185" stroke="#881337" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M60 3C36 8 24 26 23 50Q32 42 41 50C42 28 48 12 60 3ZM60 3C59 18 59 34 60 50Q69.5 42 79 50C78 28 72 12 60 3ZM60 3C84 8 96 26 97 50Q106 42 116 50C116 18 90 3 60 3Z" fill="#fef9c3"/>' +
      '<path d="M16 27Q27 11 46 7.5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".5"/></svg>',
    // BONK! (a comic-book star)
    bonk: '<svg viewBox="0 0 130 96"><path d="M64 2L75 21L96 8L95 30L124 28L106 46L128 60L101 63L108 84L84 74L72 94L60 75L37 90L36 68L6 72L24 54L2 40L29 37L18 16L45 24Z" fill="#fde047" stroke="#be123c" stroke-width="3.4" stroke-linejoin="round"/>' +
      '<text x="64" y="59" text-anchor="middle" transform="rotate(-7 64 50)" fill="#be123c">BONK!</text></svg>'
  };
  /* His handwriting, for a finger on foggy glass: each letter is its width and the lines it's made of (y: 6 the top of an h,
     43 the top of an e, 92 the line he writes on, 120 the tail of a g) */
  const HAND = {
    H: [46, 'M5 8V92', 'M41 8V92', 'M5 50H41'], e: [42, 'M5 68H38Q38 43 22 43Q5 43 5 68Q5 93 24 93Q33 93 38 84'], l: [15, 'M5 8V82Q5 92 14 92'], o: [40, 'M20 43A15.5 25 0 1 1 19.9 43'], '!': [10, 'M5 10V66', 'M5 90V91.4'],
    i: [10, 'M5 45V92', 'M5 25V26.4'], a: [42, 'M37 53Q32 43 21 43Q5 43 5 68Q5 93 21 93Q37 93 37 68V45V92'], g: [42, 'M37 53Q32 43 21 43Q5 43 5 68Q5 92 21 92Q37 92 37 68V45V102Q37 120 20 120Q10 120 6 113'],
    n: [40, 'M5 45V92', 'M5 63Q8 43 21 43Q35 43 35 63V92'], ' ': [20]
  };
  // The lines of a letter, moved dx to the right
  const moved = (d, dx) => d.replace(/([MVHQA])([^MVHQA]*)/g, (m, c, rest) => c + rest.trim().split(/[\s,]+/).map(Number)
    .map((n, i) => +(c === 'V' || (c === 'A' ? i !== 5 : c !== 'H' && i % 2) ? n : n + dx).toFixed(1)).join(' '));
  /** A word in his handwriting: { w, h (its size in units), d (its lines, in the order he writes them), feet (where its straight lines end: drops run down from there) }. */
  function handwriting(word) {
    const d = [], feet = [];
    let x = 6;
    for (const ch of word) {
      const [w, ...lines] = HAND[ch] || HAND[' '];
      lines.forEach((l) => d.push(moved(l, x)));
      if (/^[Hlin]$/.test(ch)) feet.push(x + 5);
      x += w + 11;
    }
    return { w: x - 5, h: 126, d, feet };
  }
  // Hello, all over the world (his hello machine stops on the one in the visitor's own language)
  const HELLO_IN = {
    en: 'Hello!', tl: 'Kumusta!', fil: 'Kumusta!', ceb: 'Kumusta!', es: '¡Hola!', fr: 'Bonjour!', it: 'Ciao!', de: 'Hallo!', pt: 'Olá!', nl: 'Hoi!', ja: 'こんにちは!', ko: '안녕하세요!', zh: '你好!', vi: 'Xin chào!', th: 'สวัสดี!',
    id: 'Halo!', ms: 'Hai!', hi: 'नमस्ते!', bn: 'হ্যালো!', ta: 'வணக்கம்!', ur: 'سلام!', ar: 'مرحبا!', fa: 'سلام!', he: 'שלום!', tr: 'Merhaba!', ru: 'Привет!', uk: 'Привіт!', pl: 'Cześć!', cs: 'Ahoj!', sk: 'Ahoj!', ro: 'Salut!',
    hu: 'Szia!', el: 'Γεια σου!', sv: 'Hej!', da: 'Hej!', nb: 'Hei!', no: 'Hei!', fi: 'Moi!', sw: 'Habari!', zu: 'Sawubona!', af: 'Hallo!'
  };

  return { start, STYLES: Object.keys(STYLES), DOODLES: Object.keys(DOODLES), AIR, pieces, code, PROPS, handwriting, HELLO_IN };
})();
