/* =====================================================================
   chatbot.js — "Ezeekiel", a little round guide who lives in the portfolio
   ---------------------------------------------------------------------
   Runs entirely in the visitor's browser: no API key, no server, nothing
   is sent anywhere. It only answers from your own content in
   config/profile.js, so it can never make things up about you.

   Understanding free text — a small NLU pipeline:
     normalize → stem → spell-correct (Damerau–Levenshtein distance)
     → score intents (weighted keywords + phrases) and spot entities
       (skills, projects, timeline entries, credentials...)
     → best answer, else a TF-IDF search over all your content,
       else a friendly fallback with suggestions.

   Moving around: scrolls to sections, spotlights items, turns the skills
   globe to a skill, filters/opens credentials, spins the 3D laptop, and
   runs a step-by-step guided tour.

   Ezeekiel himself is a circle with a face and 13 moods. His eyes follow
   the mouse, he blinks, he can be dragged and thrown, flies over to what
   he is showing you, sits in the chat header and the tour card, naps
   when left alone, and tells jokes, shares fun facts and plays games.
   He only animates while something happens: flights and reactions are
   brief, and his floating bob runs only while the visitor is active
   (any running animation, even a transform one, makes the browser
   restyle every frame), so at rest he costs nothing.

   Settings live in config/profile.js → chatbot
   ===================================================================== */
