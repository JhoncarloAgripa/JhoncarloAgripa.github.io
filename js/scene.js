/* =====================================================================
   scene.js — cinematic 3D background (Three.js)
   A misty valley built entirely from code:
   - Sky + 4 parallax mountain layers (1D fractal noise ridgelines)
   - Animated waterfall + drifting fog (2D fractal noise)
   - Fireflies with spring–damper physics that flee the mouse
   - A floating 3D laptop: lid opens on load, screen types live code,
     tilts toward the mouse, spins with scroll, spins when clicked

   Kept light on the graphics card: the mountains never change shape,
   so their ridgelines are worked out once at start-up and drawn as plain
   shapes, and the fog and waterfall read a small noise picture made once,
   instead of computing noise for every pixel of every frame.
   ===================================================================== */
(function () {
  'use strict';

  if (typeof THREE === 'undefined') {
    document.documentElement.classList.add('no-webgl');
    return;
  }

  const canvas = document.getElementById('bg');
  const isMobile = window.matchMedia('(max-width: 768px)').matches;
  const DEVICE_DPR = window.devicePixelRatio || 1;
  let renderer;
  try {
    // Edge smoothing (MSAA) only where it's needed: dense phone/retina screens are already sharp
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile && DEVICE_DPR < 1.5, alpha: true, powerPreference: 'high-performance' });
  } catch (e) {
    document.documentElement.classList.add('no-webgl');
    return;
  }

  const { damp, clamp, progress, lerp } = window.Algo;
  const C = window.PORTFOLIO_CONFIG || {};
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The scene is soft (mist, glow), so it doesn't need full screen density:
  // fewer pixels = much less GPU work and battery, with no visible loss
  const lowEnd = (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 4) <= 2;
  const MAX_DPR = Math.min(DEVICE_DPR, isMobile ? (lowEnd ? 1 : 1.25) : (lowEnd ? 1 : 1.5));
  const MIN_DPR = 0.5;
  let dpr = MAX_DPR;

  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);

  /* -------------------------------------------------------------------
     ADAPTIVE QUALITY (dynamic resolution scaling)
     Every second we compare the frame rate with the target
     (60 fps on the hero, 30 fps while reading further down):
       too slow  → render fewer pixels, stepping harder the slower it is
       smooth    → render more pixels again (step up 8%), up to the max
     If even the lowest resolution stays too slow, the heaviest
     effects (fog banks, firefly physics) switch off.
     ------------------------------------------------------------------- */
  const perf = { frames: 0, time: 0, lite: false, target: 60 };
  function adaptQuality(dt, target) {
    if (target !== perf.target) { perf.target = target; perf.frames = 0; perf.time = 0; return; }
    perf.frames++; perf.time += dt;
    if (perf.time < 1) return;
    const fps = perf.frames / perf.time;
    perf.frames = 0; perf.time = 0;
    let next = dpr;
    if (fps < target * 0.8) next = Math.max(MIN_DPR, dpr * clamp(fps / (target * 0.95), 0.6, 0.88));
    else if (fps > target * 0.95) next = Math.min(MAX_DPR, dpr * 1.08);
    if (Math.abs(next - dpr) > 0.02) { dpr = next; renderer.setPixelRatio(dpr); }
    if (!perf.lite && fps < target * 0.5 && dpr <= MIN_DPR + 0.01) {
      perf.lite = true;
      fogMeshes.forEach((m) => { m.visible = false; });
    }
  }

  // Some phones drop the 3D context when the app goes to the background: fall back gracefully
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    document.documentElement.classList.add('no-webgl');
  });
  canvas.addEventListener('webglcontextrestored', () => { location.reload(); });

  const scene = new THREE.Scene();
  const CAM_Z = 8;
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 200);
  camera.position.set(0, 0, CAM_Z);
  const FOV_TAN = Math.tan(THREE.MathUtils.degToRad(25));

  const PAL = {
    skyTop: new THREE.Color('#030806'),
    skyLow: new THREE.Color('#14302a'),
    glow: new THREE.Color('#9ff5cf'),
    fog: new THREE.Color('#24443a'),
    mint: new THREE.Color('#6ee7b7'),
    lime: new THREE.Color('#bef264')
  };

  /* ---------------- noise, worked out once at start-up ---------------- */
  const fract = (x) => x - Math.floor(x);
  const hash1 = (n) => fract(Math.sin(n) * 43758.5453123);
  function noise1(x) {                       // smooth 1D value noise
    const i = Math.floor(x);
    let f = x - i;
    f = f * f * (3 - 2 * f);
    const a = hash1(i);
    return a + (hash1(i + 1) - a) * f;
  }
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

  // A 256×256 noise picture that tiles seamlessly (it repeats every 8 noise cells):
  // red = fractal noise (4 octaves) for the fog, green = one smooth octave for the waterfall.
  // Shaders read it with a texture lookup instead of computing noise per pixel.
  const noiseTex = (() => {
    const SIZE = 256, PERIOD = 8, LAT = 64;
    let seed = 1337;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const lat = new Float32Array(LAT * LAT);
    for (let i = 0; i < lat.length; i++) lat[i] = rand();
    function vnoise(x, y, period, off) {       // value noise whose lattice wraps every `period` cells
      const ix = Math.floor(x), iy = Math.floor(y);
      let fx = x - ix, fy = y - iy;
      fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const c0 = ix % period, c1 = (c0 + 1) % period, r0 = iy % period, r1 = (r0 + 1) % period;
      const row0 = ((r0 + off * 7) % LAT) * LAT, row1 = ((r1 + off * 7) % LAT) * LAT;
      const col0 = (c0 + off * 13) % LAT, col1 = (c1 + off * 13) % LAT;
      const top = lat[row0 + col0] + (lat[row0 + col1] - lat[row0 + col0]) * fx;
      const bot = lat[row1 + col0] + (lat[row1 + col1] - lat[row1 + col0]) * fx;
      return top + (bot - top) * fy;
    }
    const data = new Uint8Array(SIZE * SIZE * 4);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const u = (x / SIZE) * PERIOD, v = (y / SIZE) * PERIOD;
        let fbm = 0, amp = 0.5, freq = 1;
        for (let o = 0; o < 4; o++) {               // each octave nudged off the grid so no lattice lines line up
          fbm += amp * vnoise(u * freq + o * 0.37, v * freq + o * 0.61, PERIOD * freq, o);
          amp *= 0.5; freq *= 2;
        }
        const k = (y * SIZE + x) * 4;
        data[k] = Math.round(fbm * 255);
        data[k + 1] = Math.round(vnoise(u, v, PERIOD, 5) * 255);
        data[k + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;   // no mipmaps: keeps the waterfall's fine streaks crisp
    tex.needsUpdate = true;
    return tex;
  })();

  // Tiny per-pixel dither: breaks up colour banding in the dark gradients
  // (it replaces the old full-screen CSS grain overlay, which cost a blend every frame)
  const DITHER = 'float dither(){ return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5; }';

  const VERT_UV = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

  // Plane sized to fill the view at a given depth (with room for parallax)
  function viewSize(z) {
    const dist = CAM_Z - z;
    const h = 2 * dist * FOV_TAN;
    return { w: h * 2.4, h: h * 1.25 };
  }

  const world = new THREE.Group(); // everything that parallaxes with scroll
  scene.add(world);
  const layers = [];

  /* =================================================================
     1. SKY
     ================================================================= */
  {
    const z = -60, s = viewSize(z);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTop: { value: PAL.skyTop }, uLow: { value: PAL.skyLow }, uGlow: { value: PAL.glow }, uTime: { value: 0 }, uDim: { value: 0 } },
      vertexShader: VERT_UV,
      fragmentShader: `
        uniform vec3 uTop, uLow, uGlow; uniform float uTime, uDim; varying vec2 vUv;
        ${DITHER}
        void main(){
          vec3 col = mix(uLow, uTop, smoothstep(0.25, 0.95, vUv.y));
          float d = distance(vUv * vec2(2.0, 1.0), vec2(1.15, 0.58));       // soft light behind the falls
          col += uGlow * 0.22 * exp(-d * d * 9.0);
          col *= 1.0 - uDim * 0.6;
          gl_FragColor = vec4(col + dither() * (3.0 / 255.0), 1.0);
        }`,
      depthWrite: false
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), mat);
    m.position.z = z;
    world.add(m);
    layers.push({ mesh: m, depth: 1, mat });
  }

  /* =================================================================
     2. MOUNTAIN / FOREST LAYERS — fractal ridgelines
     Each ridgeline is worked out once, here, with the same fractal
     recipe, and saved as a row of heights (about one per screen pixel)
     in a tiny texture. The layer is drawn as a few dozen wide slabs that
     just reach the ridge; for each pixel the graphics card only looks up
     the ridge height there and colours the pixel.
     ================================================================= */
  const RIDGE_FRAG = `
    uniform sampler2D uRidge; uniform float uN, uMin, uRange, uSlope;
    uniform vec3 uColor, uFog; uniform float uFogAmt, uDim; varying vec2 vUv;
    ${DITHER}
    void main(){
      float x = vUv.x * uN, i = clamp(floor(x), 0.0, uN - 1.0);
      vec4 t = texture2D(uRidge, vec2((i + 0.5) / uN, 0.5));
      const vec2 BYTES = vec2(65280.0, 255.0) / 65535.0;             // two bytes → one 16-bit number
      float h = uMin + dot(t.rg, BYTES) * uRange;                     // ridge height at this sample
      float d = (dot(t.ba, BYTES) * 2.0 - 1.0) * uSlope;              // rise to the next sample
      float r = h + d * (x - i);
      float a = 1.0 - smoothstep(r - 0.002, r + 0.002, vUv.y);        // soft, anti-aliased edge
      float mist = smoothstep(r - 0.18, r, vUv.y) * 0.3;              // mist hugs the ridge tops
      vec3 col = mix(uColor, uFog, clamp(uFogAmt + mist, 0.0, 1.0)) * (1.0 - uDim * 0.6);   // fog fades distant layers
      gl_FragColor = vec4(col + dither() * (3.0 / 255.0), a);
    }`;

  function ridgeLayer(o) {
    const s = viewSize(o.z);
    const N = Math.round(o.scale * 150);
    const sides = o.sides || 0, seed = o.seed * 13.7;
    // optional cliffs framing the left/right edges (like foliage around a lens):
    // their width wobbles with height, so look it up in a small table
    const STEPS = 300;
    const cliffW = sides ? Array.from({ length: STEPS + 1 }, (_, k) => 0.16 + noise1((k / STEPS) * sides * 9 + o.seed) * 0.05) : null;
    const cliffGap = (k, side) => sides * (1 - smooth(0, cliffW[k], side)) - (k / STEPS) * sides;   // > 0: the cliff covers height k

    const R = new Float32Array(N + 1);
    for (let c = 0; c <= N; c++) {
      const u = c / N, x = u * o.scale;
      let h = 0, a = 0.5, f = 1;
      for (let i = 0; i < 6; i++) {                // ridged noise = sharp peaks
        const n = noise1(x * f + seed);
        h += a * (n + (1 - Math.abs(n * 2 - 1) - n) * 0.6);
        f *= 2.15; a *= 0.48;
      }
      let r = o.base + h * o.height + (noise1(x * 55 + o.seed) - 0.5) * o.canopy;   // + tree-canopy jaggedness
      const side = Math.min(u, 1 - u);
      if (sides && side < 0.21) {
        // highest height the cliff still covers in this column (scan down, then refine between two steps)
        for (let k = STEPS - 1; k >= 0 && (k / STEPS) * sides > r; k--) {
          const g0 = cliffGap(k, side);
          if (g0 > 0) { const g1 = cliffGap(k + 1, side); r = ((k + g0 / (g0 - g1)) / STEPS) * sides; break; }
        }
      }
      R[c] = r;
    }

    // texture: per sample, its height and the rise to the next sample (16 bits each)
    let lo = Infinity, hi = -Infinity, slope = 1e-6;
    for (let c = 0; c <= N; c++) { lo = Math.min(lo, R[c]); hi = Math.max(hi, R[c]); }
    for (let c = 0; c < N; c++) slope = Math.max(slope, Math.abs(R[c + 1] - R[c]));
    const range = Math.max(hi - lo, 1e-6);
    const px = new Uint8Array(N * 4);
    for (let c = 0; c < N; c++) {
      const hv = Math.round(((R[c] - lo) / range) * 65535);
      const dv = Math.round(((R[c + 1] - R[c]) / slope * 0.5 + 0.5) * 65535);
      px[c * 4] = hv >> 8; px[c * 4 + 1] = hv & 255; px[c * 4 + 2] = dv >> 8; px[c * 4 + 3] = dv & 255;
    }
    const ridgeTex = new THREE.DataTexture(px, N, 1, THREE.RGBAFormat);
    ridgeTex.needsUpdate = true;                   // (nearest-texel lookups; the shader blends neighbours itself)

    // slabs, each spanning K samples, whose tops clear every ridge point under them
    const K = 12, B = Math.ceil(N / K);
    const blockMax = new Float32Array(B);
    for (let b = 0; b < B; b++) {
      let m = -Infinity;
      for (let c = b * K; c <= Math.min((b + 1) * K, N); c++) m = Math.max(m, R[c]);
      blockMax[b] = m;
    }
    const pos = new Float32Array((B + 1) * 6), uv = new Float32Array((B + 1) * 4);
    for (let j = 0; j <= B; j++) {
      const u = Math.min(j * K, N) / N;
      const top = Math.min(1, Math.max(blockMax[Math.max(j - 1, 0)], blockMax[Math.min(j, B - 1)]) + 0.004);
      pos.set([(u - 0.5) * s.w, (top - 0.5) * s.h, 0, (u - 0.5) * s.w, -0.5 * s.h, 0], j * 6);
      uv.set([u, top, u, 0], j * 4);
    }
    const idx = [];
    for (let j = 0; j < B; j++) { const t = j * 2; idx.push(t, t + 1, t + 2, t + 2, t + 1, t + 3); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uRidge: { value: ridgeTex }, uN: { value: N }, uMin: { value: lo }, uRange: { value: range }, uSlope: { value: slope },
        uColor: { value: new THREE.Color(o.color) }, uFog: { value: PAL.fog }, uFogAmt: { value: o.fogAmt }, uDim: { value: 0 }
      },
      vertexShader: VERT_UV,
      fragmentShader: RIDGE_FRAG,
      transparent: true, depthWrite: false
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(0, 0, o.z);
    world.add(m);
    layers.push({ mesh: m, depth: o.parallax, mat });
    return m;
  }

  ridgeLayer({ z: -42, seed: 1.3, base: 0.44, height: 0.34, scale: 7.0, canopy: 0.003, color: '#1d3a31', fogAmt: 0.6, parallax: 0.85 });
  ridgeLayer({ z: -30, seed: 4.1, base: 0.38, height: 0.32, scale: 9.0, canopy: 0.007, color: '#12291f', fogAmt: 0.4, parallax: 0.78 });

  /* =================================================================
     3. WATERFALL (between the far and middle ridges)
     ================================================================= */
  const fallMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 }, uNoise: { value: noiseTex } },
    vertexShader: VERT_UV,
    fragmentShader: `
      uniform float uTime, uAlpha; uniform sampler2D uNoise; varying vec2 vUv;
      float noise2(vec2 p){ return texture2D(uNoise, p * 0.125).g; }   // smooth noise, read from the noise picture
      void main(){
        float x = (vUv.x - 0.5) * 2.0;
        float width = smoothstep(1.0, 0.45, abs(x + (noise2(vec2(vUv.y * 3.0, 1.0)) - 0.5) * 0.4));
        float s1 = noise2(vec2(vUv.x * 26.0, vUv.y * 2.2 + uTime * 1.4));
        float s2 = noise2(vec2(vUv.x * 70.0, vUv.y * 5.0 + uTime * 2.4));
        float streak = smoothstep(0.25, 0.95, s1 * 0.6 + s2 * 0.6);
        float top = smoothstep(1.0, 0.7, vUv.y);
        float bottom = smoothstep(0.0, 0.25, vUv.y);
        float a = width * top * (0.35 + streak * 0.65) * mix(0.55, 1.0, bottom);
        vec3 col = mix(vec3(0.62, 0.85, 0.77), vec3(0.93, 1.0, 0.97), streak);
        gl_FragColor = vec4(col, a * 0.6 * uAlpha);
      }`,
    transparent: true, depthWrite: false
  });
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 11), fallMat);
  world.add(fall);

  // spray mist at the base of the falls
  const softTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const spray = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xd8fff0, transparent: true, opacity: 0.35, depthWrite: false }));
  world.add(spray);

  ridgeLayer({ z: -20, seed: 7.7, base: 0.27, height: 0.27, scale: 11.0, canopy: 0.014, color: '#0a1c15', fogAmt: 0.2, parallax: 0.55 });

  /* =================================================================
     4. FOG BANKS (drifting fractal noise, read from the noise picture)
     ================================================================= */
  const fogs = [];
  const fogMeshes = [];
  function fogLayer(z, alpha, speed, low) {
    const s = viewSize(z);
    // The fog fades out completely above low + 0.45, so the shape stops there:
    // no time spent on rows of invisible pixels.
    const span = low + 0.45;
    const geo = new THREE.PlaneGeometry(s.w, s.h * span);
    geo.translate(0, (span - 1) * s.h / 2, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAlpha: { value: alpha }, uSpeed: { value: speed }, uLow: { value: low }, uSpan: { value: span }, uCol: { value: PAL.fog }, uNoise: { value: noiseTex } },
      vertexShader: VERT_UV,
      fragmentShader: `
        uniform float uTime, uAlpha, uSpeed, uLow, uSpan; uniform vec3 uCol; uniform sampler2D uNoise; varying vec2 vUv;
        void main(){
          float y = vUv.y * uSpan;                                // height on the full-size plane
          vec2 p = vec2(vUv.x * 4.0, y * 2.0) + vec2(uTime * uSpeed, uTime * 0.01);
          // domain warping = billowy fog: a smooth noise bends where the fractal noise is read
          float w = texture2D(uNoise, (p * 0.7 + uTime * 0.02) * 0.125).g;
          float n = texture2D(uNoise, (p + 0.9 * w) * 0.125).r;
          float band = 1.0 - smoothstep(uLow, uSpan, y);         // denser near the ground
          float a = smoothstep(0.35, 0.85, n) * band * uAlpha;
          gl_FragColor = vec4(uCol * 1.15, a);
        }`,
      transparent: true, depthWrite: false
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.z = z;
    world.add(m);
    fogs.push(mat);
    fogMeshes.push(m);
    layers.push({ mesh: m, depth: 0.45, mat });
  }
  fogLayer(-16, 0.4, 0.025, 0.35);

  // near forest + cliffs framing the sides
  ridgeLayer({ z: -9, seed: 2.9, base: 0.1, height: 0.2, scale: 13.0, canopy: 0.025, sides: 0.6, color: '#030a07', fogAmt: 0.04, parallax: 0.3 });
  fogLayer(-6, 0.22, 0.04, 0.2);

  /* =================================================================
     5. FIREFLIES — spring–damper physics + mouse repulsion
     ================================================================= */
  const COUNT = isMobile ? 160 : 360;
  const fpos = new Float32Array(COUNT * 3);
  const fhome = new Float32Array(COUNT * 3);
  const fvel = new Float32Array(COUNT * 3);
  const fcol = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    const x = (Math.random() - 0.5) * 22, y = (Math.random() - 0.5) * 12, z = -Math.random() * 8 + 1;
    fhome.set([x, y, z], i * 3);
    fpos.set([x, y, z], i * 3);
    const c = Math.random() < 0.7 ? PAL.mint : PAL.lime;
    fcol.set([c.r, c.g, c.b], i * 3);
  }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
  ffGeo.setAttribute('color', new THREE.BufferAttribute(fcol, 3));
  const ffMat = new THREE.PointsMaterial({
    size: 0.09, map: softTex, vertexColors: true, transparent: true, opacity: 0.85,
    depthWrite: false, blending: THREE.AdditiveBlending
  });
  const fireflies = new THREE.Points(ffGeo, ffMat);
  scene.add(fireflies);

  /* =================================================================
     6. FLOATING LAPTOP
     ================================================================= */
  scene.add(new THREE.AmbientLight(0x9fd8c0, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(-4, 6, 6);
  scene.add(key);
  const rim = new THREE.PointLight(0x6ee7b7, 2.2, 14);
  rim.position.set(3, 1, -3);
  scene.add(rim);

  // --- live code on the screen ---
  // Drawn at half size (still sharper than the screen shows it): a quarter of the
  // pixels to redraw and re-upload each time a letter is typed
  const scr = document.createElement('canvas');
  scr.width = 512; scr.height = 320;
  const sg = scr.getContext('2d');
  sg.scale(0.5, 0.5);
  const screenTex = new THREE.CanvasTexture(scr);
  screenTex.generateMipmaps = false;               // it changes ~30×/s: skip rebuilding mipmaps each time
  screenTex.minFilter = THREE.LinearFilter;
  const fullName = [C.firstName, C.lastName].filter(Boolean).join(' ') || 'Your Name';
  const roles = C.roles || ['Developer'];
  const CODE = [
    '// portfolio.js',
    'const developer = {',
    `  name: '${fullName}',`,
    `  role: '${roles[0]}',`,
    `  location: '${C.location || 'Philippines'}',`,
    "  stack: ['JavaScript', 'Python', 'Java'],",
    "  loves: ['3D web', 'algorithms', 'clean UI'],",
    '};',
    '',
    "developer.build('something amazing');"
  ];
  const TOTAL = CODE.reduce((n, l) => n + l.length + 1, 0);
  let typed = 0, holdT = 0, lastDrawn = -1, caretOn = true;

  // Lent to the chatbot: now and then he writes a little program on this laptop (it turns to face the visitor, in
  // letters big enough to read), or picks the whole thing up and carries it about (see PortfolioScene below)
  let desk = null, deskK = 0, deskTurn = 0;        // his program on the screen; how far the laptop has turned to the visitor (0…1)
  let held = null, heldK = 1, roll = 0, snapT = 0, velX = 0, velY = 0;
  function drawDesk() {
    const d = desk, X = 96, run = d.kind === 'run';
    sg.fillStyle = '#0a1411'; sg.fillRect(0, 0, 1024, 640);
    sg.fillStyle = '#0f1d18'; sg.fillRect(0, 0, 1024, 72);
    ['#ff6b6b', '#ffd166', '#6ee7b7'].forEach((c, i) => { sg.fillStyle = c; sg.beginPath(); sg.arc(38 + i * 32, 36, 11, 0, Math.PI * 2); sg.fill(); });
    sg.fillStyle = '#9fe9c8'; sg.font = '32px Consolas, "Courier New", monospace'; sg.fillText(d.file, 150, 47);
    sg.fillStyle = run ? '#bef264' : '#6ee7b7'; sg.fillRect(846, run ? 18 : 13, 158, 46);
    sg.fillStyle = '#06130e'; sg.font = 'bold 30px Consolas, "Courier New", monospace'; sg.fillText('\u25b6 Run', 872, run ? 51 : 46);
    sg.font = '52px Consolas, "Courier New", monospace';
    const cw = sg.measureText('0').width;
    d.lines.forEach((parts, i) => {
      const y = 144 + i * 66;
      sg.fillStyle = '#3c5a4f'; sg.fillText(String(i + 1), 30, y);
      let x = X;
      parts.forEach(([t, col]) => { sg.fillStyle = col; sg.fillText(t, x, y); x += sg.measureText(t).width; });
      if (d.bad && d.bad[0] === i) {                // a red squiggle under what's wrong
        sg.strokeStyle = '#ff6b6b'; sg.lineWidth = 5; sg.beginPath();
        for (let q = X + d.bad[1] * cw, n = 0; q <= X + d.bad[2] * cw; q += 7, n++) sg.lineTo(q, y + 13 + (n % 2 ? 4 : -4));
        sg.stroke();
      }
      if (d.row === i && caretOn) { sg.fillStyle = '#6ee7b7'; sg.fillRect(X + d.col * cw + 1, y - 43, 7, 54); }
    });
    if (d.out) {
      const y = 144 + d.lines.length * 66 - 34, [bg, ink] = { err: ['#3a1418', '#fca5a5'], ok: ['#10331f', '#86efac'] }[d.kind] || ['#12201b', '#9fb8ad'];
      sg.fillStyle = bg; sg.fillRect(22, y, 980, 66);
      sg.fillStyle = ink; sg.font = '36px Consolas, "Courier New", monospace'; sg.fillText(d.out, 42, y + 45);
    }
    screenTex.needsUpdate = true;
  }

  function drawScreen() {
    if (desk) { drawDesk(); return; }
    sg.fillStyle = '#0a1411'; sg.fillRect(0, 0, 1024, 640);
    sg.fillStyle = '#0f1d18'; sg.fillRect(0, 0, 1024, 54);
    ['#ff6b6b', '#ffd166', '#6ee7b7'].forEach((c, i) => { sg.fillStyle = c; sg.beginPath(); sg.arc(34 + i * 28, 27, 9, 0, Math.PI * 2); sg.fill(); });
    sg.fillStyle = '#132820'; sg.fillRect(140, 10, 190, 44);
    sg.fillStyle = '#9fe9c8'; sg.font = '22px Consolas, monospace'; sg.fillText('portfolio.js', 162, 40);
    sg.font = '27px Consolas, "Courier New", monospace';
    let left = typed;
    for (let i = 0; i < CODE.length && left > 0; i++) {
      const line = CODE[i].slice(0, left);
      left -= CODE[i].length + 1;
      const y = 104 + i * 50;
      sg.fillStyle = '#3c5a4f'; sg.fillText(String(i + 1).padStart(2, ' '), 26, y);
      let x = 90;
      line.split(/('[^']*'?|\/\/.*|\bconst\b|\b\w+(?=:)|\b\w+(?=\())/).forEach((tok) => {
        if (!tok) return;
        let col = '#e6f4ee';
        if (tok.startsWith('//')) col = '#5f7d72';
        else if (tok.startsWith("'")) col = '#bef264';
        else if (tok === 'const') col = '#2dd4bf';
        else if (/^\w+$/.test(tok) && line.includes(tok + ':')) col = '#7dd3fc';
        else if (/^\w+$/.test(tok) && line.includes(tok + '(')) col = '#6ee7b7';
        sg.fillStyle = col; sg.fillText(tok, x, y); x += sg.measureText(tok).width;
      });
      if (left <= 0 && caretOn) { sg.fillStyle = '#6ee7b7'; sg.fillRect(x + 3, y - 24, 14, 30); }
    }
    screenTex.needsUpdate = true;
  }

  const keyTex = (() => {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 680;
    const g = c.getContext('2d');
    g.fillStyle = '#1b2522'; g.fillRect(0, 0, 1024, 680);
    g.fillStyle = '#0e1513';
    for (let r = 0; r < 5; r++) for (let k = 0; k < 14; k++) g.fillRect(70 + k * 63, 50 + r * 62, 54, 52);
    g.fillRect(250, 50 + 5 * 62, 520, 52);
    g.strokeStyle = '#2c3a35'; g.lineWidth = 4; g.strokeRect(360, 450, 300, 190);
    return new THREE.CanvasTexture(c);
  })();
  const logoTex = (() => {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    // "JC" monogram on the back of the lid — same shapes as the nav logo / app icon (100-unit grid)
    const grad = (x0, y0, x1, y1, a, b) => { const l = g.createLinearGradient(x0, y0, x1, y1); l.addColorStop(0, a); l.addColorStop(1, b); return l; };
    g.scale(5.12, 5.12);
    g.shadowColor = 'rgba(110, 231, 183, 0.75)'; g.shadowBlur = 28;
    g.save();
    g.translate(50, 45); g.scale(1.06, 1.06); g.translate(-50, -47);
    g.save(); g.translate(-5, 0);
    g.fillStyle = grad(13, 22, 53, 72, '#ffffff', '#b8eadb');
    g.fill(new Path2D('M38 22H53L43 58Q39 72 25 72H13L16.5 62H24Q27.5 62 29 57Z'));
    g.restore();
    g.save(); g.transform(1, 0, Math.tan(-12 * Math.PI / 180), 1, 0, 0);
    g.strokeStyle = grad(52, 26, 96, 70, '#2dd4bf', '#bef264'); g.lineWidth = 11; g.lineCap = 'round';
    g.stroke(new Path2D('M88.5 31.5A19 19 0 1 0 88.5 62.5'));
    g.restore();
    g.restore();
    g.fillStyle = grad(10, 92, 92, 34, '#2dd4bf', '#d9f99d');
    g.fill(new Path2D('M10 62C18 86 60 92 92 34C68 76 30 80 10 62Z'));
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  })();

  const metal = new THREE.MeshStandardMaterial({ color: 0x5b6964, metalness: 0.6, roughness: 0.32, transparent: true });
  const laptop = new THREE.Group();     // floats & follows scroll
  const spin = new THREE.Group();       // rotates
  laptop.add(spin);
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 2.15), metal);
  spin.add(base);
  const keys = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.92), new THREE.MeshStandardMaterial({ map: keyTex, roughness: 0.8, transparent: true }));
  keys.rotation.x = -Math.PI / 2; keys.position.y = 0.062;
  spin.add(keys);
  const hinge = new THREE.Group();
  hinge.position.set(0, 0.06, -1.07);
  spin.add(hinge);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.1, 0.07), metal);
  lid.position.y = 1.05;
  hinge.add(lid);
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex, transparent: true });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.96, 1.85), screenMat);
  screen.position.set(0, 1.05, 0.037);
  hinge.add(screen);
  const logoMat = new THREE.MeshBasicMaterial({ map: logoTex, transparent: true, opacity: 0.9 });
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), logoMat);
  logo.position.set(0, 1.05, -0.037); logo.rotation.y = Math.PI;
  hinge.add(logo);
  const under = new THREE.PointLight(0x6ee7b7, 1.4, 5);
  under.position.set(0, -1, 0.5);
  laptop.add(under);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0x6ee7b7, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.set(7, 5, 1); halo.position.set(0, 0.6, -1.5);
  laptop.add(halo);
  scene.add(laptop);
  const laptopMats = [metal, keys.material, screenMat, logoMat];

  /* =================================================================
     INPUT
     ================================================================= */
  const mouse = { x: 0, y: 0, sx: 0, sy: 0, active: false };
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const tmp = new THREE.Vector3();
  const mouseWorld = new THREE.Vector3(999, 999, 0);

  window.addEventListener('pointermove', (e) => {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
    mouse.active = true;
  }, { passive: true });
  document.addEventListener('pointerleave', () => { mouse.active = false; });

  // Click the laptop → it spins (angular impulse + damping)
  let spinVel = 0;
  const onScr = new THREE.Vector3(), edge = new THREE.Vector3(), keyAt = new THREE.Vector3(), reach = new THREE.Vector3();
  window.PortfolioScene = {
    spin(v = 9) { spinVel += v; },                     // lets the chatbot spin it too…
    where() {                                          // …and fly over to it: where it is on screen (px) and how wide
      onScr.copy(laptop.position).project(camera);
      edge.set(laptop.position.x + 1.6 * laptop.scale.x, laptop.position.y, laptop.position.z).project(camera);
      const x = ((onScr.x + 1) / 2) * window.innerWidth, y = ((1 - onScr.y) / 2) * window.innerHeight;
      const w = Math.abs(edge.x - onScr.x) * window.innerWidth;
      return { x, y, w, visible: onScr.z < 1 && x > w / 2 && x < window.innerWidth - w / 2 && y > 0 && y < window.innerHeight };
    },
    /** Write a program on its screen: { file, lines: [[[text, colour], …], …], row, col, bad: [line, from, to], out, kind }.
        It turns to face the visitor. null: it goes back to what it was doing. */
    code(state) {
      if (state && !desk) deskTurn = Math.round((yaw + extraSpin + 0.24) / (Math.PI * 2)) * Math.PI * 2 - 0.24;   // (the short way round)
      desk = state || null;
      lastDrawn = -1;
      caretOn = true;
      caretTimer = 0;
    },
    /** Where a spot on its keyboard is on screen (px): u from 0 (left) to 1 (right), v from 0 (the hinge) to 1 (the front). */
    key(u, v) {
      keyAt.set((u - 0.5) * 2.7, 0.07, (v - 0.5) * 1.7);
      spin.localToWorld(keyAt).project(camera);
      return { x: ((keyAt.x + 1) / 2) * window.innerWidth, y: ((1 - keyAt.y) / 2) * window.innerHeight };
    },
    /** Carry it to a spot on screen: { x, y (px), k (its size, 1 = normal), roll (its tilt) }. null lets go, and it springs
        back to its place. */
    carry(to) {
      if (held && !to) snapT = 1.8;
      held = to || null;
    }
  };
  document.addEventListener('click', (e) => {
    if (e.target.closest('a, button, input, textarea, .carousel, .sphere, .lightbox, .chat')) return;
    ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    if (raycaster.intersectObjects([base, lid, screen, keys], false).length) spinVel += 9;
  });

  let scrollY = window.scrollY, lastScrollY = scrollY, scrollVel = 0;
  window.addEventListener('scroll', () => { scrollY = window.scrollY; }, { passive: true });

  function placeLayers() {
    // waterfall sits in front of the far ridges, slightly right of centre (behind the laptop)
    const aspect = window.innerWidth / window.innerHeight;
    const fx = isMobile ? 1.2 : Math.min(9, 5.2 * aspect / 1.6);
    fall.position.set(fx, 0, -24);
    spray.position.set(fx, -3.3, -21);
    spray.scale.set(9, 4, 1);
  }
  placeLayers();
  // On phones the browser toolbar hiding/showing fires "resize" constantly while scrolling.
  // Only rebuild when the width changes (rotation) or the height changes a lot.
  let lastW = window.innerWidth, lastH = window.innerHeight;
  window.addEventListener('resize', window.Algo.debounce(() => {
    const w = window.innerWidth, h = window.innerHeight;
    if (w === lastW && Math.abs(h - lastH) < 160) return;
    lastW = w; lastH = h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    placeLayers();
  }, 150));
  window.addEventListener('orientationchange', () => { lastW = -1; });

  /* =================================================================
     LOOP
     ================================================================= */
  const clock = new THREE.Clock();
  let lx = isMobile ? 0 : 2.7, ly = 0, ls = 1, lidOpen = 0, typeTimer = 0, caretTimer = 0;
  let yaw = -0.5, extraSpin = 0, running = true;
  const startAt = performance.now();

  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) { clock.getDelta(); requestAnimationFrame(loop); }
  });

  let frameAcc = 0;
  function loop() {
    if (!running) return;
    // --- scroll metrics ---
    const docH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const pageP = clamp(scrollY / docH, 0, 1);        // clamp: iOS "rubber-band" overscroll goes negative
    const heroP = progress(scrollY, 0, window.innerHeight);

    // Below the hero the scene is a dimmed backdrop behind the text: 30 fps is plenty
    // there and halves the GPU work. (Page scrolling itself stays at full smoothness.)
    // On the hero, 120/144 Hz screens draw every other frame (60-72 fps) instead of
    // doubling the work; 60, 75 and 90 Hz screens still get every frame.
    frameAcc += clock.getDelta();
    const target = heroP > 0.98 ? 30 : 60;
    if (frameAcc < (target === 30 ? 1 / 32 : 1 / 95)) { requestAnimationFrame(loop); return; }
    const dt = Math.min(frameAcc, 0.05);
    frameAcc = 0;
    const t = clock.elapsedTime * (reduceMotion ? 0.3 : 1);
    adaptQuality(dt, target);

    const rawVel = (scrollY - lastScrollY) / Math.max(dt, 1e-3);
    lastScrollY = scrollY;
    scrollVel = damp(scrollVel, rawVel, 4, dt);

    mouse.sx = damp(mouse.sx, mouse.x, 3, dt);
    mouse.sy = damp(mouse.sy, mouse.y, 3, dt);

    // --- camera parallax: near layers move more than far ones ---
    camera.position.x = mouse.sx * 0.6;
    camera.position.y = mouse.sy * 0.35;
    camera.lookAt(0, 0, -20);

    // scroll: valley sinks away (depth-weighted), fog and dimming thicken behind content
    layers.forEach((L) => {
      L.mesh.position.y = -heroP * (1 - L.depth) * 6 - pageP * (1 - L.depth) * 4;
      if (L.mat.uniforms.uDim) L.mat.uniforms.uDim.value = Math.min(1, heroP * 0.9 + pageP * 0.3);
    });
    fall.position.y = -heroP * 0.22 * 6 - pageP * 0.22 * 4;   // moves with the far ridge
    spray.position.y = fall.position.y - 3.3;
    fallMat.uniforms.uTime.value = t;
    fallMat.uniforms.uAlpha.value = 1 - heroP * 0.75;
    fogs.forEach((m) => { m.uniforms.uTime.value = t; });

    // --- laptop: opens on load, floats, follows a tanh edge-hugging path ---
    const since = (performance.now() - startAt) / 1000;
    lidOpen = damp(lidOpen, since > 1.2 ? 1 : 0, 2.2, dt);
    hinge.rotation.x = lerp(Math.PI / 2, -0.22, lidOpen);

    // Layout from the real screen shape: portrait screens (phones, upright tablets)
    // stack the laptop above the title; landscape screens put it beside the text.
    const aspect = camera.aspect;
    const stacked = isMobile || aspect < 0.95;
    const lz = stacked ? -2 : lerp(0, -2.5, heroP);
    const halfH = (CAM_Z - lz) * FOV_TAN;          // visible half-height at the laptop's depth
    const halfW = halfH * aspect;
    const swing = Math.min(4.6, halfW * 0.62) * Math.tanh(2.5 * Math.cos(pageP * Math.PI * 3));
    const tx = stacked ? 0 : lerp(Math.min(2.7, halfW * 0.45), swing, heroP);
    const ty = (stacked ? halfH * 0.5 : -0.1) + Math.sin(t * 1.1) * 0.12;
    const baseScale = stacked ? Math.min(0.6, Math.max(0.42, aspect * 0.95)) : 0.82;
    if (held) {                                    // in the chatbot's hands: it goes where he goes
      reach.set((held.x / window.innerWidth) * 2 - 1, 1 - (held.y / window.innerHeight) * 2, 0.5).unproject(camera).sub(camera.position);
      const far = (lz - camera.position.z) / reach.z;
      lx = damp(lx, camera.position.x + reach.x * far, 16, dt);
      ly = damp(ly, camera.position.y + reach.y * far, 16, dt);
      velX = velY = 0;
    } else if (snapT > 0) {                        // he let go: it springs back, past its place and back again
      snapT -= dt;
      velX += ((tx - lx) * 70 - velX * 7) * dt;
      velY += ((ty - ly) * 70 - velY * 7) * dt;
      lx += velX * dt;
      ly += velY * dt;
    } else {
      lx = damp(lx, tx, 2.5, dt);
      ly = damp(ly, ty, 4, dt);
    }
    ls = damp(ls, lerp(baseScale, baseScale * 0.78, heroP), 3, dt);
    heldK = damp(heldK, held ? held.k || 1 : 1, 7, dt);
    roll = damp(roll, held ? held.roll || 0 : 0, 8, dt);
    deskK = damp(deskK, desk ? 1 : 0, 3.4, dt);
    laptop.position.set(lx, ly, lz);
    laptop.scale.setScalar(ls * heldK * (1 + 0.14 * deskK));

    // rotation: scroll spins it like a product shot, mouse tilts it, clicks add spin
    spinVel = damp(spinVel, 0, 1.6, dt);
    extraSpin += spinVel * dt;
    yaw = damp(yaw, -0.45 + pageP * Math.PI * 2.5 + mouse.sx * 0.45, 3, dt);
    spin.rotation.y = lerp(yaw + extraSpin, deskTurn, deskK);      // (he's writing on it: its screen faces the visitor)
    spin.rotation.x = lerp(0.32 - mouse.sy * 0.25, 0.4, deskK) + Math.sin(t * 0.8) * 0.03 * (1 - deskK);
    spin.rotation.z = (Math.sin(t * 0.6) * 0.04 + clamp(scrollVel / 6000, -0.15, 0.15)) * (1 - deskK) + roll;

    const lalpha = lerp(1, stacked ? 0.35 : 0.55, heroP);
    laptopMats.forEach((m) => { m.opacity = lalpha; });
    halo.material.opacity = 0.18 * lalpha;

    // typing animation on the screen
    typeTimer += dt; caretTimer += dt;
    if (caretTimer > 0.5) { caretTimer = 0; caretOn = !caretOn; lastDrawn = -1; }
    while (lidOpen > 0.6 && !desk && typeTimer > 0.035) {   // time-based: same speed on any frame rate
      typeTimer -= 0.035;
      if (typed < TOTAL) typed += 1;
      else if ((holdT += 0.035) > 5) { typed = 0; holdT = 0; }
    }
    if (lidOpen <= 0.6 || desk) typeTimer = 0;
    if (typed !== lastDrawn) { drawScreen(); lastDrawn = typed; }

    // --- fireflies: rise + wander, flee the mouse, spring back home ---
    ndc.set(mouse.sx, mouse.sy);
    raycaster.setFromCamera(ndc, camera);
    if (mouse.active && raycaster.ray.intersectPlane(plane, tmp)) mouseWorld.copy(tmp);
    else mouseWorld.set(999, 999, 0);
    const R = 2.0, R2 = R * R, STR = 0.04, SPRING = 0.01, DAMP = 0.9;
    if (!reduceMotion && !perf.lite) {
      for (let i = 0; i < COUNT; i++) {
        const ix = i * 3, iy = ix + 1, iz = ix + 2;
        fhome[iy] += dt * 0.18;                          // drift upward
        if (fhome[iy] > 6.5) { fhome[iy] = -6.5; fpos[iy] = -6.5; }
        const dx = fpos[ix] - mouseWorld.x, dy = fpos[iy] - mouseWorld.y, dz = fpos[iz] - mouseWorld.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < R2 && d2 > 1e-6) {
          const d = Math.sqrt(d2), f = (1 - d / R) * STR / d;
          fvel[ix] += dx * f; fvel[iy] += dy * f; fvel[iz] += dz * f;
        }
        const wx = Math.sin(t * 0.7 + i) * 0.004;      // gentle wander
        fvel[ix] = (fvel[ix] + (fhome[ix] - fpos[ix]) * SPRING + wx) * DAMP;
        fvel[iy] = (fvel[iy] + (fhome[iy] - fpos[iy]) * SPRING) * DAMP;
        fvel[iz] = (fvel[iz] + (fhome[iz] - fpos[iz]) * SPRING) * DAMP;
        fpos[ix] += fvel[ix]; fpos[iy] += fvel[iy]; fpos[iz] += fvel[iz];
      }
      ffGeo.attributes.position.needsUpdate = true;
    }
    ffMat.opacity = 0.55 + 0.35 * Math.sin(t * 2.0) * 0.5 + 0.2;

    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }

  drawScreen();
  requestAnimationFrame(loop);
})();
