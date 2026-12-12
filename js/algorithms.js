/* =====================================================================
   algorithms.js — the math & algorithms that drive the interactions
   ===================================================================== */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ≈ 137.5°

  const Algo = {
    clamp: (v, min, max) => Math.min(max, Math.max(min, v)),
    lerp: (a, b, t) => a + (b - a) * t,

    /**
     * Frame-rate independent exponential smoothing.
     * Moves `a` toward `b` the same amount per second whether the screen runs
     * at 30, 60 or 144 fps. lambda = "speed" (higher = snappier).
     */
    damp(a, b, lambda, dt) {
      return Algo.lerp(a, b, 1 - Math.exp(-lambda * dt));
    },

    /** Maps value from range [a,b] to [0,1], clamped. */
    progress: (v, a, b) => Algo.clamp((v - a) / (b - a), 0, 1),

    easeOutExpo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),

    /**
     * Fibonacci (golden-angle) sphere: spreads N points almost perfectly evenly
     * over a unit sphere in O(N) — no clumping at the poles like lat/long grids.
     */
    fibonacciSphere(n) {
      const pts = [];
      for (let i = 0; i < n; i++) {
        const y = n === 1 ? 0 : 1 - (i / (n - 1)) * 2; // 1 → -1
        const r = Math.sqrt(1 - y * y);
        const theta = GOLDEN_ANGLE * i;
        pts.push({ x: Math.cos(theta) * r, y, z: Math.sin(theta) * r });
      }
      return pts;
    },

    /** Rotate a 3D point around the Y axis, then the X axis (Euler rotation matrices). */
    rotateYX(p, ay, ax) {
      const cy = Math.cos(ay), sy = Math.sin(ay);
      const x1 = p.x * cy + p.z * sy;
      const z1 = -p.x * sy + p.z * cy;
      const cx = Math.cos(ax), sx = Math.sin(ax);
      const y2 = p.y * cx - z1 * sx;
      const z2 = p.y * sx + z1 * cx;
      return { x: x1, y: y2, z: z2 };
    },

    /** Uniform random point inside a spherical shell (inverse-CDF sampling). */
    randomInShell(rMin, rMax) {
      const u = Math.random(), v = Math.random();
      const theta = TAU * u;
      const phi = Math.acos(2 * v - 1);
      // cube-root keeps density uniform by volume
      const r = Math.cbrt(Algo.lerp(rMin ** 3, rMax ** 3, Math.random()));
      return {
        x: r * Math.sin(phi) * Math.cos(theta),
        y: r * Math.sin(phi) * Math.sin(theta),
        z: r * Math.cos(phi)
      };
    },

    /** "aws_cloud-practitioner_2025.jpg" → "Aws Cloud Practitioner 2025" */
    titleFromFilename(name) {
      return String(name)
        .replace(/\.[^.]+$/, '')
        .replace(/^\d+[\s._-]+/, '')
        .replace(/[_\-.]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/\b([a-z])/g, (m) => m.toUpperCase());
    },

    debounce(fn, ms) {
      let t;
      return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
    }
  };

  /* -------------------------------------------------------------------
     TextScramble — each character gets a random start/end frame.
     Between them it shows random glyphs, then "locks" into the real
     letter, so the word decodes itself from left-ish to right-ish.
     ------------------------------------------------------------------- */
  class TextScramble {
    constructor(el) {
      this.el = el;
      this.chars = '!<>-_\\/[]{}—=+*^?#01ABCDEFXYZ';
      this.update = this.update.bind(this);
    }
    setText(newText) {
      const oldText = this.el.textContent;
      const length = Math.max(oldText.length, newText.length);
      this.queue = [];
      for (let i = 0; i < length; i++) {
        const start = Math.floor(Math.random() * 25);
        const end = start + 10 + Math.floor(Math.random() * 25);
        this.queue.push({ from: oldText[i] || '', to: newText[i] || '', start, end, char: '' });
      }
      cancelAnimationFrame(this.raf);
      this.frame = 0;
      return new Promise((resolve) => { this.resolve = resolve; this.update(); });
    }
    update() {
      let out = '';
      let complete = 0;
      for (const q of this.queue) {
        if (this.frame >= q.end) {
          complete++;
          out += escapeHtml(q.to);
        } else if (this.frame >= q.start) {
          if (!q.char || Math.random() < 0.28) {
            q.char = this.chars[Math.floor(Math.random() * this.chars.length)];
          }
          out += '<span class="glyph">' + escapeHtml(q.char) + '</span>';
        } else {
          out += escapeHtml(q.from);
        }
      }
      this.el.innerHTML = out;
      if (complete === this.queue.length) {
        this.resolve();
      } else {
        this.raf = requestAnimationFrame(this.update);
        this.frame++;
      }
    }
  }

  /* -------------------------------------------------------------------
     Typewriter — a tiny state machine: TYPING → HOLD → ERASING → next.
     ------------------------------------------------------------------- */
  class Typewriter {
    constructor(el, words, opts = {}) {
      this.el = el;
      this.words = words.length ? words : [''];
      this.typeSpeed = opts.typeSpeed || 65;
      this.eraseSpeed = opts.eraseSpeed || 35;
      this.hold = opts.hold || 1700;
      this.i = 0;
      this.text = '';
      this.state = 'typing';
      this.tick = this.tick.bind(this);
    }
    start() {
      this.running = true;
      this.tick();
      // Only type while it can be seen: every letter restyles and re-lays-out the hero
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(([e]) => (e.isIntersecting ? this.resume() : this.pause()))
          .observe(this.el.parentElement || this.el);
      }
      return this;
    }
    pause() { this.running = false; clearTimeout(this.timer); }
    resume() { if (!this.running) { this.running = true; this.tick(); } }
    tick() {
      if (!this.running) return;
      const word = this.words[this.i % this.words.length];
      let delay = this.typeSpeed;
      if (this.state === 'typing') {
        this.text = word.slice(0, this.text.length + 1);
        if (this.text === word) { this.state = 'erasing'; delay = this.hold; }
      } else {
        this.text = word.slice(0, this.text.length - 1);
        delay = this.eraseSpeed;
        if (!this.text) { this.state = 'typing'; this.i++; delay = 350; }
      }
      this.el.textContent = this.text;
      this.timer = setTimeout(this.tick, delay + (Math.random() * 40 - 20)); // jitter = human feel
    }
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  Algo.TextScramble = TextScramble;
  Algo.Typewriter = Typewriter;
  Algo.escapeHtml = escapeHtml;
  global.Algo = Algo;
})(window);