(function () {
  'use strict';

  const C = window.PORTFOLIO_CONFIG || {};
  const BOT = Object.assign({ enabled: true, name: 'Ezeekiel', resume: '', faq: [] }, C.chatbot);
  if (BOT.enabled === false) return;

  const P = window.Portfolio || {};          // page controls exposed by app.js
  document.documentElement.classList.add('has-chat');
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = matchMedia('(hover: none)').matches;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const uniq = (a) => Array.from(new Set(a));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const joinList = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const clip = (s, n) => { s = String(s || '').trim(); return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s; };
  const lowerFirst = (s) => String(s || '').charAt(0).toLowerCase() + String(s || '').slice(1);
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const BOT_NAME = String(BOT.name || 'Ezeekiel');

  /* ================= Your content (from config/profile.js) ================= */
  const FIRST = C.firstName || 'the developer';
  const FULL = [C.firstName, C.lastName].filter(Boolean).join(' ') || FIRST;
  const INFO = C.info || {};
  const CONTACT = C.contact || {};
  const EMAIL = CONTACT.email || INFO.Email || '';
  const PHONE = String(CONTACT.phone || INFO.Phone || '').trim();
  const PHONE_SHOWN = PHONE.replace(/^(\d{4})(\d{3})(\d{4})$/, '$1 $2 $3');
  const LOCATION = INFO.Location || C.location || '';
  const ROLES = (C.roles || []).filter(Boolean);
  const ROLE = ROLES[0] || 'Developer';
  const SKILLS = C.skills || [];            // same order as the page renders them
  const PROJECTS = C.projects || [];
  const TIMELINE = C.timeline || [];
  const SOCIALS = (CONTACT.socials || []).filter((s) => s && (s.url || s.copy));
  const STATS = (C.stats || []).filter((s) => s && s.label);

  const topSkills = (n) => SKILLS.filter((s) => s && s.name).sort((a, b) => (b.level || 0) - (a.level || 0)).slice(0, n);
  function groupMap() {
    const m = new Map();
    SKILLS.filter((s) => s && s.name).forEach((s) => {
      const g = s.group || 'Other';
      if (!m.has(g)) m.set(g, []);
      m.get(g).push(s);
    });
    return m;
  }
  const statFind = (re) => STATS.find((s) => re.test(s.label));
  const statText = (s) => `${s.value}${s.suffix || ''} ${String(s.label).toLowerCase()}`;
  const PLATFORM_NAMES = { github: 'GitHub', linkedin: 'LinkedIn', discord: 'Discord', facebook: 'Facebook', instagram: 'Instagram', twitter: 'Twitter', tiktok: 'TikTok', youtube: 'YouTube' };
  const platformKey = (s) => String(s.icon || s.label || '').toLowerCase();
  const platformName = (s) => PLATFORM_NAMES[platformKey(s)] || s.label || platformKey(s);
  const socialOf = (key) => SOCIALS.find((s) => platformKey(s) === key);
  const prettyUrl = (u) => String(u).replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
  function credCounts() {
    if (P.credentials) return P.credentials.counts();
    const a = window.PORTFOLIO_ASSETS || {};
    return { certificates: (a.certificates || []).length, diplomas: (a.diplomas || []).length };
  }
  const credItems = (filter) => (P.credentials ? P.credentials.items(filter || 'all') : []);

  const byId = (id) => document.getElementById(id);
  const SECTIONS = ['home', 'about', 'skills', 'projects', 'journey', 'credentials', 'contact'].filter(byId);
  function navLabel(id) {
    if (id === 'home') return 'Home';
    const a = $(`.nav-links [data-nav="${id}"]`);
    return (a && a.textContent.trim()) || id.charAt(0).toUpperCase() + id.slice(1);
  }
  function headingOf(id) {
    const h = $(`#${id} .section-head h2`);
    return h ? (h.dataset.text || h.textContent).trim() : navLabel(id);
  }

  /* ================= Language understanding ================= */

  function normalize(s) {
    return String(s == null ? '' : s).toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')                    // é → e
      .replace(/[\u2018\u2019`]/g, "'")
      .replace(/c\+\+/g, ' cpp ').replace(/c#/g, ' csharp ').replace(/\.net\b/g, ' dotnet ')
      .replace(/\b(three|node|next|vue|react)\s*\.?\s*js\b/g, '$1js')       // three.js → threejs
      .replace(/\bvs\s*code\b|\bvisual studio code\b/g, 'vscode')
      .replace(/\bui\s*\/?\s*ux\b|\bux\s*\/?\s*ui\b/g, 'uiux')
      .replace(/\bfront\s*-?\s*end\b/g, 'frontend').replace(/\bback\s*-?\s*end\b/g, 'backend')
      .replace(/\bfull\s*-?\s*stack\b/g, 'fullstack')
      .replace(/\be\s*-\s*mail\b/g, 'email')
      .replace(/'s\b/g, '')                                                  // jhoncarlo's → jhoncarlo
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  // Light stemmer: projects → project, certificates → certificate, hobbies → hobby
  function stem(w) {
    if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
    if (w.length > 4 && /(?:ss|x|ch|sh)es$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith('s') && !/(?:ss|us|is)$/.test(w)) return w.slice(0, -1);
    return w;
  }

  /**
   * Damerau–Levenshtein distance (optimal string alignment): the fewest
   * inserts, deletes, substitutions or swaps of two neighbouring letters
   * that turn a into b. Gives up early once every path is above `max`.
   */
  function distance(a, b, max) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev2 = null, prev = [], cur = [];
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      cur = [i];
      let rowMin = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (prev2 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
        cur[j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > max) return max + 1;
      prev2 = prev; prev = cur;
    }
    return prev[b.length];
  }

  const words = (s) => { const n = normalize(s); return n ? n.split(' ').map(stem) : []; };
  const keyOf = (s) => words(s).join(' ');                    // normalized + stemmed key (may contain spaces)
  const phraseKey = (s) => ' ' + keyOf(s) + ' ';

  const STOP = new Set(('a an the and or but if of to in on at for from by with as into onto than then so too very just also ' +
    'is are was were be been being am do does did done have has had will would shall should can could may might must ' +
    'i me my mine myself you your yours u ur we us our he him his she her they them their it its this that these those there here ' +
    'what which who whom whose when where why how ' +
    'please pls plz kindly tell show give let see view want wanna like know get got go take bring open find look check ' +
    'some any all more most much many lot really about bit ok okay hey hi hello yo yes no not dont cant im ive').split(' ').map(stem));

  // [intent, { keyword: weight }, { 'phrase': weight }] — earlier rows win ties
  const INTENT_DEFS = [
    ['resume', { resume: 4, cv: 4 }, { 'curriculum vitae': 4 }],
    ['email', { email: 3, gmail: 3, mail: 2, inbox: 2 }, { 'email address': 2 }],
    ['phone', { phone: 3, cellphone: 3, telephone: 3, mobile: 2, call: 2, cell: 2, sms: 2, number: 1 }, { 'phone number': 2, 'contact number': 4 }],
    ['location', { location: 3, located: 3, based: 3, hometown: 3, live: 2, city: 2, country: 2, province: 2, address: 1, where: 1, from: 1 },
      { 'where are you from': 4, 'where do you live': 4, 'where are you based': 4, 'where are you located': 4 }],
    ['languages', { speak: 3, spoken: 3, fluent: 3, english: 2, filipino: 2, tagalog: 2, dialect: 2, language: 1 }, { 'what language': 2 }],
    ['availability', { available: 3, availability: 3, hire: 2, hiring: 2, freelance: 2, freelancer: 2, opportunity: 2, vacancy: 2, recruiter: 2 },
      { 'open to work': 4, 'looking for work': 4, 'looking for a job': 4, 'can i hire': 4, 'are you available': 4, 'for hire': 4 }],
    ['education', { education: 3, school: 3, college: 3, university: 3, degree: 3, study: 2, studying: 2, studied: 2, course: 2, student: 2,
      graduate: 2, graduated: 2, academic: 2, campus: 2, major: 2, bachelor: 2 },
      { 'senior high': 3, 'where did you study': 4, 'computer science': 2 }],
    ['experience', { experience: 3, internship: 3, intern: 3, ojt: 3, job: 3, employment: 3, worked: 2, company: 2, career: 2, training: 2, work: 1 },
      { 'work experience': 4, 'where have you worked': 4, 'where did you work': 4 }],
    ['journey', { journey: 3, timeline: 3, history: 2, milestone: 2 }, {}],
    ['credentials', { credential: 3, certificate: 3, cert: 3, certification: 3, certified: 2, diploma: 3, award: 2, achievement: 2,
      badge: 2, license: 2, qualification: 2 }, {}],
    ['socials', { social: 3, github: 3, linkedin: 3, discord: 3, facebook: 3, instagram: 3, twitter: 3, tiktok: 3, youtube: 3,
      media: 1, handle: 1, username: 1 }, {}],
    ['contact', { contact: 3, reach: 2, message: 2, connect: 2, dm: 2, inquiry: 2, collaborate: 2, collaboration: 2, collab: 2, touch: 1, talk: 1 },
      { 'get in touch': 3, 'reach out': 3, 'work together': 3, 'work with you': 3, "let's build": 2 }],
    ['name', { owner: 2 }, { 'full name': 5, 'whose portfolio': 5, 'whose site': 5, 'whose website': 5, 'who made this': 5,
      'who built this': 5, 'who owns': 5, 'who created this': 5, 'who designed this': 5, 'who is the developer': 5, 'who is the owner': 5 }],
    ['site', { site: 1, website: 1, shader: 2, glsl: 2, webgl: 2 },
      { 'this site': 3, 'this website': 3, 'this portfolio': 2, 'this page': 2, 'how was this': 3, 'how did you make': 3,
        'how did you build': 3, 'built with': 2, 'made with': 2, 'source code': 3, 'tech behind': 3 }],
    ['projects', { project: 3, work: 2, built: 2, made: 2, created: 2, app: 2, showcase: 2, demo: 2, portfolio: 2, build: 1, create: 1, repo: 1 },
      { 'what have you built': 4, 'what have you made': 4, 'did you build': 3, 'your work': 2 }],
    ['skills', { skill: 3, stack: 3, expertise: 3, tech: 2, technology: 2, tool: 2, proficient: 2, proficiency: 2, ability: 2, strength: 2,
      programming: 2, coding: 2, framework: 2, code: 1, library: 1, know: 1, good: 1, best: 1, favorite: 1, favourite: 1, language: 1 },
      { 'good at': 2, 'tech stack': 3 }],
    ['stats', { stat: 3, statistic: 3 }, { 'how many': 2, 'how long': 3 }],
    ['focus', { focus: 3, specialty: 3, speciality: 3, specialize: 3, specialization: 3, passion: 3, profession: 3, niche: 2, interest: 2,
      passionate: 2, goal: 2, dream: 2, aspire: 2, role: 2, learn: 2, learning: 2, developer: 2, dev: 2, programmer: 2, engineer: 2, coder: 2 },
      { 'what do you do': 4, 'what kind of developer': 4 }],
    ['about', { bio: 3, biography: 3, yourself: 3, introduce: 3, introduction: 3, about: 2, background: 2, story: 2, summary: 2, personality: 2, who: 1 },
      { 'tell me about you': 3, 'who is': 2, 'get to know': 3 }],
    ['personal', { age: 3, birthday: 3, married: 3, girlfriend: 3, boyfriend: 3, wife: 3, husband: 3, religion: 3, salary: 3, zodiac: 3, born: 2, height: 2 },
      { 'how old': 4, 'date of birth': 4 }],
    ['compliment', { awesome: 3, amazing: 3, beautiful: 3, impressive: 3, wow: 3, wonderful: 3, excellent: 3, stunning: 3, gorgeous: 3,
      incredible: 3, fantastic: 3, astig: 3, galing: 3, ganda: 3, nice: 2, cool: 2, love: 2, great: 2, dope: 2, sleek: 2 }, {}]
  ];
  const INTENTS = INTENT_DEFS.map(([id, keys, phrases]) => ({
    id,
    keys: Object.keys(keys).map((w) => [stem(normalize(w)), keys[w]]),
    phrases: Object.keys(phrases).map((p) => [phraseKey(p), phrases[p]])
  }));
  const INTENT_WORDS = new Set();
  INTENTS.forEach((it) => it.keys.forEach(([w]) => INTENT_WORDS.add(w)));

  /* ---------- Entities: things the visitor can name ---------- */
  // Skills from your config (+ common nicknames for them)
  const SKILL_KEYS = new Map();               // key → index in SKILLS
  SKILLS.forEach((s, i) => { const k = s && s.name ? keyOf(s.name) : ''; if (k && !SKILL_KEYS.has(k)) SKILL_KEYS.set(k, i); });
  const SKILL_ALIASES = {
    js: 'JavaScript', ecmascript: 'JavaScript', py: 'Python', sql: 'MySQL', html5: 'HTML', css3: 'CSS', reactjs: 'React',
    ux: 'UI/UX', ui: 'UI/UX', algo: 'Algorithms', dsa: 'Algorithms', 'data structures': 'Algorithms', 'object oriented': 'OOP'
  };
  Object.keys(SKILL_ALIASES).forEach((alias) => {
    const target = SKILL_KEYS.get(keyOf(SKILL_ALIASES[alias]));
    if (target !== undefined && !SKILL_KEYS.has(keyOf(alias))) SKILL_KEYS.set(keyOf(alias), target);
  });

  // Well-known tech that is NOT in your skills, so the bot can say so honestly
  const TECH = ['TypeScript', 'Node.js', 'Express.js', 'Vue', 'Angular', 'Svelte', 'Next.js', 'Django', 'Flask', 'FastAPI', 'Laravel',
    'Kotlin', 'Swift', 'Rust', 'Golang', 'C++', 'C#', '.NET', 'Ruby', 'Docker', 'Kubernetes', 'AWS', 'Azure', 'Firebase', 'Supabase',
    'MongoDB', 'PostgreSQL', 'Postgres', 'SQLite', 'Redis', 'GraphQL', 'Tailwind', 'Bootstrap', 'Sass', 'jQuery', 'Unity', 'Unreal',
    'Godot', 'Roblox', 'Blender', 'Photoshop', 'Illustrator', 'Canva', 'Flutter', 'Dart', 'React Native', 'Android', 'iOS', 'MS Excel',
    'WordPress', 'MATLAB', 'TensorFlow', 'PyTorch', 'Machine Learning', 'Arduino', 'Cybersecurity', 'Perl', 'Scala', 'Haskell', 'Lua',
    'Bash', 'PowerShell', 'Vite', 'Webpack', 'Jira'];
  const TECH_KEYS = new Map();
  TECH.forEach((name) => { const k = keyOf(name); if (k && !SKILL_KEYS.has(k)) TECH_KEYS.set(k, name); });

  const GROUP_KEYS = new Map();               // "frontend" → "Frontend"
  groupMap().forEach((list, g) => { const k = keyOf(g); if (k) GROUP_KEYS.set(k, g); });

  const PROJECT_KEYS = PROJECTS.map((p) => (p && p.title ? keyOf(p.title) : ''));
  const TAG_KEYS = new Map();                 // tag → project indices
  PROJECTS.forEach((p, i) => ((p && p.tags) || []).forEach((t) => {
    const k = keyOf(t);
    if (!k) return;
    if (!TAG_KEYS.has(k)) TAG_KEYS.set(k, []);
    TAG_KEYS.get(k).push(i);
  }));

  // Timeline entries are found by their distinctive words, weighted 1/(entries sharing the word)
  const LOCATION_WORDS = new Set(words(LOCATION));
  const TL_WORDS = TIMELINE.map((t) => new Set(words(t ? [t.title, t.place, t.year].join(' ') : '')
    .filter((w) => w.length > 1 && !STOP.has(w) && !INTENT_WORDS.has(w) && !LOCATION_WORDS.has(w) &&
      (!/^\d+$/.test(w) || /^(19|20)\d\d$/.test(w)))));
  const TL_DF = new Map();
  TL_WORDS.forEach((set) => set.forEach((w) => TL_DF.set(w, (TL_DF.get(w) || 0) + 1)));

  const PLATFORMS = Object.keys(PLATFORM_NAMES);
  const OWNER = new Set(words(FULL).filter((w) => w.length > 2));

  // Your own Q&A from config (wins over everything except commands)
  const FAQ = (Array.isArray(BOT.faq) ? BOT.faq : []).filter((f) => f && f.answer && f.ask)
    .map((f) => ({ answer: String(f.answer), keys: [].concat(f.ask).map(phraseKey).filter((k) => k.trim()) }));

  /* ---------- Spell correction ---------- */
  const VOCAB = new Set(STOP);
  const CORRECTABLE = new Set();
  const learn = (w) => { if (!w) return; VOCAB.add(w); if (w.length >= 4 && !/^\d+$/.test(w)) CORRECTABLE.add(w); };
  INTENTS.forEach((it) => { it.keys.forEach(([w]) => learn(w)); it.phrases.forEach(([p]) => p.trim().split(' ').forEach(learn)); });
  [SKILL_KEYS, TECH_KEYS, GROUP_KEYS, TAG_KEYS].forEach((m) => m.forEach((v, k) => k.split(' ').forEach(learn)));
  PROJECT_KEYS.forEach((k) => k.split(' ').forEach(learn));
  TL_WORDS.forEach((set) => set.forEach(learn));
  OWNER.forEach(learn);
  PLATFORMS.forEach(learn);
  FAQ.forEach((f) => f.keys.forEach((k) => k.trim().split(' ').forEach(learn)));
  // Everyday words (and words used by commands) are known, so they are never "corrected"
  // into a look-alike topic: "still" must not become "skill", "life" must not become "live".
  ('tour next previous back top bottom home spin laptop globe joke help clear reset close hello thanks bye copy section scroll ' +
    'first second third fourth fifth last again another one two three four five around guide start stop end yes sure please ' +
    'able also area away base been both busy came case cast come coming cost data date days deal dear does down each easy else ' +
    'even ever face fact fair fall fast feel fill fine fire food form free full game gave goes gone half hand hard hate head ' +
    'hear held here hide high hold hope hour huge idea into join just keep kept kind knew land late lead left less life line ' +
    'list long lose loss lost main make male mark mean meet mind miss mode move much must name near need news nice none note ' +
    'once only over pack page paid part pass past pick plan play plus poor post pull push quit race rate read real rest rich ' +
    'ride ring rise risk road rock room rule safe said sale same save seat seek seem seen self sell send sent ship shop shot ' +
    'show shut side sign size slow soft sold some song soon sort spot stay step such take task team tell term test text than ' +
    'that then thin time tiny told took town tree trip true turn type unit upon used user view vote wait wake walk wall want ' +
    'warm wave weak wear week well went were what when wide will wind wish wood word wore yard yeah year zero actually after ' +
    'agree ahead allow alone along among apart apply asked avoid aware basic began begin being below birth black board brain ' +
    'break broke carry catch cause check child claim class clean clear click climb clock cloud could count cover crazy cross ' +
    'daily dance doing doubt draft drama drawn dress drink drive early earth eight empty enjoy enter equal error event every ' +
    'exact exist extra false fault field fight final floor force forth found frame fresh front fully funny given glass going ' +
    'grade grand guess guest happy heart heavy hence house human image index inner input issue joint judge known large later ' +
    'laugh layer least leave legal level light limit local logic loose lower lucky magic maker match maybe might minor mixed ' +
    'model money month mouth movie music never night noise north novel occur offer often order other ought outer paint panel ' +
    'paper party peace phase photo piece place plain plane plant plate point power press price pride prime print prior prize ' +
    'proof proud prove quick quiet quite radio raise range ready refer relax reply right river rough round route scale scene ' +
    'scope score sense serve seven shall shape share sharp sheet shift short shown sight since small smart smile solid solve ' +
    'sorry sound south space speed spend spent split sport staff stage stand state steal steam stick still stock stone stood ' +
    'store strip stuck stuff style super sweet table taken taste teach thank theme thick thing think third those threw throw ' +
    'tight title today topic total tough track trade train treat trend trial trust truth twice under union until upper upset ' +
    'usage usual valid value video visit voice waste watch water wheel which while white whole woman world worry worse worst ' +
    'worth would write wrong wrote young youth')
    .split(' ').forEach((w) => VOCAB.add(stem(w)));

  /** Unknown word → closest known word (same first letter; 1 typo for short words, 2 for long ones). */
  function correct(w) {
    if (VOCAB.has(w) || w.length < 4 || /\d/.test(w)) return w;
    const tol = w.length <= 7 ? 1 : 2;
    let best = w, bestD = tol + 1;
    CORRECTABLE.forEach((c) => {
      if (c[0] !== w[0] || Math.abs(c.length - w.length) > tol) return;
      const d = distance(w, c, tol);
      if (d < bestD) { best = c; bestD = d; }
    });
    return best;
  }

  function prep(text) {
    const raw = normalize(text);
    const toks = raw ? raw.split(' ').map((w) => correct(stem(w))) : [];
    return { raw, toks, set: new Set(toks), str: ' ' + toks.join(' ') + ' ', sc: {} };
  }
  const EMPTY = prep('');

  // Entities whose (possibly multi-word) key appears in the message, in reading order
  function findIn(map, q) {
    const hits = [];
    map.forEach((value, key) => { const at = q.str.indexOf(' ' + key + ' '); if (at >= 0) hits.push([at, value, key]); });
    return hits.sort((a, b) => a[0] - b[0]);
  }
  // Everyday words in a timeline entry ("high", "senior", "Jun") only count together with another word,
  // so "are you a senior developer?" doesn't jump to Senior High School but "senior high" does.
  const TL_GENERIC = new Set(('high senior junior inc corp ltd llc co jan feb mar apr may jun jul aug sep sept oct nov dec ' +
    'present now current today').split(' '));
  function findTimeline(q) {
    let best = -1, bestS = 0, bestStrong = 0, second = 0;
    TL_WORDS.forEach((set, i) => {
      let s = 0, strong = 0;
      set.forEach((w) => {
        if (!q.set.has(w)) return;
        s += 1 / TL_DF.get(w);
        if (!TL_GENERIC.has(w)) strong += 1 / TL_DF.get(w);
      });
      if (s > bestS) { second = bestS; bestS = s; bestStrong = strong; best = i; } else if (s > second) second = s;
    });
    return (bestStrong >= 1 || bestS >= 2) && bestS > second ? best : -1;
  }
  function findCredential(q) {
    const list = credItems('all');
    for (let i = 0; i < list.length; i++) {
      const k = keyOf(list[i].title);
      if (k.length >= 6 && q.str.includes(' ' + k + ' ')) return i;
    }
    return -1;
  }
  const ORD = new Map([['first', 0], ['1st', 0], ['second', 1], ['2nd', 1], ['third', 2], ['3rd', 2], ['fourth', 3], ['4th', 3],
    ['fifth', 4], ['5th', 4], ['sixth', 5], ['6th', 5], ['seventh', 6], ['7th', 6], ['eighth', 7], ['8th', 7], ['ninth', 8], ['9th', 8],
    ['tenth', 9], ['10th', 9]]);
  function ordinal(q, n) {
    if (!n) return -1;
    if (q.set.has('last')) return n - 1;
    for (const t of q.toks) if (ORD.has(t)) return ORD.get(t) < n ? ORD.get(t) : -1;
    const m = q.raw.match(/\b(?:number|no|num|project|certificate|diploma|credential|cert)s?\s*(\d{1,2})\b/);
    return m && Number(m[1]) >= 1 && Number(m[1]) <= n ? Number(m[1]) - 1 : -1;
  }

  /* ================= Replies ================= */
  // A reply: text (safe mini-markup), suggestion chips, page actions to run, and the face Ezeekiel makes
  // (optional: think() picks one from the kind of reply). `more` = follow-up messages, e.g. a punchline.
  const R = (text, chips, actions, mood) => ({ text, chips: (chips || []).filter(Boolean), actions: actions || [], mood });
  const sayChip = (label, text) => ({ label, say: text || label });
  const copyChip = (text, what, label) => (text ? { label: label || 'Copy', act: { do: 'copy', text, what } } : null);
  const linkChip = (label, href) => (href ? { label, href } : null);
  const CHIP = {
    tour: sayChip('🧭 Take the tour', 'Give me the tour'),
    about: sayChip('About ' + FIRST, 'Tell me about ' + FIRST),
    skills: sayChip('Skills', 'What are the skills?'),
    projects: sayChip('Projects', 'Show me the projects'),
    journey: sayChip('Journey', 'Show the journey'),
    creds: sayChip('Certificates', 'Show the certificates'),
    contact: sayChip('Contact', 'How can I get in touch?'),
    help: sayChip('What can you do?'),
    built: sayChip('How was this built?', 'How was this site built?')
  };
  const mainChips = () => [CHIP.tour, CHIP.projects, CHIP.skills, CHIP.contact];
  const emailChip = () => copyChip(EMAIL, 'email address', 'Copy email');
  const ctx = { last: null, pending: null };   // what we just talked about / a yes-no question we asked

  /* ---------- Fun: jokes, facts and games ---------- */
  const funChip = () => sayChip('🎮 Play a game', "Let's play a game");

  // [setup, punchline]: the punchline arrives as a second message, after a little pause
  const JOKES = [
    ['Why do programmers prefer dark mode?', 'Because light attracts bugs! 🐛'],
    ['Why did the developer go broke?', 'They used up all their cache. 💸'],
    ['How many programmers does it take to change a light bulb?', "None — that's a hardware problem. 💡"],
    ['Why do Java developers wear glasses?', "Because they don't C#. 👓"],
    ["What's a computer's favourite snack?", 'Microchips! 🍟'],
    ['A SQL query walks into a bar, walks up to two tables and asks…', '“Can I join you?” 🍻'],
    ['Why did the functions stop calling each other?', 'They had too many arguments. 😤'],
    ['What do you call eight hobbits?', 'A hobbyte! 😄'],
    ['Why did the computer go to the doctor?', 'It had a virus! 🤒'],
    ['What did the router say to the doctor?', 'It hurts when IP. 🩺'],
    ['Why do programmers mix up Halloween and Christmas?', 'Because Oct 31 == Dec 25! 🎃🎄'],
    ['Why did the PowerPoint presentation cross the road?', 'To get to the other slide. 😄'],
    ['There are 10 kinds of people in the world…', "Those who understand binary, and those who don't. 🤓"],
    ["I'd tell you a UDP joke…", '…but you might not get it. 📦'],
    ['Why are keyboards always tired?', 'Because they have two shifts. ⌨️'],
    ["Why don't robots ever panic?", 'They have nerves of steel. 🤖']
  ];
  let jokeAt = Math.floor(Math.random() * JOKES.length);
  function hJoke() {
    jokeAt = (jokeAt + 1) % JOKES.length;
    ctx.last = { kind: 'joke' };
    const [setup, punch] = JOKES[jokeAt];
    return Object.assign(R(setup, [{ label: 'Another one 😄', reply: hJoke }, funChip(), CHIP.projects], [], 'wink'),
      { more: [{ text: punch, mood: 'laugh' }] });
  }

  const FACTS = [
    'The first computer “bug” was a real moth! In 1947, engineers found one stuck in a relay of the Harvard Mark II and taped it into their logbook. 🦋',
    'JavaScript was created by Brendan Eich in about **10 days**, back in 1995. ⚡',
    "The world's first website is still online at **info.cern.ch** — Tim Berners-Lee published it in 1991. 🌐",
    "Python isn't named after the snake: Guido van Rossum named it after the comedy show “Monty Python's Flying Circus”. 🐍",
    'Email is older than the web: Ray Tomlinson sent the first network email in 1971 — and picked the **@** sign for it. 📧',
    'The first computer mouse (1964, Douglas Engelbart) had a **wooden** shell. 🖱️',
    'The word “pixel” is short for **picture element**. 🟩',
    'The Apollo 11 guidance computer had about **4 KB** of RAM — a phone today has millions of times more. 🚀',
    'CAPTCHA stands for “Completely Automated Public Turing test to tell Computers and Humans Apart”. 🤖',
    'The first YouTube video, “Me at the zoo”, was uploaded on April 23, 2005. 🐘',
    '“Byte” is spelled with a y on purpose, so it could never be mistaken for “bit”. 💾',
    "Ada Lovelace is often called the first programmer: she published an algorithm for Charles Babbage's Analytical Engine in 1843. 👩‍💻",
    'Firefox was first called Phoenix, then Firebird, before it became Firefox in 2004. 🦊',
    'The QWERTY keyboard layout comes from typewriters of the 1870s. ⌨️',
    'Linus Torvalds, who created Linux, also created Git — in 2005. 🌱',
    'The valley behind this page is drawn live by your graphics card (WebGL + Three.js) — there are no image or video files in it at all. 🏞️'
  ];
  let factAt = Math.floor(Math.random() * FACTS.length);
  function hFact() {
    factAt = (factAt + 1) % FACTS.length;
    ctx.last = { kind: 'fact' };
    return R(`**Fun fact:** ${FACTS[factAt]}`, [{ label: 'Another fact 🤓', reply: hFact }, sayChip(`A fact about ${FIRST}`, `Fun fact about ${FIRST}`), funChip()], [], 'excited');
  }
  // Facts about the developer come only from config/profile.js — never made up
  function factsAboutOwner() {
    const out = [];
    const top = topSkills(3);
    if (top[0]) out.push(`${FIRST}'s strongest skill is **${top[0].name}**${top[0].level ? ` (${top[0].level}%)` : ''}.`);
    if (LOCATION) out.push(`${FIRST} is based in **${LOCATION}**.`);
    const work = TIMELINE.find((t) => t && t.title && t.type === 'work');
    if (work) out.push(`${FIRST} worked as ${/^[aeiou]/i.test(work.title) ? 'an' : 'a'} **${work.title}**${work.place ? ` at ${work.place}` : ''}${work.year ? ` (${work.year})` : ''}.`);
    const n = SKILLS.filter((s) => s && s.name).length;
    if (n > 3) out.push(`${FIRST} lists **${plural(n, 'skill')}** — ${joinList(top.map((s) => s.name))} and more.`);
    STATS.forEach((s) => out.push(`Quick stat — **${s.value}${s.suffix || ''}** ${String(s.label).toLowerCase()}.`));
    out.push(`${FIRST} built this whole site — the 3D valley, the skills globe and me — with plain JavaScript. 🛠️`);
    return out;
  }
  let ownerFactAt = -1;
  function hOwnerFact() {
    const list = factsAboutOwner();
    ownerFactAt = ownerFactAt < 0 ? Math.floor(Math.random() * list.length) : (ownerFactAt + 1) % list.length;
    ctx.last = { kind: 'owner-fact' };
    return R(`**Fun fact about ${FIRST}:** ${list[ownerFactAt]}`, [{ label: 'Another one', reply: hOwnerFact }, CHIP.about, CHIP.projects], [], 'happy');
  }

  // Mini games. While one runs, answers that fit it are moves; anything else is answered as usual.
  let game = null;
  const gameMenuChips = () => [sayChip('🪨 Rock paper scissors', 'Play rock paper scissors'), sayChip('🔢 Guess the number', 'Play guess the number'),
    sayChip('🧠 Trivia', 'Play trivia'), sayChip('🪙 Flip a coin'), sayChip('🎲 Roll a die'), sayChip('🎱 Magic 8-ball', 'Magic 8 ball')];
  const hGames = () => R("Let's play! 🎮 Pick a game:", gameMenuChips(), [], 'excited');
  const otherGames = () => sayChip('Other games', "Let's play a game");

  const RPS = { rock: ['🪨', 'Rock'], paper: ['📄', 'Paper'], scissors: ['✂️', 'Scissors'] };
  const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
  const rpsChips = () => [sayChip('🪨 Rock', 'rock'), sayChip('📄 Paper', 'paper'), sayChip('✂️ Scissors', 'scissors'), sayChip('Stop playing', 'stop')];
  function startRps() {
    game = { kind: 'rps', you: 0, me: 0 };
    ctx.last = { kind: 'game', start: startRps };
    return R('Rock, paper, scissors — **shoot!** Pick one 👇', rpsChips(), [], 'excited');
  }
  function rpsMove(raw) {
    const said = ['rock', 'paper', 'scissors'].filter((k) => ({ rock: /\b(rock|bato|stone)\b/, paper: /\b(paper|papel)\b/, scissors: /\b(scissors?|gunting)\b/ })[k].test(raw));
    if (said.length !== 1) return null;                    // "rock paper scissors" = asking for the game, not a move
    const you = said[0], mine = pick(Object.keys(RPS));
    let line, mood;
    if (you === mine) { line = "It's a **tie**! Great minds… 🤝"; mood = 'thinking'; }
    else if (BEATS[you] === mine) { game.you++; line = `${RPS[you][1]} beats ${RPS[mine][1].toLowerCase()} — **you win** this round! 😮`; mood = 'surprised'; }
    else { game.me++; line = `${RPS[mine][1]} beats ${RPS[you][1].toLowerCase()} — **I win!** 😎`; mood = 'cool'; }
    return R(`I picked ${RPS[mine][0]} **${RPS[mine][1]}**… ${line}\nScore: you **${game.you}** – me **${game.me}**`, rpsChips(), [], mood);
  }

  const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
    'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
  const giveUpChip = () => sayChip('Give up', 'I give up');
  function startGuess() {
    game = { kind: 'guess', n: 1 + Math.floor(Math.random() * 20), tries: 0 };
    ctx.last = { kind: 'game', start: startGuess };
    return R("I'm thinking of a number from **1 to 20**… 🤔 Take a guess!", [giveUpChip()], [], 'thinking');
  }
  function guessMove(raw) {
    if (/\b(give up|i give up|tell me|reveal|what is it|what was it|i quit)\b/.test(raw)) {
      const n = game.n;
      game = null;
      return R(`It was **${n}**! 😄 Want to try again?`, [sayChip('Play again', 'Play guess the number'), otherGames()], [], 'wink');
    }
    const digits = raw.match(/\b(\d{1,3})\b/);
    const word = raw.split(' ').length <= 3 ? raw.split(' ').map((w) => NUMBER_WORDS.indexOf(w)).find((i) => i >= 0) : undefined;
    const g = digits ? Number(digits[1]) : word;
    if (g === undefined) return null;                      // not a guess: answer it normally
    if (g < 1 || g > 20) return R('Between **1 and 20**, please! 🙂', [giveUpChip()], [], 'confused');
    game.tries++;
    if (g === game.n) {
      const t = game.tries;
      game = null;
      return R(`🎉 **Yes — it was ${g}!** You got it in **${t} ${t === 1 ? 'try' : 'tries'}**${t <= 3 ? '. Are you a mind reader?! 🤯' : '.'}`,
        [sayChip('Play again', 'Play guess the number'), otherGames(), CHIP.projects], [], 'excited');
    }
    const close = Math.abs(g - game.n) <= 2;
    return R(`${g < game.n ? 'Higher! ⬆️' : 'Lower! ⬇️'}${close ? " You're so close! 🔥" : ''}`, [giveUpChip()], [], close ? 'excited' : 'thinking');
  }

  // [question, options, index of the right answer]
  const TRIVIA = [
    ['What does **HTML** stand for?', ['HyperText Markup Language', 'High Tech Modern Language', 'Hyperlink Text Making Language'], 0],
    ['What does **CSS** stand for?', ['Creative Style System', 'Cascading Style Sheets', 'Computer Styled Sections'], 1],
    ['How many **bits** are in a byte?', ['4', '16', '8'], 2],
    ['Which company first created **JavaScript**?', ['Netscape', 'Microsoft', 'Sun Microsystems'], 0],
    ['Who is often called the **first computer programmer**?', ['Alan Turing', 'Ada Lovelace', 'Grace Hopper'], 1],
    ['What does **CPU** stand for?', ['Computer Power Unit', 'Central Program Utility', 'Central Processing Unit'], 2],
    ['What is binary **1010** as a normal (decimal) number?', ['10', '8', '12'], 0],
    ['Which symbol starts a comment in **Python**?', ['//', '#', '<!--'], 1],
    ['What does **WWW** stand for?', ['World Wide Web', 'Wide World Web', 'Web World Wide'], 0],
    ['In what year did the **first website** go online?', ['1985', '1999', '1991'], 2],
    ['What is the capital of the **Philippines**?', ['Cebu City', 'Manila', 'Davao City'], 1],
    ['Which planet is known as the **Red Planet**?', ['Mars', 'Venus', 'Jupiter'], 0],
    ['What is the **largest ocean** on Earth?', ['Atlantic', 'Indian', 'Pacific'], 2],
    ['Which library draws the **3D valley** behind this page?', ['jQuery', 'Three.js', 'Bootstrap'], 1],
    ['The **Python** language is named after…', ['A snake', 'A comedy group (Monty Python)', 'A Greek myth'], 1]
  ];
  const LETTERS = ['A', 'B', 'C'];
  function triviaAsk() {
    const [q, opts] = TRIVIA[game.qs[game.i]];
    return `**Question ${game.i + 1}/${game.qs.length}:** ${q}\n${opts.map((o, k) => `• **${LETTERS[k]})** ${o}`).join('\n')}`;
  }
  const triviaChips = () => TRIVIA[game.qs[game.i]][1].map((o, k) => sayChip(`${LETTERS[k]}) ${o}`, LETTERS[k].toLowerCase())).concat(sayChip('Stop', 'stop'));
  function startTrivia() {
    const order = TRIVIA.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    game = { kind: 'trivia', qs: order.slice(0, 5), i: 0, score: 0 };
    ctx.last = { kind: 'game', start: startTrivia };
    return R(`Trivia time! 🧠 Five quick questions.\n${triviaAsk()}`, triviaChips(), [], 'excited');
  }
  function triviaMove(raw) {
    const [, opts, answer] = TRIVIA[game.qs[game.i]];
    const m = raw.match(/^(?:answer |option |letter |it |its |it is |is it )?([abc123])$/);
    const k = m ? ('abc'.indexOf(m[1]) >= 0 ? 'abc'.indexOf(m[1]) : Number(m[1]) - 1)
      : opts.findIndex((o) => normalize(o) === raw || (raw.length > 2 && normalize(o).split(' ').length > 1 && normalize(o).includes(raw)));
    if (k < 0) return null;
    const right = k === answer;
    if (right) game.score++;
    const verdict = right ? pick(['✅ **Correct!**', '✅ **Yes!** Nice one.', '✅ **Spot on!**']) : `❌ Not quite — it's **${LETTERS[answer]}) ${opts[answer]}**.`;
    game.i++;
    if (game.i < game.qs.length) return R(`${verdict}\n${triviaAsk()}`, triviaChips(), [], right ? 'excited' : 'sad');
    const s = game.score, n = game.qs.length;
    game = null;
    return R(`${verdict}\nThat's the quiz! You scored **${s}/${n}** ${s === n ? '🏆 Perfect!' : s >= 3 ? '🎉' : '— good try! 💪'}`,
      [sayChip('Play again', 'Play trivia'), otherGames(), CHIP.projects], [], s >= 3 ? 'excited' : 'wink');
  }

  const EIGHT_BALL = ['It is certain. ✨', 'Without a doubt. 😎', 'Yes — definitely! 👍', 'Most likely. 🙂', 'Signs point to yes. 👉', 'Outlook good. 🌤️',
    'Reply hazy… try again. 🌫️', 'Ask again later. ⏳', 'Better not tell you now. 🤐', 'Cannot predict now. 🔮', "Don't count on it. 🙅", 'Very doubtful. 🤨'];
  function start8Ball() {
    game = { kind: '8ball' };
    ctx.last = { kind: 'game', start: start8Ball };
    return R('🎱 Ask me any **yes-or-no** question…', [], [], 'thinking');
  }
  function eightBallMove(raw, text) {
    if (!/\?\s*$/.test(String(text)) && !/^(will|should|shall|is|am|are|was|do|does|did|can|could|would|may|might|have|has)\b/.test(raw)) return null;
    game = null;                                           // one answer per shake: later questions are answered normally
    const i = Math.floor(Math.random() * EIGHT_BALL.length);   // yes … maybe … no: his face follows the answer
    return R(`🎱 (shake, shake…) **${EIGHT_BALL[i]}**`, [sayChip('Ask another 🎱', 'Magic 8 ball'), otherGames()], [], i < 6 ? 'excited' : i < 10 ? 'thinking' : 'sad');
  }
  // Said something that isn't a move (and isn't anything else either): remind them what we're playing
  function gameHint() {
    if (!game) return null;
    const stop = sayChip('Stop playing', 'stop');
    if (game.kind === 'rps') return R('We\'re mid-game! Pick **rock**, **paper** or **scissors** 👇 (or say “stop”)', rpsChips(), [], 'thinking');
    if (game.kind === 'guess') return R('Still guessing! Pick a number from **1 to 20** 🔢 (or say “give up”)', [giveUpChip(), stop], [], 'thinking');
    if (game.kind === 'trivia') return R(`Answer with **A**, **B** or **C** 👇\n${triviaAsk()}`, triviaChips(), [], 'thinking');
    if (game.kind === '8ball') return R('🎱 Ask me a **yes-or-no** question — like “Will it rain tomorrow?”', [stop], [], 'thinking');
    return null;
  }

  function hCoin() {
    ctx.last = { kind: 'game', start: hCoin };
    return R(`🪙 Flipping… **${pick(['Heads', 'Tails'])}!**`, [sayChip('Flip again', 'Flip a coin'), sayChip('🎲 Roll a die'), otherGames()], [], 'excited');
  }
  function hDice(raw) {
    const two = /\b(2|two|pair of)\b/.test(raw);
    const roll = () => 1 + Math.floor(Math.random() * 6);
    const a = roll(), b = roll();
    ctx.last = { kind: 'game', start: () => hDice(raw) };
    return R(two ? `🎲🎲 You rolled **${a}** and **${b}** — that's **${a + b}**!` : `🎲 You rolled a **${a}**!`,
      [sayChip('Roll again', two ? 'Roll two dice' : 'Roll a die'), sayChip('🪙 Flip a coin'), otherGames()], [], a === 6 || (two && a === b) ? 'excited' : 'happy');
  }

  const STOP_GAME = /^(stop|quit|exit|end|enough|cancel|no more|stop playing|end game|end the game|quit game|stop the game|i m done|im done|i am done|done)( please| thanks| thank you| po)?$/;
  function gameTurn(raw, text) {
    if (STOP_GAME.test(raw)) {
      const g = game;
      game = null;
      const extra = g.kind === 'rps' ? ` Final score: you **${g.you}** – me **${g.me}**.` : g.kind === 'guess' ? ` (It was **${g.n}**, by the way!)`
        : g.kind === 'trivia' && g.i ? ` You got **${g.score}/${g.i}** right.` : '';
      return R(`Game over! 🏁${extra} What next?`, [otherGames(), CHIP.projects, CHIP.skills, CHIP.contact], [], 'wink');
    }
    if (/\bplay\b|\bgames?\b|\btrivia\b|\bquiz\b/.test(raw)) return null;   // asking for a (new) game
    if (game.kind === 'rps') return rpsMove(raw);
    if (game.kind === 'guess') return guessMove(raw);
    if (game.kind === 'trivia') return triviaMove(raw);
    if (game.kind === '8ball') return eightBallMove(raw, text);
    return null;
  }

  /* ---------- Ezeekiel's own tricks and small talk (his body moves through { do: 'ez' } actions) ---------- */
  const EZ = (act, extra) => Object.assign({ do: 'ez', act }, extra);
  const tap = isTouch ? 'tap' : 'click';
  const hDance = () => R(pick(['💃 Watch this!', '🕺 Let me show you my moves!', '🎶 Dance break!']), [{ label: 'Again! 🎵', reply: hDance }, sayChip('Do a flip'), funChip()], [EZ('dance')], 'excited');
  const hFlip = () => R(pick(['Hup! 🤸', 'Watch this — backflip! 🤸', 'Wheee! 🌀']), [{ label: 'Again!', reply: hFlip }, sayChip('Dance!', 'Dance'), CHIP.projects], [EZ('flip')], 'excited');
  const hJump = () => R(pick(['Boing! 🐸', 'Hop hop! 🐰']), [{ label: 'Higher!', reply: hJump }, sayChip('Dance!', 'Dance')], [EZ('jump')], 'happy');
  const hComeHere = () => R(pick(['Coming! 🏃', "I'm right here! 👋"]), mainChips(), [EZ('home')], 'happy');
  const hHide = () => R(`Okay, I'll hide… 🙈 I'll be peeking from the side — ${tap} me when you need me!`, [], [{ do: 'close' }, EZ('peek')], 'wink');
  const hSleep = () => R(pick(['Yaaawn… 😴 Wake me if you need anything.', 'Nap time! 😴 Zzz…']), [sayChip('Wake up!', 'Wake up')], [EZ('sleep')], 'sleepy');
  const hWake = () => R(pick(["I'm up! I'm up! 😳", 'Huh? Oh — hi there! 👋']), mainChips(), [EZ('wake')], 'surprised');
  const hEmotions = () => R("Here are all my faces — watch me! 👀", [sayChip('Dance!', 'Dance'), funChip()], [EZ('moods')], 'excited');
  const FACE_WORDS = { happy: 'happy', smile: 'happy', sad: 'sad', cry: 'sad', crying: 'sad', cool: 'cool', surprised: 'surprised', shocked: 'surprised',
    sleepy: 'sleepy', tired: 'sleepy', confused: 'confused', dizzy: 'dizzy', love: 'love', loving: 'love', excited: 'excited', wink: 'wink',
    winking: 'wink', laugh: 'laugh', laughing: 'laugh', thinking: 'thinking', neutral: 'neutral', normal: 'neutral', angry: 'cool', mad: 'cool' };
  const FACE_EMOJI = { happy: '😄', sad: '😢', cool: '😎', surprised: '😮', sleepy: '😴', confused: '😕', dizzy: '😵', love: '😍',
    excited: '🤩', wink: '😉', laugh: '😆', thinking: '🤔', neutral: '🙂' };
  function hFace(raw) {
    const w = raw.split(' ').find((x) => FACE_WORDS[x]);
    const mood = FACE_WORDS[w] || 'happy';
    const text = /angry|mad/.test(w) ? "I don't really do angry… how about cool? 😎" : `${pick(['Like this?', 'How about this one?', 'Ta-da!'])} ${FACE_EMOJI[mood]}`;
    return R(text, [sayChip('Show me all your faces'), funChip()], [EZ('mood', { mood })], mood);
  }
  const hColor = () => R('Mint green, obviously — just look at me! 💚', [sayChip('Fun fact'), CHIP.projects], [], 'happy');
  const hFood = () => R('Cookies! 🍪 …the browser kind, obviously. 😄', [sayChip('Tell me a joke'), CHIP.projects], [], 'wink');
  const hSing = () => R("🎵 Do, re, mi, fa, so-lution… 🎶\nOkay — I'm better at code than at singing. 😅", [sayChip('Dance!', 'Dance'), sayChip('Tell me a joke')], [EZ('dance')], 'excited');
  const STORIES = [
    'Once upon a time, a little round guide lived in the corner of a portfolio. Every day, visitors came by, and every day he showed them something new… until one visitor asked him for a story. So he told one. **The end.** 📖',
    'A tiny bug crept into a codebase. Nobody noticed it for weeks — until the night before a demo. A brave developer found it, fixed it, and wrote a test so it could never come back. 🐛➡️✅ **The end.**',
    'Once, a pixel wanted to be a whole picture. So it called its friends… and together they became this page. 🟩🟩🟩 **The end.**'
  ];
  const hStory = () => R(pick(STORIES), [sayChip('Another story', 'Tell me a story'), sayChip('Tell me a joke'), sayChip('Fun fact')], [], 'happy');
  const hLove = () => R(`Aww! 💚 That made my day. ${FIRST} would love to hear from you too${EMAIL ? ` — **${EMAIL}**` : ''}!`, [emailChip(), CHIP.projects], [EZ('love')], 'love');
  const hInsult = () => R("Ouch… 😢 I'm still learning. Tell me what you were looking for and I'll do my best!", [CHIP.help, CHIP.projects, CHIP.contact], [], 'sad');
  const hMaker = () => R(`${FIRST} made me, as part of this portfolio. 🛠️ I'm plain JavaScript living in your browser — no AI service, nothing is sent anywhere.`, [CHIP.built, CHIP.about], [], 'happy');
  const hDoing = () => R(pick(['Just floating around, keeping an eye on your cursor. 👀', 'Hanging out in my corner, waiting for questions! 🙂']), mainChips(), [], 'happy');
  const hWhereAreYou = () => R(`Right here! 👋 You can drag me around the screen if you like.`, mainChips(), [EZ('wave')], 'happy');
  const hDoYouSleep = () => R('Only when you leave me alone for a bit… 😴 Stay still for a while and see!', mainChips(), [], 'sleepy');
  const hAge = () => R(`Me? I'm brand new — I was born together with this portfolio! 🐣\nIf you meant ${FIRST}, that's not something the site covers${EMAIL ? ` — but feel free to ask at **${EMAIL}**` : ''}.`,
    [emailChip(), CHIP.about], [], 'happy');
  const hTickle = () => R(pick(['Hehehe — stop it! 🤭', 'Ahaha, that tickles! 😆']), [], [EZ('giggle')], 'laugh');

  function hSection(id) {
    const h = { home: hHome, about: hAbout, skills: hSkills, projects: hProjects, journey: hJourney, credentials: hCreds, contact: hContact }[id];
    return h ? h(EMPTY) : hHome();
  }

  function hHome() {
    ctx.last = { kind: 'section', id: 'home' };
    return R(`🏠 Back to the top — welcome to **${FULL}**'s portfolio.`, mainChips(), [{ do: 'section', id: 'home' }]);
  }

  function hAbout() {
    ctx.last = { kind: 'section', id: 'about' };
    const intro = (C.about || [])[0] || C.tagline || '';
    let t = `Meet **${FULL}** — ${ROLE}${LOCATION ? ` from ${LOCATION}` : ''}.`;
    if (intro) t += `\nIn ${FIRST}'s words: “${clip(intro, 220)}”`;
    if (STATS.length) t += '\n' + STATS.map((s) => '• ' + statText(s)).join('\n');
    return R(t, [CHIP.skills, CHIP.projects, CHIP.journey], [{ do: 'section', id: 'about' }]);
  }

  function hSkills(q) {
    q = q || EMPTY;
    ctx.last = { kind: 'skills' };
    const top = topSkills(3);
    if (!top.length) return R('No skills are listed yet.', mainChips(), [{ do: 'section', id: 'skills' }]);
    const groups = Array.from(groupMap().keys());
    const groupChips = groups.slice(0, 3).map((g) => sayChip(g, `${g} skills`));
    if (/\b(best|top|strongest|strength|main|favorite|favourite|strong)\b/.test(q.raw)) {
      return R(`${FIRST}'s strongest skills:\n${top.map((s) => `• **${s.name}** — ${s.level}%`).join('\n')}`,
        groupChips.concat(CHIP.projects), [{ do: 'skill', name: top[0].name }]);
    }
    return R(`${FIRST} works with **${plural(SKILLS.filter((s) => s && s.name).length, 'skill')} & tools** across ${joinList(groups)}.\n` +
      `Top of the list: ${joinList(top.map((s) => `**${s.name}** (${s.level}%)`))}.\nAsk me about any of them — or drag the globe to spin it.`,
      groupChips.concat(CHIP.projects), [{ do: 'section', id: 'skills' }, { do: 'globe' }]);
  }

  const levelWord = (n) => (n >= 85 ? 'one of the strongest' : n >= 70 ? 'confident' : n >= 55 ? 'comfortable and growing' : 'still learning');
  function hSkill(idxs, q) {
    q = q || EMPTY;
    const list = idxs.map((i) => SKILLS[i]).filter(Boolean);
    if ((q.sc.projects || 0) >= 2) return hProjects(q, list[0]);      // "projects that use Python"
    if (list.length > 1) {
      ctx.last = { kind: 'skills' };
      return R(list.map((s) => `• **${s.name}** — ${Number(s.level) || 0}% (${s.group || 'Other'})`).join('\n'),
        [CHIP.skills, CHIP.projects], [{ do: 'skill', name: list[0].name }]);
    }
    const s = list[0], lvl = Number(s.level) || 0;
    const used = PROJECTS.filter((p) => p && (p.tags || []).some((t) => keyOf(t) === keyOf(s.name))).map((p) => `**${p.title}**`);
    const peers = SKILLS.filter((x) => x && x !== s && x.name && (x.group || '') === (s.group || '')).map((x) => x.name).slice(0, 4);
    let t = `**${s.name}**: ${lvl}% — ${levelWord(lvl)}.`;
    if (used.length) t += `\nUsed in ${joinList(used)}.`;
    if (peers.length) t += `\nAlso in ${s.group || 'this group'}: ${joinList(peers)}.`;
    ctx.last = { kind: 'skill' };
    return R(t, [sayChip('Strongest skills', 'What are the best skills?'), used.length ? CHIP.projects : null, CHIP.contact],
      [{ do: 'skill', name: s.name }]);
  }

  function hGroup(g) {
    const list = (groupMap().get(g) || []).slice().sort((a, b) => (b.level || 0) - (a.level || 0));
    ctx.last = { kind: 'skills' };
    const others = Array.from(groupMap().keys()).filter((x) => x !== g).slice(0, 3).map((x) => sayChip(x, `${x} skills`));
    return R(`**${g}**:\n${list.map((s) => `• ${s.name} — ${Number(s.level) || 0}%`).join('\n')}`, others.concat(CHIP.projects),
      [{ do: 'group', name: g }]);
  }

  function hTech(name) {
    ctx.last = { kind: 'skills' };
    const names = SKILLS.filter((s) => s && s.name).map((s) => s.name);
    return R(`**${name}** isn't on ${FIRST}'s skill list. Here's the current toolkit: ${joinList(names.slice(0, 9))}${names.length > 9 ? ' and more' : ''}.`,
      [CHIP.skills, CHIP.contact], [{ do: 'section', id: 'skills' }]);
  }

  function hProjects(q, skill, only) {
    q = q || EMPTY;
    const real = PROJECTS.map((p, i) => i).filter((i) => PROJECTS[i] && PROJECTS[i].title);
    if (!real.length) return R('No projects are listed yet — check back soon!', mainChips(), [{ do: 'section', id: 'projects' }]);
    const ord = ordinal(q, PROJECTS.length);
    if (!skill && !only && ord >= 0 && PROJECTS[ord]) return hProject(ord);
    let idx = only || real, head;
    if (skill) {
      const k = keyOf(skill.name);
      const hit = real.filter((i) => (PROJECTS[i].tags || []).some((t) => keyOf(t) === k));
      if (hit.length) { idx = hit; head = `Projects built with **${skill.name}**:`; } else head = `No listed project uses **${skill.name}** yet — here's everything:`;
    } else if (only) {
      head = "Here's what matches:";
    } else {
      const st = statFind(/project/i);
      head = `Here ${real.length === 1 ? 'is' : 'are'} ${FIRST}'s featured project${real.length === 1 ? '' : 's'}${st ? ` (${statText(st)} overall)` : ''}:`;
    }
    ctx.last = { kind: 'projects' };
    const lines = idx.slice(0, 6).map((i) => { const p = PROJECTS[i]; return `• **${p.title}**${(p.tags || []).length ? ` — ${p.tags.join(', ')}` : ''}`; });
    return R(`${head}\n${lines.join('\n')}`, idx.slice(0, 4).map((i) => sayChip(PROJECTS[i].title, `Tell me about ${PROJECTS[i].title}`)),
      [idx.length === 1 ? { do: 'project', index: idx[0] } : { do: 'section', id: 'projects' }]);
  }

  function hProject(i) {
    const p = PROJECTS[i];
    if (!p || !p.title) return hProjects();
    ctx.last = { kind: 'project', i };
    let t = `**${p.title}**${p.description ? ` — ${p.description}` : ''}`;
    if ((p.tags || []).length) t += `\nBuilt with ${joinList(p.tags.map((x) => `**${x}**`))}.`;
    const next = PROJECTS[i + 1] && PROJECTS[i + 1].title ? { label: 'Next project →', reply: () => hProject(i + 1) } : null;
    let link = null;
    if (p.link && p.link.charAt(0) === '#') { const id = p.link.slice(1); if (byId(id)) link = { label: 'Take me there', reply: () => hSection(id) }; }
    else if (p.link) link = linkChip('View project', p.link);
    return R(t, [link, next, CHIP.contact], [{ do: 'project', index: i }]);
  }

  const tlLine = (t) => `• **${t.title}** — ${[t.place, t.year].filter(Boolean).join(', ')}`;
  function hJourney() {
    ctx.last = { kind: 'journey' };
    const items = TIMELINE.filter((t) => t && t.title);
    if (!items.length) return R('The timeline is empty for now.', mainChips(), [{ do: 'section', id: 'journey' }]);
    return R(`${FIRST}'s journey so far:\n${items.map(tlLine).join('\n')}`,
      [sayChip('Education'), sayChip('Experience', 'Work experience'), CHIP.creds], [{ do: 'section', id: 'journey' }]);
  }

  function hTimeline(i) {
    const t = TIMELINE[i];
    if (!t || !t.title) return hJourney();
    ctx.last = { kind: 'timeline', i };
    let s = `**${t.title}**${t.place ? ` · ${t.place}` : ''}${t.year ? ` (${t.year})` : ''}`;
    if (t.description) s += `\n${t.description}`;
    const next = TIMELINE[i + 1] && TIMELINE[i + 1].title ? { label: 'Next →', reply: () => hTimeline(i + 1) } : null;
    return R(s, [next, CHIP.journey, CHIP.contact], [{ do: 'timeline', index: i }]);
  }

  const entriesOf = (work) => TIMELINE.map((t, i) => [t, i]).filter(([t]) => t && t.title && (t.type === 'work') === work);
  function hEducation() {
    const items = entriesOf(false);
    ctx.last = { kind: 'journey' };
    let s = INFO.Education ? `🎓 Education: **${INFO.Education}**` : '🎓 Education:';
    if (items.length) s += '\n' + items.map(([t]) => tlLine(t)).join('\n');
    return R(s, [sayChip('Experience', 'Work experience'), CHIP.creds],
      [items.length ? { do: 'timeline', index: items[0][1] } : { do: 'section', id: 'journey' }]);
  }
  function hExperience() {
    const items = entriesOf(true);
    if (!items.length) return R(`No work experience is listed yet — ${FIRST} is ${lowerFirst(C.status || 'open to opportunities')}.`, [CHIP.contact, CHIP.journey], [{ do: 'section', id: 'journey' }]);
    if (items.length === 1) { const r = hTimeline(items[0][1]); r.text = '💼 ' + r.text; return r; }
    ctx.last = { kind: 'journey' };
    return R(`💼 Experience:\n${items.map(([t]) => tlLine(t)).join('\n')}`, [sayChip('Education'), CHIP.contact],
      [{ do: 'timeline', index: items[0][1] }]);
  }

  function hCreds(q) {
    q = q || EMPTY;
    ctx.last = { kind: 'credentials' };
    const n = credCounts(), total = n.certificates + n.diplomas;
    if (!total) {
      const st = statFind(/certif/i);
      return R(st ? `📜 ${FIRST} has earned **${st.value}${st.suffix || ''} ${String(st.label).toLowerCase()}** — the gallery is still being filled in, so check back soon!`
        : '📜 The certificates gallery is still being filled in — check back soon!', [CHIP.journey, CHIP.contact], [{ do: 'section', id: 'credentials' }]);
    }
    let filter = q.set.has('diploma') ? 'diplomas' : ['certificate', 'cert', 'certification', 'certified'].some((w) => q.set.has(w)) ? 'certificates' : 'all';
    let note = '';
    if (filter !== 'all' && !n[filter]) { note = `No ${filter} are uploaded yet, so here's everything.\n`; filter = 'all'; }
    let list = credItems(filter), ord = ordinal(q, list.length);
    const named = findCredential(q);
    if (named >= 0) { filter = 'all'; list = credItems('all'); ord = named; }
    const counts = joinList([n.certificates ? plural(n.certificates, 'certificate') : '', n.diplomas ? plural(n.diplomas, 'diploma') : ''].filter(Boolean));
    const shown = filter === 'all' ? `${FIRST} has ${counts}.`
      : n[filter] === 1 ? `Here's ${FIRST}'s ${filter.slice(0, -1)}.` : `Here are ${FIRST}'s ${n[filter]} ${filter}.`;
    const text = ord >= 0 && list[ord] ? `Opening **${list[ord].title}** 🔎` : `${shown} Click the front card to see it full-size, or drag to browse.`;
    return R(note + text, [
      n.certificates && filter !== 'certificates' ? sayChip('Certificates only', 'Show certificates') : null,
      n.diplomas && filter !== 'diplomas' ? sayChip('Diplomas only', 'Show diplomas') : null,
      list.length && ord < 0 ? sayChip('Open the first one', filter === 'diplomas' ? 'Open the first diploma' : filter === 'certificates' ? 'Open the first certificate' : 'Open the first credential') : null
    ], [{ do: 'cred', filter, open: ord }]);
  }

  function hContact() {
    ctx.last = { kind: 'section', id: 'contact' };
    const lines = [];
    if (EMAIL) lines.push(`• Email: **${EMAIL}**`);
    if (PHONE) lines.push(`• Phone: **${PHONE_SHOWN}**`);
    SOCIALS.forEach((s) => lines.push(s.url ? `• ${platformName(s)}: [${prettyUrl(s.url)}](${s.url})` : `• ${platformName(s)}: **${s.copy}**`));
    const status = C.status ? ` ${FIRST} is ${lowerFirst(C.status)}.` : '';
    return R(`📬 Let's connect!${status}${lines.length ? '\n' + lines.join('\n') : ''}`,
      [emailChip()].concat(SOCIALS.filter((s) => s.url).slice(0, 2).map((s) => linkChip(platformName(s), s.url))),
      [{ do: 'section', id: 'contact' }]);
  }
  function hEmail() {
    if (!EMAIL) return hContact();
    ctx.last = { kind: 'section', id: 'contact' };
    return R(`📧 ${FIRST}'s email is **${EMAIL}**`, [emailChip(), linkChip('Write an email', 'mailto:' + EMAIL)],
      [{ do: 'el', sel: '#contact-email', section: 'contact' }]);
  }
  function hPhone() {
    if (!PHONE) return hContact();
    return R(`📱 ${FIRST}'s number is **${PHONE_SHOWN}**`, [linkChip('Call', 'tel:' + PHONE.replace(/[^\d+]/g, '')), copyChip(PHONE, 'phone number', 'Copy number')],
      [{ do: 'el', sel: '#contact-phone', section: 'contact' }]);
  }
  function hLocation() {
    if (!LOCATION) return R(`The location isn't listed, but ${FIRST} is easy to reach online.`, [CHIP.contact]);
    return R(`📍 ${FIRST} is based in **${LOCATION}**.`, [CHIP.about, CHIP.contact], [{ do: 'info', key: 'Location' }]);
  }
  function hLanguages(q) {
    q = q || EMPTY;
    const coding = SKILLS.filter((s) => s && s.name && /front|back/i.test(s.group || '')).map((s) => s.name).slice(0, 6);
    if (!INFO.Languages || /\b(programming|coding|code)\b/.test(q.raw)) return hSkills(q);
    return R(`🗣️ ${FIRST} speaks **${INFO.Languages}**${coding.length ? ` — and codes with ${joinList(coding)}` : ''}.`,
      [CHIP.skills, CHIP.contact], [{ do: 'info', key: 'Languages' }]);
  }
  function hAvailability() {
    return R(`${C.status ? `✅ **${C.status}**. ` : ''}${EMAIL ? `The quickest way to reach ${FIRST} is **${EMAIL}**.` : `Use the contact section to reach ${FIRST}.`}`,
      [emailChip(), CHIP.projects], [{ do: 'section', id: 'contact' }]);
  }
  function hResume() {
    if (BOT.resume) return R(`📄 Here's ${FIRST}'s résumé.`, [linkChip('Open résumé', BOT.resume), CHIP.contact]);
    return R(`📄 There's no résumé download on the site yet${EMAIL ? ` — email **${EMAIL}** to request one` : ''}.`,
      [emailChip(), CHIP.journey], [{ do: 'section', id: 'contact' }]);
  }
  function hSocials(q) {
    q = q || EMPTY;
    const want = PLATFORMS.find((p) => q.set.has(p));
    if (want) {
      const s = socialOf(want), name = PLATFORM_NAMES[want];
      if (!s) {
        return R(`${name} isn't linked here${SOCIALS.length ? ` — but you can find ${FIRST} on ${joinList(SOCIALS.map(platformName))}` : ''}${EMAIL ? ` or by email` : ''}.`,
          [CHIP.contact]);
      }
      const where = [{ do: 'el', sel: `#socials .social-${want}`, section: 'contact' }];
      if (s.url) return R(`Here's ${FIRST} on ${name}: [${prettyUrl(s.url)}](${s.url})`, [linkChip(`Open ${name}`, s.url), CHIP.contact], where);
      return R(`${FIRST}'s ${name} username is **${s.copy}**.`, [copyChip(s.copy, `${name} username`, 'Copy username'), CHIP.contact], where);
    }
    if (!SOCIALS.length) return hContact();
    return R(`Find ${FIRST} online:\n${SOCIALS.map((s) => (s.url ? `• ${platformName(s)}: [${prettyUrl(s.url)}](${s.url})` : `• ${platformName(s)}: **${s.copy}**`)).join('\n')}`,
      SOCIALS.filter((s) => s.url).slice(0, 3).map((s) => linkChip(platformName(s), s.url)), [{ do: 'el', sel: '#socials', section: 'contact' }]);
  }
  function hStats() {
    if (!STATS.length) return hAbout();
    return R(`📊 By the numbers:\n${STATS.map((s) => `• **${s.value}${s.suffix || ''}** ${String(s.label).toLowerCase()}`).join('\n')}`,
      [CHIP.projects, CHIP.creds], [{ do: 'el', sel: '#stats', section: 'about' }]);
  }
  function hFocus() {
    let t = INFO.Focus ? `🎯 ${FIRST}'s focus: **${INFO.Focus}**.` : `🎯 ${FIRST}: **${ROLE}**.`;
    if (ROLES.length > 1) t += `\nRoles: ${joinList(ROLES)}.`;
    if (C.tagline) t += `\n“${C.tagline}”`;
    return R(t, [CHIP.skills, CHIP.projects], [{ do: 'section', id: 'home' }]);
  }
  function hSite() {
    return R('✨ This portfolio is built with **Three.js**, custom **GLSL shaders** and plain JavaScript — no frameworks. ' +
      'The misty valley, waterfall, fireflies and floating laptop are all generated in code, and the skills globe places items on a Fibonacci sphere.\n' +
      'Want to see it move? Try “spin the laptop”.', [sayChip('Spin the laptop'), CHIP.projects, CHIP.contact]);
  }
  function hName() {
    return R(`This is the portfolio of **${FULL}** — ${ROLE}${LOCATION ? ` from ${LOCATION}` : ''}.`, [CHIP.about, CHIP.contact], [{ do: 'section', id: 'home' }]);
  }
  function hPersonal() {
    return R(`That's not something the site covers 🙂 — but ${FIRST} is happy to chat${EMAIL ? `: **${EMAIL}**` : ' (see the contact section)'}.`,
      [emailChip(), CHIP.about]);
  }
  function hCompliment() {
    return R(`${pick([`Thank you! 😊 I'll pass that on to ${FIRST}.`, `That's kind — ${FIRST} put a lot of care into this. 🙌`, 'Appreciate it! ✨'])}\nWant to see how it was built?`,
      [CHIP.built, CHIP.contact]);
  }
  function hInfo(key) {
    if (key === 'Email') return hEmail();
    if (key === 'Phone') return hPhone();
    if (key === 'Location') return hLocation();
    return R(`**${key}:** ${INFO[key]}`, [CHIP.about, CHIP.contact], [{ do: 'info', key }]);
  }

  function hIdentity() {
    return R(`I'm **${BOT_NAME}** — the little round guide who lives in ${FIRST}'s portfolio. 😄 I run entirely in your browser (no AI service, nothing is sent anywhere) and I can:\n` +
      '• take you to any section, or on a guided tour\n• answer questions about skills, projects and experience\n' +
      '• tell jokes and fun facts, and play games\n• help you get in touch',
      [CHIP.tour, CHIP.about, funChip()]);
  }
  function hHelp() {
    const skill = (topSkills(1)[0] || {}).name || 'JavaScript';
    const project = (PROJECTS.find((p) => p && p.title) || {}).title;
    return R('Here\'s what you can ask me:\n' +
      '• **Move around** — “go to projects”, “next section”, “back to top”\n' +
      `• **Questions** — “what are the skills?”, “where is ${FIRST} based?”\n` +
      `• **Details** — “how good is ${FIRST} at ${skill}?”${project ? `, “tell me about ${project}”` : ''}\n` +
      '• **Fun** — “tell me a joke”, “fun fact”, “let\'s play a game”, “dance!”, “show me your faces”\n' +
      'You can also drag me around the screen 👀 — or just take the tour 🧭', [CHIP.tour, CHIP.projects, funChip(), CHIP.contact]);
  }
  function hGreeting(q) {
    const tagalog = /^(kumusta|kamusta|musta|magandang)/.test(q.raw);
    return R(`${tagalog ? 'Mabuti naman, salamat! 😄' : pick(['Hey there! 👋', 'Hi! 👋', 'Hello! 👋'])} Where would you like to go? I can give you a quick tour, or jump straight to a section.`, mainChips());
  }
  function hThanks(q) {
    return R(`${/salamat/.test(q.raw) ? 'Walang anuman! 😊' : pick(["You're welcome! 😊", 'Anytime! 🙌', 'Happy to help! ✨'])} Anything else you'd like to see?`, mainChips());
  }
  function hBye(q) {
    return R(`${/paalam|ingat/.test(q.raw) ? 'Ingat! 👋' : pick(['Thanks for stopping by! 👋', 'See you around! 👋'])}${EMAIL ? ` If you'd like to reach ${FIRST}, it's **${EMAIL}**.` : ''}`, [emailChip()]);
  }
  const hAck = () => R(pick(['😊 What would you like to see next?', 'Got it! Where to next?', 'Alright — anything else?']), mainChips());
  function hLaptop() {
    if (!window.PortfolioScene) return R("The 3D scene isn't running on this device, so there's no laptop to spin. 😅", mainChips());
    return R(pick(['Wheee! 🌀', 'One spin, coming right up! 🌀', 'Round and round it goes! 🌀']), [{ label: 'Again!', reply: hLaptop }, CHIP.built], [{ do: 'laptop' }]);
  }
  const hGlobe = () => R('Spinning the skills globe! 🌐', [CHIP.skills], [{ do: 'section', id: 'skills' }, { do: 'globe' }]);

  function hWhere() {
    const i = SECTIONS.indexOf(current), next = SECTIONS[i + 1];
    return R(`📍 You're in **${headingOf(current)}**${current === 'home' ? ' — the very top of the page' : ''}.`,
      [next ? { label: `Next: ${navLabel(next)} →`, reply: () => hSection(next) } : null, CHIP.tour, CHIP.help]);
  }
  function hStep(dir) {
    const i = Math.max(0, SECTIONS.indexOf(current));
    const j = Math.min(SECTIONS.length - 1, Math.max(0, i + dir));
    if (j === i) return R(dir > 0 ? "That's the end of the page! 🎉" : "You're already at the top. ☝️", mainChips());
    return hSection(SECTIONS[j]);
  }
  // "more" / "next" — continue whatever we were just talking about
  function hFollow() {
    const l = ctx.last || {};
    if (l.kind === 'project') return PROJECTS[l.i + 1] && PROJECTS[l.i + 1].title ? hProject(l.i + 1) : R("That's every project! 🎉 Want to get in touch?", [CHIP.contact, CHIP.skills]);
    if (l.kind === 'projects') return hProject(0);
    if (l.kind === 'timeline') return TIMELINE[l.i + 1] && TIMELINE[l.i + 1].title ? hTimeline(l.i + 1) : R("That's the whole journey so far!", [CHIP.creds, CHIP.contact]);
    if (l.kind === 'journey') return hTimeline(0);
    if (l.kind === 'skills' || l.kind === 'skill') return hAllSkills();
    if (l.kind === 'joke') return hJoke();
    if (l.kind === 'fact') return hFact();
    if (l.kind === 'owner-fact') return hOwnerFact();
    if (l.kind === 'game' && l.start) return l.start();
    return hStep(1);
  }
  function hAllSkills() {
    ctx.last = { kind: 'section', id: 'skills' };
    const out = [];
    groupMap().forEach((list, g) => out.push(`• **${g}**: ${list.map((s) => s.name).join(', ')}`));
    return R(`Every skill, by group:\n${out.join('\n')}`, [CHIP.projects, CHIP.contact], [{ do: 'section', id: 'skills' }]);
  }
  function hFallback(q) {
    const personal = q.set.has('you') || q.set.has('your');
    return R(`${pick(["Hmm, I'm not sure about that one. 🤔", "I didn't quite catch that. 🤔", "That's outside what I know, sorry! 🙈"])} ` +
      `I know about ${FIRST}'s skills, projects, journey and contact info${personal && EMAIL ? ` — for anything else, ${FIRST} is happy to answer at **${EMAIL}**` : ''}.`,
      [CHIP.tour, CHIP.projects, CHIP.skills, CHIP.contact]);
  }

  // Last resort before the fallback: TF-IDF search over everything in your config
  let INDEX = null;
  function buildIndex() {
    const docs = [];
    const add = (kind, ref, text) => docs.push({ kind, ref, words: new Set(words(text).filter((w) => w.length > 1 && !STOP.has(w))) });
    SKILLS.forEach((s, i) => s && s.name && add('skill', i, `${s.name} ${s.group || ''}`));
    PROJECTS.forEach((p, i) => p && p.title && add('project', i, `${p.title} ${p.description || ''} ${(p.tags || []).join(' ')}`));
    TIMELINE.forEach((t, i) => t && t.title && add('timeline', i, `${t.title} ${t.place || ''} ${t.description || ''} ${t.year || ''}`));
    (C.about || []).forEach((p) => add('about', p, p));
    if (C.tagline) add('about', C.tagline, C.tagline);
    Object.keys(INFO).forEach((k) => INFO[k] && add('info', k, `${k} ${INFO[k]}`));
    const df = new Map();
    docs.forEach((d) => d.words.forEach((w) => df.set(w, (df.get(w) || 0) + 1)));
    return { docs, idf: (w) => Math.log(1 + docs.length / (df.get(w) || docs.length)) };
  }
  function search(q) {
    INDEX = INDEX || buildIndex();
    const terms = uniq(q.toks.filter((w) => w.length > 1 && !STOP.has(w)));
    let best = null, bestScore = 0;
    INDEX.docs.forEach((d) => {
      let s = 0;
      terms.forEach((w) => { if (d.words.has(w)) s += INDEX.idf(w); });
      if (s > bestScore) { best = d; bestScore = s; }
    });
    if (!best || bestScore < 1.6) return null;
    if (best.kind === 'skill') return hSkill([best.ref], q);
    if (best.kind === 'project') return hProject(best.ref);
    if (best.kind === 'timeline') return hTimeline(best.ref);
    if (best.kind === 'info') return hInfo(best.ref);
    return R(`From ${FIRST}'s intro: “${clip(best.ref, 240)}”`, [CHIP.about, CHIP.projects], [{ do: 'section', id: 'about' }]);
  }

  const HANDLERS = {
    resume: hResume, email: hEmail, phone: hPhone, location: hLocation, languages: hLanguages, availability: hAvailability,
    education: hEducation, experience: hExperience, journey: hJourney, credentials: hCreds, socials: hSocials, contact: hContact,
    name: hName, site: hSite, projects: hProjects, skills: hSkills, stats: hStats, focus: hFocus, about: hAbout,
    personal: hPersonal, compliment: hCompliment
  };

  /* ---------- Commands: exact-ish phrases checked before anything else ---------- */
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const GREETING = /^(hi+|hello+|helo|hey+|heya|hiya|yo|sup|wassup|what up|howdy|greetings|hola|good (morning|afternoon|evening|day)|kumusta|kamusta|musta|magandang (umaga|hapon|gabi|araw))\b/;
  const FILLER = new Set(['there', 'everyone', 'all', 'guys', 'po', 'bot', 'friend', 'again', 'buddy', 'bro', 'man', 'dude', 'mate',
    'ezeekiel', 'ezekiel', 'zeke', 'eze', 'little', 'guy']
    .concat(normalize(BOT_NAME).split(' '), normalize(FIRST).split(' ')));
  const THANKS = /\b(thanks|thank you|thank u|thankyou|thx|ty|tysm|salamat|appreciate it|much appreciated)\b/;
  const BYE = /\b(bye|goodbye|good bye|see ya|see you|cya|farewell|paalam|ingat|gtg|got to go|gotta go)\b/;
  // A yes/no only counts as the whole answer: "go to projects" is a request, not a "go"
  const YES = /^(yes|yeah|yea|yep|yup|ya|sure|ok|okay|of course|definitely|absolutely|go|go ahead|let go|lets go|start|let start|why not|please|oo|opo|sige|game|alright|cool|show me)( (please|sure|po|bro|thanks|thank you|let go|lets go|go ahead|why not))*$/;
  const NO = /^(no|nope|nah|not now|not really|later|maybe later|no thanks|no thank you|hindi|ayaw|wag|huwag|skip)( (thanks|thank you|po|bro))*$/;
  const IDENTITY = new RegExp('^(who|what) (are|r) (you|u)( exactly| really| anyway)?$|\\bwho am i (talking|speaking|chatting) (to|with)\\b|' +
    '^what (is )?(your|ur) name$|\\bare you (a |an )?(bot|ai|robot|human|real|person|chatgpt|gpt|claude|gemini|alive)\\b|' +
    '^what (is )?this$|\\b(who|what)( is)? (' + reEsc(normalize(BOT_NAME)) + '|ezekiel|zeke)\\b');
  const HOW_ARE_YOU = /^(how are you|how r u|how are u|how you doing|how are you doing|how is it going|hows it going|how it going|how are things|how is your day|kumusta ka|kamusta ka|musta ka)\b/;

  const COMMANDS = [
    ['clear', /^(clear|reset|restart|start over|new chat|clear (the )?chat)$/, () => R(null, [], [{ do: 'clear' }])],
    ['close', /^(close|exit|quit|minimi[sz]e|close (the )?chat)$/, () => R(pick([`See you around! I'll be right here in the corner — ${tap} me anytime. 👋`,
      `Closing up — ${tap} me whenever you need me! 👋`]), [], [{ do: 'close' }])],
    ['hide', /^(hide|go away|hide yourself|go hide|leave me alone|get lost|shoo|hide and seek|peekaboo|peek a boo)( please| bro)?$/, () => hHide()],
    ['tour-stop', /\b(stop|end|exit|quit|cancel|finish|skip)\b.*\btour\b/, () => (touring ? R('Tour ended. Ask me anything!', mainChips(), [{ do: 'tour-stop' }]) : R("There's no tour running — want to start one?", [CHIP.tour]))],
    ['tour', /\btour\b|\bshow me around\b|\bwalk me (through|around)\b|\bguide me\b|\blook around\b|^explore( the)?( site| page| portfolio| website)?$/, () => R(null, [], [{ do: 'tour' }])],
    ['where', /^(where am i|where are we)\b|\b(what|which) section\b|\bcurrent section\b/, () => hWhere()],
    ['next-section', /^(next section|next page|scroll down|go down|down)$/, () => hStep(1)],
    ['more', /^(next|next one|more|tell me more|go on|continue|keep going|what else|another|another one|and then|next project|onward|forward|again|one more|once more|play again)$/, () => hFollow()],
    ['back', /^(back|go back|previous|prev|previous section|scroll up|up|go up)$/, () => hStep(-1)],
    ['top', /^(top|home|beginning|back to (the )?top|top of (the )?page)$|\b(go|back|take me|scroll|jump) (to )?(the )?(top|home|beginning)\b/, () => hSection('home')],
    ['bottom', /\b(bottom|end of (the )?page|footer)\b/, () => hSection('contact')],
    ['copy-email', /\bcopy\b.*\b(email|gmail|mail|address)\b|\b(email|address)\b.*\bcopy\b/, () => (EMAIL ? R(null, [], [{ do: 'copy', text: EMAIL, what: 'email address' }]) : hContact())],
    ['copy-discord', /\bcopy\b.*\b(discord|username)\b|\bdiscord\b.*\bcopy\b/, () => {
      const d = socialOf('discord');
      return d && d.copy ? R(null, [], [{ do: 'copy', text: d.copy, what: 'Discord username' }]) : hSocials(prep('discord'));
    }],
    // games, tricks and small talk (before "laptop": "flip a coin" isn't about the laptop)
    ['coin', /\b(flip|toss) (a |the )?coin\b|\bheads or tails\b|^coin( flip| toss)?$/, () => hCoin()],
    ['dice', /\broll (a |the |two |2 )?(die|dice)\b|^(roll|dice|roll the dice)$/, (q) => hDice(q.raw)],
    ['rps', /\brock paper scissors?\b|\brps\b|\bbato bato pik\b|\bjack ?en ?poy\b|\bjak ?en ?poy\b/, () => startRps()],
    ['guess', /\bguess (the|a|my) number\b|\bnumber guessing\b|^guess$/, () => startGuess()],
    ['trivia', /\btrivia\b|\bquiz( me)?\b/, () => startTrivia()],
    ['8ball', /\b(magic )?8 ?ball\b|\beight ball\b|\bmagic ball\b/, () => start8Ball()],
    ['games', /^(play|games?|let play|lets play|wanna play|want to play|play a game|play with me|play something|let play a game|lets play a game|can we play( a game)?|i m bored|im bored|i am bored|bored|entertain me|what games( can we play| do you have| can you play)?|any games)( please| bro| po| with me)?$/, () => hGames()],
    ['fact', /\bfun ?facts?\b|\b(tell me|give me|share|know) (a |an |another |some |any )?(cool |random |interesting )?facts?\b|\bdid you know\b|^facts?$|\b(tell me|say|share) something (interesting|cool|fun|random|new)\b|^something (interesting|cool|fun|random)\b/,
      (q) => (q.toks.some((w) => OWNER.has(w)) || /\b(him|the developer|the owner)\b/.test(q.raw) ? hOwnerFact() : hFact())],
    ['emotions', /\b(show|see)( me)? (all )?(of )?(your|ur) (emotions|faces|moods|expressions|feelings)\b|\b(what|which) (emotions|faces|moods|expressions) (can|do) (you|u)\b|\bcan (you|u) (show )?(emotions|feelings|expressions)\b|^(emotions|moods|faces|expressions)$/, () => hEmotions()],
    ['face', /\b(make|show|do|give)( me)? (a |an |your )?(happy|smile|sad|cry|crying|cool|surprised|shocked|sleepy|tired|confused|dizzy|love|loving|excited|wink|winking|laugh|laughing|thinking|neutral|normal|angry|mad) ?(face|look|mood|expression)\b|^(be|look|act) (happy|sad|cool|surprised|shocked|sleepy|tired|confused|dizzy|excited|angry|mad)( please| po)?$/, (q) => hFace(q.raw)],
    ['dance', /\b(dance|dancing|boogie|groove)\b/, () => hDance()],
    ['flip', /^(do )?(a )?(back ?flip|front ?flip|flip|somersault|cartwheel|spin around|do a spin|twirl|barrel roll)( for me)?( please)?$/, () => hFlip()],
    ['jump', /^(jump|hop|bounce|jump around|do a jump)( for me)?( please)?$|\bcan (you|u) jump\b/, () => hJump()],
    ['come', /^(come|come here|come back|get back here|come to me|come closer|here boy)( please| bro)?$/, () => hComeHere()],
    ['sleep', /^(go to sleep|sleep|take a nap|nap|go to bed|good night|goodnight|nighty night)( please| bro)?$/, () => hSleep()],
    ['wake', /\bwake up\b|^(wakey wakey|rise and shine|wake)$/, () => hWake()],
    ['tickle', /\btickle\b/, () => hTickle()],
    ['love', /^(i )?(love|luv) (you|u)( too| so much| bro)*$|^i like (you|u)$|^ily$/, () => hLove()],
    ['insult', /\b(you re|you are|your|ur|u r|u are) (so |really |very )?(stupid|dumb|useless|ugly|annoying|boring|trash|garbage|an idiot|idiot|the worst)\b|\bi hate (you|u)\b|\bshut up\b|\b(you|u) suck\b/, () => hInsult()],
    ['maker', /\bwho (made|created|built|designed|programmed|coded|owns) (you|u)\b/, () => hMaker()],
    ['doing', /\bwhat (are|r) (you|u) (doing|up to)\b|^wyd$/, () => hDoing()],
    ['where-you', /^where (are|r) (you|u)$/, () => hWhereAreYou()],
    ['sleep-question', /\bdo (you|u) (ever )?(sleep|dream|get tired)\b|\bare (you|u) (tired|sleepy)\b/, () => hDoYouSleep()],
    ['age', /^how old (are|r) (you|u)$|\b(your|ur) age\b|\bwhen (were|was) (you|u) (born|made|created)\b/, () => hAge()],
    ['color', /\b(fav(ou?rite)?|fave) colou?r\b|\bwhat colou?r (are|r) (you|u)\b/, () => hColor()],
    ['food', /\b(fav(ou?rite)?|fave) (food|snack|dish|meal)\b|\bwhat do (you|u) eat\b|\bare (you|u) hungry\b/, () => hFood()],
    ['sing', /\bsing\b|\bsong\b/, () => hSing()],
    ['story', /\bstory\b|\bstories\b/, () => hStory()],
    ['laptop', /\b(spin|rotate|flip|twirl|turn)\b.*\b(laptop|computer|pc|notebook|it)\b|\b(laptop|computer)\b.*\b(spin|rotate)\b|^spin$/, () => hLaptop()],
    ['globe', /\b(spin|rotate|turn|roll)\b.*\b(globe|sphere|ball|skills?)\b/, () => hGlobe()],
    ['joke', /\bjokes?\b|\bmake me laugh\b|\bfunny\b/, () => hJoke()],
    ['help', /^(help|menu|options|commands|what now|huh)$|\bwhat can you do\b|\bhow (does|do) (this|you) work\b|\bhow (do|can) i use\b|\bwhat can i (ask|say|do)\b|\bwhat do you know\b/, () => hHelp()],
    ['identity', IDENTITY, () => hIdentity()],
    ['how-are-you', HOW_ARE_YOU, () => R(`${pick(["I'm doing great, thanks for asking! 😄", 'Feeling bouncy! 🟢', 'Happy as a little circle can be! 😄'])} ` +
      `How can I help you explore ${FIRST}'s portfolio?`, mainChips())],
    ['thanks', THANKS, (q) => (q.toks.length <= 6 ? hThanks(q) : null)],
    ['bye', BYE, (q) => (q.toks.length <= 5 ? hBye(q) : null)],
    ['nice', /^(cool|nice|great|awesome|amazing|wow|sweet|perfect|lit|astig|galing|ganda)$/, () => R(pick(['Glad you like it! 😊 What would you like to see next?', 'Right? ✨ Where to next?']), mainChips())],
    ['ack', /^(ok|okay|k|kk|alright|got it|i see|noted|lol|haha+|hehe+|yes|yeah|yep|yup|sure|no|nope|nah|hm+|oh|ah)$/, () => hAck()]
  ];

  function matchFaq(q) {
    let best = null, hits = 0;
    FAQ.forEach((f) => { const n = f.keys.filter((k) => q.str.includes(k)).length; if (n > hits) { best = f; hits = n; } });
    return best ? R(best.answer, mainChips()) : null;
  }

  // The face Ezeekiel makes for each kind of answer (when the answer doesn't pick one itself)
  const MOOD_OF = {
    greeting: 'happy', yes: 'happy', empty: 'thinking', tour: 'excited', where: 'thinking', laptop: 'excited', globe: 'excited',
    help: 'happy', identity: 'excited', 'how-are-you': 'happy', thanks: 'love', bye: 'wink', nice: 'love', ack: 'happy',
    close: 'wink', search: 'thinking', fallback: 'confused', project: 'happy', skill: 'happy', timeline: 'happy', credential: 'happy',
    tag: 'happy', 'copy-email': 'happy', 'copy-discord': 'happy', 'intent:compliment': 'love', 'intent:personal': 'thinking',
    'intent:site': 'excited', 'intent:contact': 'happy', 'intent:availability': 'happy'
  };

  /** The brain: message → reply ({ text, chips, actions, mood, why }). No page side effects. */
  function think(text) {
    let q = prep(text);
    const tag = (why, r) => r && Object.assign(r, { why, mood: r.mood || MOOD_OF[why] || 'neutral' });
    if (game) {                                 // a game is on: is this a move?
      const r = gameTurn(q.raw, text);
      if (r) return tag('game', r);
    }
    if (!q.toks.length) return tag('empty', /\?/.test(String(text)) ? hHelp() : hAck());   // "?", "👍"

    const pending = ctx.pending;
    ctx.pending = null;
    if (pending && YES.test(q.raw)) return tag('yes', pending());
    if (pending && NO.test(q.raw)) return tag('no', R(pick(['No problem! Ask me anything, or pick a topic below.', 'All good — where would you like to go instead?']), mainChips()));

    const g = q.raw.match(GREETING);           // "hi, show me your projects" → answer the question
    if (g) {
      const rest = q.raw.slice(g[0].length).trim().split(' ').filter(Boolean);
      while (rest.length && FILLER.has(rest[0])) rest.shift();          // "hi there bro, ..."
      if (!rest.length) return tag('greeting', hGreeting(q));
      q = prep(rest.join(' '));
    }

    for (const [why, re, fn] of COMMANDS) {
      if (re.test(q.raw)) { const r = fn(q); if (r) return tag(why, r); }
    }
    const faq = matchFaq(q);
    if (faq) return tag('faq', faq);

    // Score every intent (earlier rows in INTENT_DEFS win ties)
    INTENTS.forEach((it) => {
      let s = 0;
      it.keys.forEach(([w, n]) => { if (q.set.has(w)) s += n; });
      it.phrases.forEach(([p, n]) => { if (q.str.includes(p)) s += n; });
      if (s) q.sc[it.id] = s;
    });
    if (q.toks.some((w) => OWNER.has(w))) q.sc.about = (q.sc.about || 0) + 2;   // "who is Jhoncarlo?"
    let top = null, topScore = 0;
    INTENTS.forEach((it) => { if ((q.sc[it.id] || 0) > topScore) { top = it.id; topScore = q.sc[it.id]; } });

    // Specific things the visitor named beat general topics
    const cands = [];
    const proj = PROJECT_KEYS.findIndex((k) => k && q.str.includes(' ' + k + ' '));
    if (proj >= 0) cands.push([5, 'project', () => hProject(proj)]);
    if (findCredential(q) >= 0) cands.push([5, 'credential', () => hCreds(q)]);
    const techHits = findIn(TECH_KEYS, q);
    const techWords = new Set([].concat(...techHits.filter((h) => h[2].includes(' ')).map((h) => h[2].split(' '))));
    const skills = uniq(findIn(SKILL_KEYS, q).filter((h) => !techWords.has(h[2])).map((h) => h[1]));   // "react native" isn't React
    if (skills.length) cands.push([4.5, 'skill', () => hSkill(skills, q)]);
    const tl = findTimeline(q);
    if (tl >= 0) cands.push([4, 'timeline', () => hTimeline(tl)]);
    if (!skills.length) {
      const grp = findIn(GROUP_KEYS, q);
      if (grp.length) cands.push([3.5, 'group', () => hGroup(grp[0][1])]);
      if (techHits.length) cands.push([3.5, 'tech', () => hTech(techHits[0][1])]);
      const tags = findIn(TAG_KEYS, q);
      if (tags.length) {
        const ps = uniq([].concat(...tags.map((h) => h[1])));
        cands.push([3, 'tag', () => (ps.length === 1 ? hProject(ps[0]) : hProjects(q, null, ps))]);
      }
    }
    if (top && topScore >= 2) cands.push([topScore, 'intent:' + top, () => HANDLERS[top](q)]);
    if (cands.length) {
      cands.sort((a, b) => b[0] - a[0]);       // stable: on a tie the entity (pushed first) wins
      return tag(cands[0][1], cands[0][2]());
    }
    return tag('search', search(q)) || tag('game-hint', gameHint()) || tag('fallback', hFallback(q));
  }

  /* ================= Interface ================= */
  const ICON = {
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    send: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    tour: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z" fill="currentColor"/></svg>',
    reset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4.2h4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  /* ---------- Ezeekiel's face: one circle, 13 moods ---------- */
  // Drawn on a 64×64 grid: eyes around (23, 29) and (41, 29), mouth around (32, 42)
  const line = (d, cls) => `<path class="ez-line${cls ? ' ' + cls : ''}" d="${d}"/>`;
  const ink = (d) => `<path class="ez-ink" d="${d}"/>`;
  const eye = (cx, cy, rx = 3.6, ry = 4.6) => `<ellipse class="ez-ink" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>` +
    `<circle class="ez-glint" cx="${(cx + rx * 0.36).toFixed(2)}" cy="${(cy - ry * 0.37).toFixed(2)}" r="1.2"/>`;
  const eyes = (inner) => `<g class="ez-eyes">${inner}</g>`;          // the part that blinks
  const openEyes = (rx, ry, dy = 0, dx = 0) => eyes(eye(23 + dx, 29 + dy, rx, ry) + eye(41 + dx, 29 + dy, rx, ry));
  const CHEEKS = '<circle class="ez-cheek" cx="15.5" cy="37.5" r="3.6"/><circle class="ez-cheek" cx="48.5" cy="37.5" r="3.6"/>';
  const heart = (cx, cy) => `<path class="ez-heart" d="M${cx} ${cy + 4.5}c-6-4.5-4.6-9.6 0-6.6c4.6-3 6 2.1 0 6.6z"/>`;
  function star(cx, cy) {
    let d = '';
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 2.3 : 5.4, a = -Math.PI / 2 + (i * Math.PI) / 5;
      d += (i ? 'L' : 'M') + (cx + r * Math.cos(a)).toFixed(2) + ' ' + (cy + r * Math.sin(a)).toFixed(2);
    }
    return `<path class="ez-star" d="${d}z"/>`;
  }
  const spiral = (cx, cy) => line(`M${cx} ${cy}a1.1 1.1 0 0 1 2.2 0a2.2 2.2 0 0 1-4.4 0a3.3 3.3 0 0 1 6.6 0a4.4 4.4 0 0 1-8.8 0`, 'thin');
  const SMILE = line('M25.5 40.5q6.5 5 13 0');
  const GRIN = ink('M24 38.5h16q-1 8.5-8 8.5t-8-8.5z');
  const WAVY = line('M24.5 42q2.5-2.5 5 0t5 0 5 0');
  const FACES = {
    neutral: openEyes(3.6, 4.6) + SMILE,
    happy: line('M19.5 30.5q3.5-5 7 0M37.5 30.5q3.5-5 7 0') + GRIN + CHEEKS,
    laugh: line('M19.5 26l6 3.2-6 3.2M44.5 26l-6 3.2 6 3.2') + ink('M22.5 37.5h19q-1 11-9.5 11t-9.5-11z') +
      '<path class="ez-tongue" d="M27.6 45.3q4.4-3.2 8.8 0q-1.8 2.9-4.4 2.9t-4.4-2.9z"/>' + CHEEKS,
    love: heart(23, 29) + heart(41, 29) + line('M25 40q7 6 14 0') + CHEEKS,
    wink: eyes(eye(23, 29)) + line('M37.5 30q3.5-4 7 0') + line('M26 40.5q7 5 12.5-1'),
    excited: star(23, 29) + star(41, 29) + GRIN + CHEEKS,
    surprised: line('M18.5 20.5q4.5-3 9 0M36.5 20.5q4.5-3 9 0') + openEyes(4.2, 4.9, 0.5) + '<ellipse class="ez-ink" cx="32" cy="43" rx="3.6" ry="4.4"/>',
    thinking: line('M37 21q4-2.8 8.5-.5') + openEyes(3.3, 4.3, -1.6, 1.6) + line('M28 42.5q4.5-2 9-.5'),
    confused: line('M18.5 22.5l8 1.2M37.5 22l8-2.6') + eyes(eye(23, 29) + eye(41, 29.5, 2.8, 3.4)) + WAVY,
    sad: line('M18.5 23.5l8-2.5M45.5 23.5l-8-2.5') + openEyes(3.4, 4.2, 1) + line('M25.5 44.5q6.5-5 13 0') +
      '<path class="ez-tear" d="M17.6 34c-1.6 2.6-2.6 4-2.6 5.2a2.6 2.6 0 0 0 5.2 0c0-1.2-1-2.6-2.6-5.2z"/>',
    sleepy: line('M19.5 30q3.5 3 7 0M37.5 30q3.5 3 7 0') + '<ellipse class="ez-ink" cx="32" cy="42.5" rx="2.4" ry="2.8"/>',
    cool: ink('M15 25h34v3h-1.5c0 4.4-3 7.5-7 7.5s-7-3.1-7-7.5h-3c0 4.4-3 7.5-7 7.5s-7-3.1-7-7.5H15z') +
      line('M19.5 29.8l3.2-1.6M37 29.8l3.2-1.6', 'glint') + line('M27 41.5q6 3 11.5-1.5'),
    dizzy: spiral(23, 29) + spiral(41, 29) + WAVY
  };
  const MOODS = Object.keys(FACES);
  const FEELS = { happy: 'happy', laugh: 'laughing', love: 'in love', wink: 'playful', excited: 'excited', surprised: 'surprised',
    thinking: 'thinking…', confused: 'confused', sad: 'a bit sad', sleepy: 'sleepy', cool: 'cool', dizzy: 'dizzy' };
  const face = (mood, cls) => `<svg class="ez-svg${cls ? ' ' + cls : ''}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">` +
    '<circle class="ez-body" cx="32" cy="32" r="29"/><ellipse class="ez-shine" cx="21" cy="16.5" rx="8.5" ry="5" transform="rotate(-28 21 16.5)"/>' +
    `<g class="ez-look"><g class="ez-mood">${FACES[mood] || FACES.neutral}</g></g></svg>`;

  const name = esc(BOT_NAME);
  const LABEL = `Chat with ${BOT_NAME}, the portfolio guide`;
  const root = document.createElement('div');
  root.className = 'chat';
  root.dataset.ez = 'home';
  root.innerHTML = `
    <svg class="ez-defs" aria-hidden="true" focusable="false"><defs>
      <radialGradient id="ez-grad" cx="38%" cy="30%" r="75%">
        <stop offset="0" stop-color="#e6fdf1"/><stop offset=".45" stop-color="#7ee8bf"/><stop offset="1" stop-color="#14b8a6"/>
      </radialGradient>
    </defs></svg>
    <span class="ez-home" aria-hidden="true"></span>
    <div class="ez">
      <div class="ez-bubble" role="status" aria-live="polite">
        <button type="button" class="ez-bubble-text"></button>
        <button type="button" class="ez-bubble-x" aria-label="Dismiss">${ICON.close}</button>
      </div>
      <span class="ez-fx" aria-hidden="true"></span>
      <button type="button" class="ez-btn" aria-expanded="false" aria-controls="chat-panel" aria-label="${esc(LABEL)}">
        <span class="ez-bob"><span class="ez-squash">${face('neutral', 'ez-main')}</span></span>
        <span class="ez-unread" aria-hidden="true"></span>
      </button>
    </div>
    <section class="chat-panel" id="chat-panel" role="dialog" aria-modal="false" aria-labelledby="chat-title" tabindex="-1">
      <header class="chat-head">
        <span class="ez-slot" aria-hidden="true"></span>
        <div class="chat-id">
          <strong id="chat-title">${name}</strong>
          <span class="chat-status mono"><span class="pulse"></span><span class="chat-feel">portfolio guide</span></span>
        </div>
        <button type="button" class="chat-icon-btn" data-chat="tour" aria-label="Start the guided tour" title="Guided tour">${ICON.tour}</button>
        <button type="button" class="chat-icon-btn" data-chat="reset" aria-label="Restart the conversation" title="Restart">${ICON.reset}</button>
        <button type="button" class="chat-icon-btn" data-chat="close" aria-label="Close chat" title="Close">${ICON.close}</button>
      </header>
      <div class="chat-log" role="log" aria-live="polite" aria-label="Conversation with ${name}"></div>
      <form class="chat-form" autocomplete="off">
        <label class="chat-sr" for="chat-input">Message ${name}</label>
        <input class="chat-input" id="chat-input" type="text" maxlength="200" enterkeyhint="send" autocomplete="off" spellcheck="false" placeholder="Ask me anything — e.g. “show projects”">
        <button type="submit" class="chat-send" aria-label="Send" disabled>${ICON.send}</button>
      </form>
      <p class="chat-foot mono">runs in your browser · nothing is sent anywhere</p>
    </section>
    <section class="chat-tour" aria-label="Guided tour">
      <div class="chat-tour-top">
        <span class="ez-slot sm" aria-hidden="true"></span>
        <span class="chat-tour-step mono"></span>
        <button type="button" class="chat-icon-btn" data-tour="end" aria-label="End the tour" title="End tour">${ICON.close}</button>
      </div>
      <div class="chat-tour-body" aria-live="polite">
        <h3 class="chat-tour-title"></h3>
        <div class="chat-tour-text chat-rich"></div>
      </div>
      <div class="chat-tour-bar"><span></span></div>
      <div class="chat-tour-nav">
        <button type="button" class="chat-tour-btn" data-tour="prev">← Back</button>
        <button type="button" class="chat-tour-btn primary" data-tour="next">Next →</button>
      </div>
    </section>`;
  document.body.appendChild(root);

  const ez = $('.ez', root);
  const ezBtn = $('.ez-btn', ez);
  const ezSquash = $('.ez-squash', ez);
  const ezMood = $('.ez-main .ez-mood', ez);
  const ezLook = $('.ez-main .ez-look', ez);
  const fx = $('.ez-fx', ez);
  const bubbleText = $('.ez-bubble-text', ez);
  const homeEl = $('.ez-home', root);
  const panel = $('.chat-panel', root);
  const log = $('.chat-log', root);
  const form = $('.chat-form', root);
  const input = $('.chat-input', root);
  const sendBtn = $('.chat-send', root);
  const feel = $('.chat-feel', panel);
  const headSlot = $('.chat-head .ez-slot', panel);
  const tourEl = $('.chat-tour', root);
  const tourSlot = $('.ez-slot', tourEl);
  const tourNext = $('[data-tour="next"]', tourEl);
  const tourPrev = $('[data-tour="prev"]', tourEl);
  panel.inert = true;
  tourEl.inert = true;

  // State shared by the parts below
  let touring = false, stop = 0;               // guided tour
  let collapsed = false;                       // the chat folded away so the visitor can see where we went
  let welcomed = false;
  let current = SECTIONS[0] || 'home';         // the section on screen
  const isOpen = () => root.classList.contains('open');
  const sheet = () => innerWidth <= 640;           // phones: full-width bottom sheet
  const collapsible = () => innerWidth < 900;      // phones & tablets: fold away while showing something

  // Safe mini-markup: HTML is escaped first, then **bold**, [label](link) and "• " list lines
  const SAFE_HREF = /^(https?:|mailto:|tel:|#|[^:]*$)/i;      // web, mail, phone, in-page or relative links only
  function format(src) {
    let html = '', inList = false;
    esc(src).split('\n').forEach((ln) => {
      const item = /^• /.test(ln);
      if (item !== inList) { html += item ? '<ul>' : '</ul>'; inList = item; }
      const body = ln.replace(/^• /, '')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, href) => (SAFE_HREF.test(href)
          ? `<a href="${href}"${/^https?:/i.test(href) ? ' target="_blank" rel="noopener"' : ''}>${label}</a>` : label));
      if (item) html += `<li>${body}</li>`;
      else if (body.trim()) html += `<p>${body}</p>`;
    });
    return inList ? html + '</ul>' : html;
  }

  /* ================= Ezeekiel: where he is and how he moves ================= */
  // He is a fixed element anchored to the bottom-right corner (like any chat button), and
  // everything else is a transform away from there: cheap to move, nothing re-laid out.
  let S = 60;                                  // his size in px (CSS --ez-size)
  let base = { x: 0, y: 0 };                   // the corner, where he sits untransformed
  const me = { x: 0, y: 0, s: 1, r: 0 };       // where he is now: top-left (px), scale, tilt (deg)
  let mode = 'home';                           // home | docked | perched | peek | drag | fling
  let homeAt = null;                           // a spot the visitor dropped him on (else the corner)
  let dockSlot = null;                         // chat-header or tour-card seat he sits in
  let autoScrollUntil = 0;                     // we're scrolling the page ourselves: don't get dizzy
  function setMode(m) {
    if (mode === 'peek' && m !== 'peek') gazeHold = 0;       // stop staring at the page once he's out
    mode = m;
    root.dataset.ez = m;
  }

  function measure() {
    const r = homeEl.getBoundingClientRect();
    base = { x: r.left, y: r.top };
    S = r.width || S;
  }
  function place() {
    ez.style.transform = `translate3d(${(me.x - base.x).toFixed(1)}px, ${(me.y - base.y).toFixed(1)}px, 0)` +
      (me.r ? ` rotate(${me.r.toFixed(1)}deg)` : '') + (me.s !== 1 ? ` scale(${me.s.toFixed(3)})` : '');
    if (gaze) updateGaze();                    // keep his eyes on the pointer while he moves
  }
  const navBottom = () => { const n = $('.nav'); return n ? Math.max(0, n.getBoundingClientRect().bottom) : 0; };   // keep off the menu bar
  const clampX = (x) => Math.min(Math.max(x, 8), innerWidth - S - 8);
  const clampY = (y) => Math.min(Math.max(y, 8), innerHeight - S - 8);
  const homeSpot = () => (homeAt ? { x: clampX(homeAt.x), y: clampY(homeAt.y) } : { x: base.x, y: base.y });

  // Little body animations run on the graphics card (Web Animations on an HTML element)
  const moveFx = (frames, opts) => (!reduceMotion && ezSquash.animate ? ezSquash.animate(frames, Object.assign({ easing: 'ease-out' }, opts)) : null);
  const land = () => moveFx([{ transform: 'scale(1.12, .86)' }, { transform: 'scale(.95, 1.06)' }, { transform: 'none' }], { duration: 380 });

  let anim = 0, flightDone = null;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function stopMoving() {
    cancelAnimationFrame(anim);
    anim = 0;
    if (flightDone) { const done = flightDone; flightDone = null; done(); }
  }
  /** Fly to a spot ({x, y, s}, or a function returning one for targets that move) with a little hop and lean. */
  function flyTo(to, o = {}) {
    stopMoving();
    hideBubble();
    const target = typeof to === 'function' ? to : () => to;
    const from = { x: me.x, y: me.y, s: me.s };
    const first = target();
    const dist = Math.hypot(first.x - from.x, first.y - from.y);
    const ms = reduceMotion ? 0 : o.ms || Math.min(1000, 360 + dist * 0.8);
    const arc = o.arc != null ? o.arc : Math.min(80, dist * 0.16);
    return new Promise((resolve) => {
      const finish = () => { anim = 0; flightDone = null; me.r = 0; place(); if (!o.quiet && dist > 4) land(); resolve(); };
      if (!ms || dist < 1) { const t = target(); me.x = t.x; me.y = t.y; me.s = t.s || 1; finish(); return; }
      flightDone = resolve;
      const t0 = performance.now();
      (function step(now) {
        const t = Math.min(1, (now - t0) / ms), e = ease(t), end = target();
        me.x = from.x + (end.x - from.x) * e;
        me.y = from.y + (end.y - from.y) * e - Math.sin(Math.PI * t) * arc;
        me.s = from.s + ((end.s || 1) - from.s) * e;
        me.r = Math.sin(Math.PI * t) * Math.max(-16, Math.min(16, (end.x - from.x) * 0.035));
        place();
        if (t < 1) anim = requestAnimationFrame(step); else finish();
      })(t0);
    });
  }
  function goHome(o) {
    dockSlot = null;
    setMode('home');
    return flyTo(homeSpot, o);
  }

  // Sitting in the chat header / tour card: follow the seat while its card slides in
  let glue = 0;
  function seatSpot(slot) {
    const r = slot.getBoundingClientRect();
    return { x: r.left + r.width / 2 - S / 2, y: r.top + r.height / 2 - S / 2, s: r.width / S };
  }
  // Keep him glued to a target that may still be moving (a card sliding in, a heading's reveal animation)
  function glueTo(spot, ms, still) {
    cancelAnimationFrame(glue);
    const until = performance.now() + ms;
    (function step(now) {
      if (anim || !still()) return;
      const p = spot();
      me.x = p.x; me.y = p.y; me.s = p.s || 1; me.r = 0;
      place();
      if (now < until) glue = requestAnimationFrame(step);
    })(performance.now());
  }
  const docked = () => mode === 'docked' && !!dockSlot;
  const stick = (ms) => glueTo(() => seatSpot(dockSlot), ms, docked);
  function dock(slot) {
    clearPerch();
    dockSlot = slot;
    setMode('docked');
    flyTo(() => seatSpot(slot)).then(() => stick(600));
  }
  const redock = () => { if (docked() && !anim) stick(0); };
  function undock() {
    cancelAnimationFrame(glue);
    if (mode === 'docked') goHome();
    dockSlot = null;
  }

  // Perching next to something he is showing you (when the chat is folded away)
  let perchEl = null, perchY = null, perchTimer = 0;
  function anchorRect(el) {
    if (/^H[1-6]$/.test(el.tagName)) {                      // a heading: hug its text, not its full-width box
      const range = document.createRange();
      range.selectNodeContents(el);
      const r = range.getBoundingClientRect();
      if (r.width) return r;
    }
    return el.getBoundingClientRect();
  }
  function perchSpot(el) {
    const r = anchorRect(el), top = navBottom() + 8;        // stay below the nav bar
    let x = r.right + 12, y = r.top + r.height / 2 - S / 2;               // beside it…
    if (x + S > innerWidth - 8 || r.height > S * 2) { x = r.right - S * 0.6; y = r.top - S * 0.5; }   // …or on its top-right corner
    if (y < top) y = r.bottom - S * 0.5;
    return { x: clampX(x), y: Math.max(top, clampY(y)) };
  }
  function clearPerch() { clearTimeout(perchTimer); perchEl = null; perchY = null; }
  const perched = () => mode === 'perched' && !!perchEl;
  function perch(el, ms = 9000) {
    if (!el || mode === 'drag' || mode === 'fling') return Promise.resolve();
    clearPerch();
    setMode('perched');
    perchEl = el;
    perchTimer = setTimeout(leavePerch, ms);
    const r = el.getBoundingClientRect();
    lookAt(r.left + r.width / 2, r.top + r.height / 2, 3000);
    // aim at where it is on every frame, then hold on while its reveal animation finishes
    return flyTo(() => perchSpot(el)).then(() => {
      if (!perched()) return;
      perchY = scrollY;
      glueTo(() => perchSpot(el), 900, perched);
    });
  }
  function leavePerch() {
    if (mode !== 'perched') return;
    clearPerch();
    hideBubble();
    goHome();
  }

  // Hiding: he peeks in from the right edge until clicked
  function peek() {
    clearPerch();
    setMode('peek');
    const y = clampY(innerHeight * 0.55);
    return flyTo({ x: innerWidth - S * 0.42, y }).then(() => {
      if (mode !== 'peek') return;
      me.r = -18;
      place();
      lookAt(0, y + S / 2, 1e9);
    });
  }
  function comeOut() {
    homeAt = null;
    gazeHold = 0;
    goHome().then(() => { setMood('happy', 2500); showBubble('Peekaboo! 👋', 3500); });
  }

  /* ---------- Drag him around; let go mid-swing and he flies, bouncing off the edges ---------- */
  let press = null, dragged = false;
  ezBtn.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || mode === 'docked') return;
    press = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: e.clientX - me.x, oy: e.clientY - me.y, pts: [], on: false };
    try { ezBtn.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
  });
  ezBtn.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    if (!press.on) {
      if (Math.hypot(e.clientX - press.sx, e.clientY - press.sy) < 6) return;
      press.on = true;
      startDrag();
    }
    me.x = e.clientX - press.ox;
    me.y = e.clientY - press.oy;
    place();
    press.pts.push([e.clientX, e.clientY, e.timeStamp]);
    if (press.pts.length > 5) press.pts.shift();
  });
  function endPress(e) {
    if (!press || e.pointerId !== press.id) return;
    const p = press;
    press = null;
    if (!p.on) return;
    dragged = true;                                   // the click that ends a drag isn't a click
    setTimeout(() => { dragged = false; }, 0);
    // throw speed from the last 100 ms only: a finger that stopped before letting go just drops him
    const recent = p.pts.filter((q) => e.timeStamp - q[2] < 100);
    const a = recent[0], b = recent[recent.length - 1];
    const dt = recent.length > 1 && b[2] > a[2] ? (b[2] - a[2]) / 1000 : 0;
    fling(dt ? (b[0] - a[0]) / dt : 0, dt ? (b[1] - a[1]) / dt : 0);
  }
  ezBtn.addEventListener('pointerup', endPress);
  ezBtn.addEventListener('pointercancel', endPress);
  function startDrag() {
    stopMoving();
    clearPerch();
    hideBubble();
    wake(true);
    setMode('drag');
    me.r = 0;
    setMood('excited');
  }
  const bonk = () => moveFx([{ transform: 'scale(.86, 1.1)' }, { transform: 'none' }], { duration: 220 });
  function fling(vx, vy) {
    setMode('fling');
    if (reduceMotion || Math.hypot(vx, vy) < 150) { drop(false); return; }
    let last = performance.now(), hard = false;
    (function step(now) {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      const k = Math.exp(-2.6 * dt);                  // air friction
      vx *= k; vy *= k;
      me.x += vx * dt; me.y += vy * dt;
      const maxX = innerWidth - S - 6, maxY = innerHeight - S - 6;
      if (me.x < 6 || me.x > maxX) { hard = hard || Math.abs(vx) > 1400; me.x = Math.min(Math.max(me.x, 6), maxX); vx *= -0.55; bonk(); }
      if (me.y < 6 || me.y > maxY) { hard = hard || Math.abs(vy) > 1400; me.y = Math.min(Math.max(me.y, 6), maxY); vy *= -0.55; bonk(); }
      me.r = Math.max(-22, Math.min(22, vx * 0.012));
      place();
      if (Math.hypot(vx, vy) > 50) anim = requestAnimationFrame(step);
      else { anim = 0; drop(hard); }
    })(last);
  }
  function drop(dizzy) {
    me.r = 0;
    // dropped near his corner: back into it; anywhere else becomes his new spot (but never on the menu bar)
    const floor = navBottom() + 6;
    homeAt = Math.hypot(me.x - base.x, me.y - base.y) < 90 ? null : { x: me.x, y: Math.max(me.y, floor) };
    setMode('home');
    if (homeAt && homeAt.y === me.y) { place(); land(); } else flyTo(homeSpot, { ms: 300, arc: 0 });
    setMood(dizzy ? 'dizzy' : 'happy', dizzy ? 2400 : 1600);
    if (dizzy) puff(['💫', '⭐'], 3);
  }

  /* ---------- Eyes: follow the pointer, blink now and then ---------- */
  let gaze = null, gazeHold = 0, gazeRaf = 0, gazeNow = '';
  function updateGaze() {
    gazeRaf = 0;
    if (!gaze) return;
    const dx = gaze.x - (me.x + S / 2), dy = gaze.y - (me.y + S / 2), d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, d / 240) * 2.8;
    const t = `translate(${((dx / d) * k).toFixed(1)} ${((dy / d) * k).toFixed(1)})`;
    if (t !== gazeNow) { ezLook.setAttribute('transform', t); gazeNow = t; }
  }
  function lookAt(x, y, ms) {
    gaze = { x, y };
    gazeHold = Date.now() + (ms || 0);
    if (!gazeRaf) gazeRaf = requestAnimationFrame(updateGaze);
  }
  addEventListener('pointermove', (e) => {
    activity();
    if (Date.now() < gazeHold || mode === 'drag') return;
    gaze = { x: e.clientX, y: e.clientY };
    if (!gazeRaf) gazeRaf = requestAnimationFrame(updateGaze);
  }, { passive: true });
  (function blinkLater() {
    setTimeout(() => {
      if (!document.hidden && !asleep) {
        ez.classList.add('blink');
        setTimeout(() => ez.classList.remove('blink'), 130);
        if (Math.random() < 0.2) setTimeout(() => { ez.classList.add('blink'); setTimeout(() => ez.classList.remove('blink'), 120); }, 280);
      }
      blinkLater();
    }, 2600 + Math.random() * 3600);
  })();

  /* ---------- Moods ---------- */
  let moodNow = 'neutral', moodTimer = 0, cycling = 0;
  const REACT = {
    happy: [[{ transform: 'none' }, { transform: 'scale(1.1)' }, { transform: 'none' }], 320],
    laugh: [[{ transform: 'none' }, { transform: 'rotate(-8deg)' }, { transform: 'rotate(8deg)' }, { transform: 'rotate(-6deg)' }, { transform: 'rotate(5deg)' }, { transform: 'none' }], 650],
    excited: [[{ transform: 'none' }, { transform: 'translateY(-12px) scale(1.05)' }, { transform: 'none' }], 420],
    surprised: [[{ transform: 'none' }, { transform: 'scale(1.16)' }, { transform: 'none' }], 260],
    love: [[{ transform: 'none' }, { transform: 'scale(1.12)' }, { transform: 'none' }, { transform: 'scale(1.07)' }, { transform: 'none' }], 760],
    sad: [[{ transform: 'none' }, { transform: 'translateY(4px) scale(.97)' }, { transform: 'none' }], 900],
    dizzy: [[{ transform: 'none' }, { transform: 'rotate(-14deg)' }, { transform: 'rotate(12deg)' }, { transform: 'rotate(-8deg)' }, { transform: 'none' }], 1000],
    confused: [[{ transform: 'none' }, { transform: 'rotate(-10deg)' }, { transform: 'none' }], 700],
    cool: [[{ transform: 'none' }, { transform: 'rotate(6deg) scale(1.05)' }, { transform: 'none' }], 500],
    wink: [[{ transform: 'none' }, { transform: 'rotate(-6deg)' }, { transform: 'none' }], 420]
  };
  function showFace(m) {
    if (!FACES[m]) return;
    if (m !== moodNow) {
      moodNow = m;
      ezMood.innerHTML = FACES[m];
      feel.textContent = FEELS[m] ? 'feeling ' + FEELS[m] : 'portfolio guide';
    }
    const r = REACT[m];                              // replays even when the face stays the same
    if (r) moveFx(r[0], { duration: r[1] });
    if (m === 'love') puff(['💚', '💕'], 2);
  }
  /** Show a mood; after `ms` drift back to his resting face. */
  function setMood(m, ms) {
    if (asleep && m !== 'sleepy') return;
    clearTimeout(moodTimer);
    if (cycling) { clearInterval(cycling); cycling = 0; }
    showFace(m);
    if (ms) moodTimer = setTimeout(() => showFace(asleep ? 'sleepy' : 'neutral'), ms);
  }
  function cycleMoods() {
    clearTimeout(moodTimer);
    clearInterval(cycling);
    let i = 0;
    const tick = () => {
      clearTimeout(moodTimer);
      if (i >= MOODS.length) { clearInterval(cycling); cycling = 0; setMood('happy', 2500); return; }
      showFace(MOODS[i++]);
    };
    tick();
    cycling = setInterval(tick, 850);
  }

  // Little floating hearts / notes / z's
  function puff(chars, n, cls) {
    if (reduceMotion || document.hidden || typeof fx.animate !== 'function') return;
    for (let i = 0; i < n; i++) {
      const p = document.createElement('span');
      p.className = 'ez-p' + (cls ? ' ' + cls : '');
      p.textContent = chars[i % chars.length];
      fx.appendChild(p);
      const dx = (Math.random() - 0.5) * 56, rise = 46 + Math.random() * 34;
      const a = p.animate([
        { transform: 'translate(0, 0) scale(.5)', opacity: 0 },
        { transform: `translate(${(dx * 0.35).toFixed(1)}px, ${(-rise * 0.3).toFixed(1)}px) scale(1)`, opacity: 1, offset: 0.25 },
        { transform: `translate(${dx.toFixed(1)}px, ${(-rise).toFixed(1)}px) scale(.85)`, opacity: 0 }
      ], { duration: 1500 + Math.random() * 500, delay: i * 170, easing: 'ease-out', fill: 'both' });
      a.onfinish = a.oncancel = () => p.remove();
    }
  }

  /* ---------- Tricks ---------- */
  const wave = () => moveFx([{ transform: 'none' }, { transform: 'rotate(-14deg)' }, { transform: 'rotate(12deg)' }, { transform: 'rotate(-10deg)' },
    { transform: 'rotate(8deg)' }, { transform: 'none' }], { duration: 950 });
  function dance() {
    setMood('excited', 3000);
    puff(['🎵', '🎶'], 4);
    moveFx([
      { transform: 'none' }, { transform: 'translateY(-8px) rotate(-12deg)' }, { transform: 'rotate(10deg) scale(1.05, .95)' },
      { transform: 'translateY(-8px) rotate(12deg)' }, { transform: 'rotate(-10deg) scale(1.05, .95)' }, { transform: 'translateY(-14px) scale(.95, 1.05)' },
      { transform: 'rotate(-12deg)' }, { transform: 'translateY(-8px) rotate(12deg)' }, { transform: 'none' }
    ], { duration: 2400, easing: 'ease-in-out' });
  }
  function flip() {
    setMood('excited', 1800);
    moveFx([{ transform: 'none' }, { transform: 'translateY(-34px) rotate(-180deg)', offset: 0.5 }, { transform: 'translateY(0) rotate(-360deg)' }],
      { duration: 760, easing: 'ease-in-out' });
  }
  function jump() {
    setMood('happy', 1500);
    moveFx([{ transform: 'none' }, { transform: 'translateY(-40px) scale(.95, 1.05)', offset: 0.45 }, { transform: 'translateY(0) scale(1.14, .86)', offset: 0.82 },
      { transform: 'none' }], { duration: 680 });
  }
  function giggle() { setMood('laugh', 1800); puff(['😆', '✨'], 2); }

  /* ---------- Naps: 45 s without anything happening (or when asked) ---------- */
  let asleep = false, sleepAsked = false, zzz = 0, lastActive = Date.now();
  function sleep(asked) {
    if (asleep) return;
    setMood('sleepy');
    asleep = true;
    sleepAsked = !!asked;
    ez.classList.add('sleeping');
    hideBubble();
    let n = 0;
    const z = () => { if (++n > 6) clearInterval(zzz); else puff(['z', 'Z'], 2, 'z'); };   // a few z's, then a still (and free) deep sleep
    z();
    zzz = setInterval(z, 3000);
  }
  function wake(force) {
    if (!asleep || (sleepAsked && !force)) return;       // asked to nap: only a click or a message wakes him
    asleep = false;
    clearInterval(zzz);
    ez.classList.remove('sleeping');
    setMood('surprised', 700);
    setTimeout(() => { if (!asleep && moodNow === 'surprised') setMood('happy', 1600); }, 700);
  }
  let aliveTimer = 0;
  function activity() {
    lastActive = Date.now();
    if (asleep) wake(false);
    // float while the visitor is around; rest (no animation running at all) a few seconds after they stop
    if (!ez.classList.contains('alive')) ez.classList.add('alive');
    clearTimeout(aliveTimer);
    aliveTimer = setTimeout(() => ez.classList.remove('alive'), 6000);
  }
  setInterval(() => {
    if (!asleep && mode === 'home' && !isOpen() && !touring && !press && !document.hidden && Date.now() - lastActive > 45000) sleep(false);
  }, 5000);
  ['keydown', 'pointerdown', 'wheel', 'touchstart'].forEach((t) => addEventListener(t, activity, { passive: true }));

  ezBtn.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse' && !asleep && mode !== 'docked' && moodNow === 'neutral') setMood('happy', 1600);
  });

  // Scrolling: ride along while perched; a very fast fling of the page makes him dizzy
  let lastSY = scrollY, lastST = performance.now(), dizzyAt = 0;
  addEventListener('scroll', () => {
    const now = performance.now(), dy = scrollY - lastSY, dt = now - lastST;
    lastSY = scrollY;
    lastST = now;
    activity();
    if (perched() && !anim) {                      // ride along with what he's pointing at, then head home
      if (perchY !== null && Math.abs(scrollY - perchY) > 160) leavePerch();
      else { Object.assign(me, perchSpot(perchEl)); place(); }
    }
    if (mode === 'home' && !asleep && now > autoScrollUntil && dt > 0 && dt < 120 && Math.abs(dy) / dt > 3 && now - dizzyAt > 5000) {
      dizzyAt = now;
      setMood('dizzy', 1800);
    }
  }, { passive: true });

  /* ---------- Speech bubble ---------- */
  let bubbleTimer = 0, bubbleIsTip = false;
  function showBubble(text, ms, tip) {
    if (isOpen() || touring || mode === 'docked' || mode === 'drag' || mode === 'fling') return;
    bubbleText.textContent = text;
    bubbleIsTip = !!tip;
    const left = me.x - 18, right = innerWidth - (me.x + S) - 18;
    const onRight = right > left;                                     // talk toward the roomier side
    ez.classList.toggle('bubble-right', onRight);
    ez.classList.toggle('bubble-down', me.y < 150);
    ez.style.setProperty('--ez-bubble-max', Math.round(Math.max(150, Math.min(290, onRight ? right : left))) + 'px');
    root.classList.add('talking');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(hideBubble, ms || 7000);
  }
  function hideBubble() { root.classList.remove('talking'); clearTimeout(bubbleTimer); }
  bubbleText.addEventListener('click', () => { hideBubble(); open(); });
  $('.ez-bubble-x', ez).addEventListener('click', () => {
    if (bubbleIsTip) roamOff = true;                                 // dismissed a tip: no more wandering
    hideBubble();
    leavePerch();
  });

  /* ---------- Wandering: now and then he flies over with a tip (desktop & tablet, at most 4 times) ---------- */
  let roams = 0, roamOff = false, roamTimer = 0;
  function tipFor(id) {
    const work = TIMELINE.find((t) => t && t.title && t.type === 'work');
    const p0 = PROJECTS.find((p) => p && p.title);
    const Tap = tap.charAt(0).toUpperCase() + tap.slice(1);
    const tips = {
      home: ['Psst! You can drag me around. 👀', window.PortfolioScene ? `${Tap} the floating laptop — it does a trick! 💻` : 'Psst! You can drag me around. 👀'],
      about: [`Want the short version? Ask me “who is ${FIRST}?”`],
      skills: ['Give the skills globe a spin — drag it! 🌐', `Ask me how good ${FIRST} is at any of these.`],
      projects: [p0 ? `Ask me about “${p0.title}” — I'll take you right to it.` : 'Ask me about any project!'],
      journey: [work && work.place ? `Curious about ${work.place.split(' — ')[0]}? Ask me!` : 'Ask me about any step of the journey!'],
      credentials: [`${Tap} the front card to see it full-size. 🔍`],
      contact: [EMAIL ? `I can copy ${FIRST}'s email for you — just ask! 📋` : `Ask me how to reach ${FIRST}!`]
    };
    return tips[id] ? pick(tips[id]) : null;
  }
  function scheduleRoam() { clearTimeout(roamTimer); roamTimer = setTimeout(roam, 35000 + Math.random() * 25000); }
  function roam() {
    if (roamOff || roams >= 4 || reduceMotion || sheet()) return;
    if (mode !== 'home' || isOpen() || touring || asleep || document.hidden || root.classList.contains('talking') ||
      Date.now() - lastActive > 25000) { scheduleRoam(); return; }
    const el = current === 'home' ? $('.hero .eyebrow') : sectionTitle(current);
    const tip = tipFor(current), r = el && el.getBoundingClientRect();
    if (!tip || !r || r.bottom < 90 || r.top > innerHeight - 120) { scheduleRoam(); return; }
    roams++;
    perch(el, 8000).then(() => { if (mode === 'perched') showBubble(tip, 7200, true); });
    scheduleRoam();
  }

  function onResize() {
    measure();
    if (mode === 'docked') redock();
    else if (mode === 'perched') leavePerch();
    else if (mode === 'home' && !anim) { Object.assign(me, homeSpot()); place(); }
    else if (mode === 'peek' && !anim) { me.x = innerWidth - S * 0.42; me.y = clampY(innerHeight * 0.55); place(); }
  }
  // His seat moves when the tour card or the panel changes size (both are anchored at the bottom)
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => redock());
    ro.observe(tourEl);
    ro.observe(panel);
  }
  function appear() {
    onResize();
    moveFx([{ transform: 'scale(0)' }, { transform: 'scale(1.15)', offset: 0.65 }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.3, 1.4, .5, 1)' });
    setTimeout(wave, 700);
  }

  // What replies can ask his body to do
  async function ezDo(a) {
    switch (a.act) {
      case 'dance': dance(); break;
      case 'flip': flip(); break;
      case 'jump': jump(); break;
      case 'wave': wave(); break;
      case 'giggle': giggle(); break;
      case 'love': puff(['💚', '💕', '💖'], 4); break;
      case 'mood': setMood(a.mood, 5000); break;
      case 'moods': cycleMoods(); break;
      case 'sleep': sleep(true); break;
      case 'wake': wake(true); break;
      case 'home': homeAt = null; if (mode === 'docked') wave(); else await goHome(); break;
      case 'peek': await peek(); break;
    }
  }

  measure();
  Object.assign(me, homeSpot());
  place();

  /* ---------- Messages ---------- */
  function scrollLog() { log.scrollTo({ top: log.scrollHeight, behavior: reduceMotion ? 'auto' : 'smooth' }); }
  function addRow(kind, html, mood) {
    const row = document.createElement('div');
    row.className = 'chat-msg ' + kind;
    row.innerHTML = (kind.indexOf('bot') === 0 ? `<span class="chat-avatar" aria-hidden="true">${face(mood || 'neutral')}</span>` : '') +
      `<div class="chat-bubble chat-rich">${html}</div>`;
    log.appendChild(row);
    scrollLog();
    return row;
  }
  const addUser = (text) => addRow('user', esc(text));
  const addBot = (text, mood) => addRow('bot', format(text), mood);
  function addTyping() {
    const row = addRow('bot typing', '<span class="chat-dots"><i></i><i></i><i></i></span>', 'thinking');
    row.setAttribute('aria-hidden', 'true');
    return row;
  }
  const clearChips = () => $$('.chat-chips', log).forEach((c) => c.remove());
  function addChips(list) {
    list = (list || []).filter(Boolean).slice(0, 6);
    if (!list.length) return;
    const wrap = document.createElement('div');
    wrap.className = 'chat-chips';
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', 'Suggested replies');
    list.forEach((c) => {
      let el;
      if (c.href) {
        if (!SAFE_HREF.test(c.href)) return;
        el = document.createElement('a');
        el.href = c.href;
        if (/^https?:/i.test(c.href) || /\.pdf$/i.test(c.href)) { el.target = '_blank'; el.rel = 'noopener'; el.classList.add('ext'); }
      } else {
        el = document.createElement('button');
        el.type = 'button';
        el.addEventListener('click', () => onChip(c));
      }
      el.classList.add('chat-chip');
      el.textContent = c.label;
      wrap.appendChild(el);
    });
    log.appendChild(wrap);
    scrollLog();
  }

  // One message at a time: replies (and their page actions) never overlap
  let queue = Promise.resolve();
  const enqueue = (fn) => (queue = queue.then(fn).catch((err) => console.error('[chatbot]', err)));
  const botSay = (r) => enqueue(() => render(r));
  function converse(text, shown) {
    return enqueue(async () => {
      clearChips();
      addUser(shown || text);
      wake(true);
      let r;
      try { r = think(text); } catch (err) { console.error('[chatbot]', err); r = hFallback(EMPTY); }
      await render(r);
    });
  }
  function onChip(c) {
    if (c.say) return converse(c.say, c.label);
    return enqueue(async () => {
      clearChips();
      addUser(c.label);
      wake(true);
      await render(c.reply ? c.reply() : R(null, [], [c.act]));
    });
  }

  async function render(r) {
    if (!r) return;
    if (r.text) {
      const dots = addTyping();
      setMood('thinking');
      await wait(reduceMotion ? 150 : Math.min(950, 320 + r.text.length * 4));
      dots.remove();
      addBot(r.text, r.mood);
      setMood(r.mood || 'neutral', 5000);
    }
    for (const m of r.more || []) {                  // follow-ups, e.g. a punchline after a pause
      const dots = addTyping();
      await wait(reduceMotion ? 300 : m.delay || 1600);
      dots.remove();
      addBot(m.text, m.mood || r.mood);
      setMood(m.mood || r.mood || 'neutral', 5000);
      if (m.mood === 'laugh') puff(['😂', '🤣', '😆'], 3);
    }
    addChips(r.chips);
    collapsed = false;
    await run(r.actions);
    if (collapsed && r.text) {
      root.classList.add('unread');
      const first = r.text.split('\n')[0].replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s*:\s*$/, '');
      showBubble(clip(first, 80) + ` · ${tap} to keep chatting`, 7000);
    }
  }

  /* ---------- Moving around the page ---------- */
  function scrollToEl(el, block = 'start') {
    autoScrollUntil = performance.now() + 1500;
    return P.scrollTo ? P.scrollTo(el, block) : el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block });
  }
  const textOf = (el) => (el ? el.textContent.trim().toLowerCase() : '');
  const sectionTitle = (id) => $(`#${id} .section-head h2`);
  const skillRow = (n) => $$('#skill-groups .skill-row').find((r) => textOf($('.skill-meta span', r)) === String(n).toLowerCase());
  const groupCard = (g) => $$('#skill-groups .skill-group').find((c) => textOf($('h3', c)) === String(g).toLowerCase());
  const projectCard = (i) => $$('#projects-grid .project-card')[i];
  const tlCard = (i) => { const it = $$('#timeline .tl-item')[i]; return it ? $('.tl-card', it) || it : null; };
  const infoRow = (key) => $$('#info-list li').find((li) => textOf(li.firstElementChild) === String(key).toLowerCase());

  // Resolves once smooth scrolling has come to rest
  function settle(cb) {
    const t0 = performance.now();
    let last = -1, still = 0;
    (function check() {
      const y = window.scrollY, t = performance.now() - t0;
      still = Math.abs(y - last) < 0.5 ? still + 1 : 0;
      last = y;
      if ((t > 150 && still >= 5) || t > 2400) cb(); else requestAnimationFrame(check);
    })();
  }
  function spotlight(el) {
    if (!el) return;
    el.classList.remove('chat-spot');
    void el.offsetWidth;                    // restart the animation
    el.classList.add('chat-spot');
    clearTimeout(el.chatSpotTimer);
    el.chatSpotTimer = setTimeout(() => el.classList.remove('chat-spot'), 2900);
  }
  // Does the open chat panel hide a good part of this element?
  function hiddenByPanel(el) {
    if (!el || !isOpen()) return false;
    const a = el.getBoundingClientRect(), b = panel.getBoundingClientRect();
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 0 && h > 0 && (w * h) / Math.max(1, a.width * a.height) > 0.2;
  }
  function fold() { close(false); collapsed = true; }
  function go(target, spot, block) {
    if (!target) return Promise.resolve();
    if (isOpen() && collapsible()) fold();          // phones/tablets: get out of the way first
    scrollToEl(target, block || 'start');
    return new Promise((resolve) => settle(() => {
      if (hiddenByPanel(spot)) fold();              // desktop: step aside only if we'd cover it
      if (spot) spotlight(spot);
      if (collapsed && spot && !touring) perch(spot).then(resolve);   // chat folded: fly over and point at it
      else resolve();
    }));
  }

  async function run(actions) {
    for (const a of actions || []) {
      switch (a.do) {
        case 'section': await go(byId(a.id), a.id === 'home' ? null : sectionTitle(a.id)); break;
        case 'skill': {
          const row = skillRow(a.name);
          await go(row || byId('skills'), row, 'center');
          if (P.sphere) P.sphere.focus(a.name);             // turn the globe so this skill faces you
          break;
        }
        case 'group': { const card = groupCard(a.name); await go(card || byId('skills'), card, 'center'); break; }
        case 'project': { const card = projectCard(a.index); await go(card || byId('projects'), card, 'center'); break; }
        case 'timeline': { const card = tlCard(a.index); await go(card || byId('journey'), card, 'center'); break; }
        case 'info': { const row = infoRow(a.key); await go(row || byId('about'), row, 'center'); break; }
        case 'el': { const el = $(a.sel); await go(el || byId(a.section), el, 'center'); break; }
        case 'cred':
          if (P.credentials) P.credentials.select(a.filter || 'all');
          await go(byId('credentials'), $('#cred-tabs'));
          if (a.open >= 0 && P.credentials) P.credentials.open(a.open);
          break;
        case 'globe': if (P.sphere) P.sphere.kick(); break;
        case 'laptop': if (window.PortfolioScene) window.PortfolioScene.spin(); break;
        case 'copy': {
          const ok = a.text && P.copyText ? await P.copyText(a.text) : false;
          addBot(ok ? `Copied ✓ **${a.text}** is on your clipboard.` : `Couldn't copy automatically — here it is: **${a.text}**`, 'happy');
          break;
        }
        case 'ez': await ezDo(a); break;
        case 'tour': startTour(); break;
        case 'tour-stop': endTour(true); break;
        case 'clear': clearChat(); break;
        case 'close': await wait(reduceMotion ? 300 : 900); close(); break;
      }
    }
  }

  /* ---------- Open / close ---------- */
  const SEEN_KEY = 'portfolio-chat-seen';
  const remember = () => { try { sessionStorage.setItem(SEEN_KEY, '1'); } catch (e) { /* private mode */ } };
  const remembered = () => { try { return sessionStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return false; } };

  function welcomeReply() {
    ctx.pending = () => R(null, [], [{ do: 'tour' }]);     // "yes" → start the tour
    const here = current !== 'home' ? `\n📍 You're on **${navLabel(current)}** right now.` : '';
    return R(`Hey! 👋 I'm **${BOT_NAME}**, ${FIRST}'s portfolio guide. I can show you around, answer questions about skills and projects — or keep you company with jokes and games.${here}\nWant a quick tour?`,
      [CHIP.tour, CHIP.projects, CHIP.skills, CHIP.contact, funChip()], [], 'happy');
  }
  function clearChat() {
    log.innerHTML = '';
    ctx.last = null;
    game = null;
    botSay(welcomeReply());
  }

  function open() {
    if (touring) endTour(true);
    hideBubble();
    wake(true);
    root.classList.add('open', 'seen');
    root.classList.remove('unread');
    panel.inert = false;
    ezBtn.setAttribute('aria-expanded', 'true');
    ezBtn.setAttribute('aria-label', `${BOT_NAME} (the chat is open)`);
    document.documentElement.classList.toggle('chat-lock', sheet());
    fitViewport();
    remember();
    dock(headSlot);                                  // he hops into the chat header
    if (!welcomed) { welcomed = true; botSay(welcomeReply()); }
    // phones: don't pop the keyboard up uninvited
    setTimeout(() => (isTouch ? panel : input).focus({ preventScroll: true }), 60);
    requestAnimationFrame(scrollLog);
  }
  function close(refocus = true) {
    const hadFocus = panel.contains(document.activeElement);
    root.classList.remove('open');
    panel.inert = true;
    ezBtn.setAttribute('aria-expanded', 'false');
    ezBtn.setAttribute('aria-label', LABEL);
    document.documentElement.classList.remove('chat-lock');
    if (dockSlot === headSlot) undock();
    if (hadFocus && refocus) ezBtn.focus({ preventScroll: true });
  }

  ezBtn.addEventListener('click', () => {
    if (dragged) return;
    if (asleep) { wake(true); return; }              // napping: the first click just wakes him up
    if (mode === 'docked') { giggle(); return; }     // sitting in the header: tickle!
    if (mode === 'peek') { comeOut(); return; }
    if (isOpen()) close(); else open();
  });
  ezBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) { e.stopPropagation(); close(); }
  });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-chat]');
    if (!b) return;
    if (b.dataset.chat === 'close') close();
    else if (b.dataset.chat === 'reset') enqueue(() => run([{ do: 'clear' }]));
    else if (b.dataset.chat === 'tour') startTour();
  });
  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || $('#lightbox.open')) return;     // an open certificate closes first
    e.stopPropagation();
    close();
  });
  input.addEventListener('input', () => { sendBtn.disabled = !input.value.trim(); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    sendBtn.disabled = true;
    converse(text);
  });
  // In-page links inside messages: move there (and fold away on small screens)
  log.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    const id = a && a.getAttribute('href').slice(1);
    if (!id || !byId(id)) return;
    e.preventDefault();
    go(byId(id), id === 'home' ? null : sectionTitle(id));
  });
  // Swipe the sheet's header down to close it (phones)
  let swipeY = null;
  const head = $('.chat-head', panel);
  head.addEventListener('touchstart', (e) => { swipeY = e.touches[0].clientY; }, { passive: true });
  head.addEventListener('touchend', (e) => { if (swipeY !== null && e.changedTouches[0].clientY - swipeY > 60) close(); swipeY = null; }, { passive: true });

  // Phones: keep the sheet above the on-screen keyboard (visual viewport)
  const vv = window.visualViewport;
  function fitViewport() {
    if (!vv) return;
    root.style.setProperty('--chat-vvh', Math.round(vv.height) + 'px');
    root.style.setProperty('--chat-kb', Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) + 'px');
    redock();
  }
  if (vv) { vv.addEventListener('resize', fitViewport); vv.addEventListener('scroll', fitViewport); }
  addEventListener('resize', () => {
    if (isOpen()) document.documentElement.classList.toggle('chat-lock', sheet());
    fitPlaceholder();
    onResize();
  });
  function fitPlaceholder() { input.placeholder = innerWidth <= 640 ? 'Ask me anything…' : 'Ask me anything — e.g. “show projects”'; }
  fitPlaceholder();

  /* ---------- Which section is on screen ---------- */
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) current = e.target.id; });
      welcomeBubble();
    }, { rootMargin: '-45% 0px -50% 0px' });
    SECTIONS.forEach((id) => io.observe(byId(id)));
  }

  // First visit: he says hi once, a few seconds in. Phones wait until the visitor
  // scrolls past the hero, so the bubble never covers its buttons.
  let welcomeDue = false;
  function welcomeBubble() {
    if (!welcomeDue || root.classList.contains('seen') || isOpen() || touring || mode !== 'home') return;
    if (sheet() && current === 'home') return;
    welcomeDue = false;
    wave();
    setMood('happy', 3000);
    showBubble(`Hi! I'm ${BOT_NAME} 👋 I can show you around — ${tap} me to chat!`, 9000);
  }

  /* ---------- Guided tour ---------- */
  function narrate(id) {
    const n = credCounts(), p0 = PROJECTS.find((p) => p && p.title);
    switch (id) {
      case 'home': return {
        title: 'Welcome 👋', mood: 'happy',
        text: `This is the portfolio of **${FULL}** — ${ROLE}${LOCATION ? ` based in ${LOCATION}` : ''}. I'll walk you through each section: use **Next** or your arrow keys.`,
        after: () => window.PortfolioScene && window.PortfolioScene.spin(5)
      };
      case 'about': return {
        title: headingOf(id), mood: 'neutral',
        text: `${clip((C.about || [])[0] || C.tagline || '', 170)}${STATS.length ? '\n' + STATS.map((s) => `**${s.value}${s.suffix || ''}** ${String(s.label).toLowerCase()}`).join(' · ') : ''}`
      };
      case 'skills': return {
        title: headingOf(id), mood: 'excited',
        text: `**${plural(SKILLS.filter((s) => s && s.name).length, 'skill')}** — strongest: ${joinList(topSkills(3).map((s) => s.name))}. Drag the globe to give it a spin!`,
        after: () => P.sphere && P.sphere.kick(5)
      };
      case 'projects': return {
        title: headingOf(id), mood: 'cool',
        text: p0 ? `${plural(PROJECTS.filter((p) => p && p.title).length, 'featured project')}, starting with **${p0.title}** — ${clip(p0.description, 110)}` : 'Projects are coming soon.'
      };
      case 'journey': return {
        title: headingOf(id), mood: 'thinking',
        text: TIMELINE.filter((t) => t && t.title).slice(0, 3).map(tlLine).join('\n') || 'The timeline is coming soon.'
      };
      case 'credentials': {
        const st = statFind(/certif/i);
        return {
          title: headingOf(id), mood: 'excited',
          text: n.certificates + n.diplomas
            ? `${joinList([n.certificates ? plural(n.certificates, 'certificate') : '', n.diplomas ? plural(n.diplomas, 'diploma') : ''].filter(Boolean))} — click the front card to see one full-size.`
            : `${st ? `**${st.value}${st.suffix || ''} ${String(st.label).toLowerCase()}** earned — ` : ''}the gallery is still being filled in.`
        };
      }
      case 'contact': return {
        title: headingOf(id), mood: 'love',
        text: `Like what you see? Reach ${FIRST} at **${EMAIL || 'the contact section'}**${SOCIALS.length ? ` or on ${joinList(SOCIALS.map(platformName))}` : ''}.`
      };
      default: return { title: headingOf(id), text: '' };
    }
  }
  function renderStop() {
    const id = SECTIONS[stop], s = narrate(id);
    const body = $('.chat-tour-body', tourEl);
    body.classList.remove('swap');
    void body.offsetWidth;                          // replay the fade-in for each stop
    body.classList.add('swap');
    $('.chat-tour-step', tourEl).textContent = `Guided tour · ${stop + 1} / ${SECTIONS.length}`;
    $('.chat-tour-title', tourEl).textContent = s.title;
    $('.chat-tour-text', tourEl).innerHTML = format(s.text);
    $('.chat-tour-bar span', tourEl).style.width = ((stop + 1) / SECTIONS.length) * 100 + '%';
    tourPrev.disabled = stop === 0;
    tourNext.textContent = stop === SECTIONS.length - 1 ? 'Finish ✓' : 'Next →';
    setMood(s.mood || 'happy', 6000);
    scrollToEl(byId(id), 'start');
    settle(() => {
      if (!touring || SECTIONS[stop] !== id) return;         // visitor already moved on
      if (id !== 'home') spotlight(sectionTitle(id));
      if (s.after) s.after();
    });
  }
  function startTour(at) {
    if (!SECTIONS.length) return;
    welcomed = true;
    hideBubble();
    if (isOpen()) close(false);
    touring = true;
    stop = Math.max(0, Math.min(SECTIONS.length - 1, Number(at) || 0));
    root.classList.add('touring', 'seen');
    tourEl.inert = false;
    remember();
    dock(tourSlot);                                  // he rides along in the tour card
    renderStop();
    setTimeout(() => tourNext.focus({ preventScroll: true }), 80);
  }
  function tourStep(d) {
    if (!touring) return;
    if (stop + d >= SECTIONS.length) { endTour(false); return; }
    if (stop + d < 0) return;
    stop += d;
    renderStop();
  }
  function endTour(silent) {
    if (!touring) return;
    const hadFocus = tourEl.contains(document.activeElement);
    touring = false;
    root.classList.remove('touring');
    tourEl.inert = true;
    if (dockSlot === tourSlot) undock();
    if (!silent) {
      open();
      botSay(R("That's the tour! 🎉 Thanks for looking around. What would you like to dive into?", [CHIP.projects, CHIP.skills, emailChip(), funChip()], [], 'excited'));
    } else if (hadFocus) ezBtn.focus({ preventScroll: true });
  }
  tourEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tour]');
    if (!b) return;
    if (b.dataset.tour === 'next') tourStep(1);
    else if (b.dataset.tour === 'prev') tourStep(-1);
    else endTour(true);
  });
  document.addEventListener('keydown', (e) => {
    if (!touring || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea, .carousel, .lightbox')) return;
    if ($('#lightbox.open')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); tourStep(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); tourStep(-1); }
    else if (e.key === 'Escape') endTour(true);
  });

  /* ---------- He pops in once the intro loader is gone ---------- */
  function whenLoaded(cb) {
    const html = document.documentElement;
    let done = false;
    const fire = () => { if (!done) { done = true; cb(); } };
    if (html.classList.contains('loaded')) return fire();
    const mo = new MutationObserver(() => { if (html.classList.contains('loaded')) { mo.disconnect(); fire(); } });
    mo.observe(html, { attributes: true, attributeFilter: ['class'] });
    setTimeout(() => { mo.disconnect(); fire(); }, 8000);   // never stay hidden if the loader breaks
  }
  whenLoaded(() => {
    setTimeout(() => { root.classList.add('ready'); appear(); }, reduceMotion ? 0 : 600);
    scheduleRoam();
    if (remembered()) { root.classList.add('seen'); return; }
    setTimeout(() => { welcomeDue = true; welcomeBubble(); }, 4000);
  });

  // Control the bot from other scripts or the browser console
  window.PortfolioBot = {
    open,
    close: () => close(),
    ask: (text) => think(text),                   // what the bot would answer (no page actions)
    say: (text) => { open(); return converse(text); },
    tour: (at) => startTour(at),
    mood: (m) => setMood(m, 6000),                // e.g. PortfolioBot.mood('love')
    act: (act, extra) => ezDo(EZ(act, extra)),    // e.g. PortfolioBot.act('dance')
    moods: MOODS.slice()
  };
})();
