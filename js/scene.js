/* =====================================================================
   scene.js — cinematic 3D background (Three.js)
   A misty valley built entirely from code:
   - Sky + 4 parallax mountain layers (1D fractal noise ridgelines)
   - Animated waterfall + drifting fog (2D fractal noise shaders)
   - Fireflies with spring–damper physics that flee the mouse
   - A floating 3D laptop: lid opens on load, screen types live code,
     tilts toward the mouse, spins with scroll, spins when clicked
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

  /* ---------------- shared GLSL noise ---------------- */
  const NOISE = `
    float hash1(float n){ return fract(sin(n) * 43758.5453123); }
    float noise1(float x){ float i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(hash1(i), hash1(i+1.0), f); }
    float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
    float noise2(vec2 p){
      vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(hash2(i), hash2(i+vec2(1,0)), f.x), mix(hash2(i+vec2(0,1)), hash2(i+vec2(1,1)), f.x), f.y);
    }
    float fbm2(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ v += a*noise2(p); p *= 2.03; a *= 0.5; } return v; }`;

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
        void main(){
          vec3 col = mix(uLow, uTop, smoothstep(0.25, 0.95, vUv.y));
          float d = distance(vUv * vec2(2.0, 1.0), vec2(1.15, 0.58));       // soft light behind the falls
          col += uGlow * 0.22 * exp(-d * d * 9.0);
          col *= 1.0 - uDim * 0.6;
          gl_FragColor = vec4(col, 1.0);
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
     ================================================================= */
  function ridgeLayer(o) {
    const s = viewSize(o.z);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSeed: { value: o.seed }, uBase: { value: o.base }, uHeight: { value: o.height }, uScale: { value: o.scale },
        uCanopy: { value: o.canopy }, uSides: { value: o.sides || 0 },
        uColor: { value: new THREE.Color(o.color) }, uFog: { value: PAL.fog }, uFogAmt: { value: o.fogAmt },
        uDim: { value: 0 }
      },
      vertexShader: VERT_UV,
      fragmentShader: `
        uniform float uSeed, uBase, uHeight, uScale, uCanopy, uSides, uFogAmt, uDim;
        uniform vec3 uColor, uFog; varying vec2 vUv;
        ${NOISE}
        float ridge(float x){
          float h = 0.0, a = 0.5, f = 1.0;
          for (int i = 0; i < 6; i++){ float n = noise1(x * f + uSeed * 13.7); h += a * mix(n, 1.0 - abs(n * 2.0 - 1.0), 0.6); f *= 2.15; a *= 0.48; }  // ridged = sharp peaks
          return h;
        }
        void main(){
          float x = vUv.x * uScale;
          float r = uBase + ridge(x) * uHeight;
          r += (noise1(x * 55.0 + uSeed) - 0.5) * uCanopy;            // tree-canopy jaggedness
          // optional cliffs framing the left/right edges (like foliage around a lens)
          float side = min(vUv.x, 1.0 - vUv.x);
          r = max(r, uSides * (1.0 - smoothstep(0.0, 0.16 + noise1(vUv.y * 9.0 + uSeed) * 0.05, side)));
          float a = smoothstep(r + 0.002, r - 0.002, vUv.y);
          // mist hugs the ridge tops; fog fades distant layers
          float mist = smoothstep(r - 0.18, r, vUv.y) * 0.3;
          vec3 col = mix(uColor, uFog, clamp(uFogAmt + mist, 0.0, 1.0));
          col *= 1.0 - uDim * 0.6;
          gl_FragColor = vec4(col, a);
        }`,
      transparent: true, depthWrite: false
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), mat);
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
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 } },
    vertexShader: VERT_UV,
    fragmentShader: `
      uniform float uTime, uAlpha; varying vec2 vUv;
      ${NOISE}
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
     4. FOG BANKS (animated fractal noise)
     ================================================================= */
  const fogs = [];
  const fogMeshes = [];
  function fogLayer(z, alpha, speed, low) {
    const s = viewSize(z);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAlpha: { value: alpha }, uSpeed: { value: speed }, uLow: { value: low }, uCol: { value: PAL.fog } },
      vertexShader: VERT_UV,
      fragmentShader: `
        uniform float uTime, uAlpha, uSpeed, uLow; uniform vec3 uCol; varying vec2 vUv;
        ${NOISE}
        void main(){
          vec2 p = vUv * vec2(4.0, 2.0) + vec2(uTime * uSpeed, uTime * 0.01);
          // domain warping = billowy fog (one cheap noise for the warp instead of a whole fbm)
          float n = fbm2(p + 0.9 * noise2(p * 0.7 + uTime * 0.02));
          float band = smoothstep(uLow + 0.45, uLow, vUv.y);    // denser near the ground
          float a = smoothstep(0.35, 0.85, n) * band * uAlpha;
          gl_FragColor = vec4(uCol * 1.15, a);
        }`,
      transparent: true, depthWrite: false
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), mat);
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
  const scr = document.createElement('canvas');
  scr.width = 1024; scr.height = 640;
  const sg = scr.getContext('2d');
  const screenTex = new THREE.CanvasTexture(scr);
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

  function drawScreen() {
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
  window.PortfolioScene = { spin(v = 9) { spinVel += v; } };   // lets the chatbot spin it too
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
    frameAcc += clock.getDelta();
    const target = heroP > 0.98 ? 30 : 60;
    if (target === 30 && frameAcc < 1 / 32) { requestAnimationFrame(loop); return; }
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
    lx = damp(lx, tx, 2.5, dt);
    ly = damp(ly, ty, 4, dt);
    ls = damp(ls, lerp(baseScale, baseScale * 0.78, heroP), 3, dt);
    laptop.position.set(lx, ly, lz);
    laptop.scale.setScalar(ls);

    // rotation: scroll spins it like a product shot, mouse tilts it, clicks add spin
    spinVel = damp(spinVel, 0, 1.6, dt);
    extraSpin += spinVel * dt;
    yaw = damp(yaw, -0.45 + pageP * Math.PI * 2.5 + mouse.sx * 0.45, 3, dt);
    spin.rotation.y = yaw + extraSpin;
    spin.rotation.x = 0.32 - mouse.sy * 0.25 + Math.sin(t * 0.8) * 0.03;
    spin.rotation.z = Math.sin(t * 0.6) * 0.04 + clamp(scrollVel / 6000, -0.15, 0.15);

    const lalpha = lerp(1, stacked ? 0.35 : 0.55, heroP);
    laptopMats.forEach((m) => { m.opacity = lalpha; });
    halo.material.opacity = 0.18 * lalpha;

    // typing animation on the screen
    typeTimer += dt; caretTimer += dt;
    if (caretTimer > 0.5) { caretTimer = 0; caretOn = !caretOn; lastDrawn = -1; }
    while (lidOpen > 0.6 && typeTimer > 0.035) {   // time-based: same speed on any frame rate
      typeTimer -= 0.035;
      if (typed < TOTAL) typed += 1;
      else if ((holdT += 0.035) > 5) { typed = 0; holdT = 0; }
    }
    if (lidOpen <= 0.6) typeTimer = 0;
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
