/* =====================================================================
   chatbot.js — "Ezeekiel", a little round guide who lives in the portfolio
   ---------------------------------------------------------------------
   Two brains:
   • Built in (always there): answers from your own content in
     config/profile.js, right in the visitor's browser — nothing is sent
     anywhere, and it can never make things up about you.
       normalize → stem → spell-correct (Damerau–Levenshtein distance)
       → score intents (weighted keywords + phrases) and spot entities
         (skills, projects, timeline entries, credentials...)
       → best answer, else a TF-IDF search over all your content,
         else a friendly fallback with suggestions.
   • An AI brain (optional — config/profile.js → chatbot.ai.endpoint):
     typed questions go through your own Cloudflare Worker (ai-proxy/,
     which keeps the API key secret), so he can answer anything and pick
     his own emotion and page action for each reply. Buttons, page
     commands and games stay instant and local, and if the AI can't be
     reached the built-in brain answers instead.

   He talks in a speech bubble that hangs beside him: the words come out
   one at a time while his mouth moves. Show and tell: ask about something
   and he flies there, points at it, explains it, then asks a follow-up
   question. The guided tour plays by itself: he flies from item to item
   narrating, with pause/back/next. And when the visitor scrolls to a
   section and stops, he explains that section, once each ("be quiet"
   turns this off, "talk to me again" back on).

   Every visit starts with an entrance: one of eight little shows that end
   with a wave and a hello (HELLO on flags behind his broom, flying into the
   screen, out of a present, written on foggy glass, out of a magic hat, on
   a parachute, on a hello machine, on the red carpet), all eight before one
   comes back. It's over as soon as the visitor scrolls on or clicks
   something; "make an entrance" in the chat plays another one.

   He greets by the visitor's own clock ("Good morning! ☀️", "Hey there,
   night owl! 🦉") and recognises returning visitors ("Good evening —
   welcome back!") with a playful line for how long they were away or how
   often they come (never the raw count). The visit count and the time of
   the last visit stay on the visitor's device (localStorage); nothing is
   sent anywhere.

   He has a voice: soft synthesized chirps (Web Audio, no sound files),
   one per word as his bubble talks, a short burst per chat message, a
   "hi-hi!" hello and a giggle when tickled. Browsers allow sound only
   after the visitor's first click, tap or key, so until then he's
   silent; 🔊 in the chat header or his bubble, or "mute" / "unmute",
   switches it, and the choice is remembered. Listen mode (🎧, or "read
   it to me") has him read everything out loud instead, with the
   browser's own text-to-speech in a boy's voice where there is one: the
   tour waits for him to finish each stop.

   For recruiters: "I'm a recruiter" (or /recruiter) gets a one-message
   summary of role, education, experience, top skills, projects,
   availability and contact, with the résumé a tap away. "Recommend a
   project" matches the projects to what the visitor is into. Typing "/"
   lists the shortcuts (/skills, /projects, /resume, /contact, /help…).
   Eight secrets (Easter eggs) hide around the page; "secrets" counts the
   ones found. With the AI brain set up, the same Worker also keeps
   anonymous counts (topics asked about, sections viewed, features used:
   never message text, names, cookies or IDs, and nothing under Do Not
   Track); its /stats page shows them.

   Ezeekiel himself is a round head with a face on a little body, riding
   a broom: 52 expressions covering over 130 emotions, each with its own
   body movement, arm pose and particles, and his whole body changes
   colour with his mood (golden when happy, red when grumpy, blue when
   sad, pink in love…). Now and then he takes his broom out by himself:
   a loop-de-loop, a heart drawn in the sky, sweeping the floor, chasing
   a firefly… ("stay still" stops that, "fly around" brings it back).
   His eyes follow the mouse, he waves when you linger near him, blinks,
   can be dragged and thrown (and caught mid-trick), sits in the chat
   header, naps when left alone, and tells jokes, shares fun facts and
   plays games.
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
  // Claude brain: the address of your Cloudflare Worker (ai-proxy/worker.js). Empty = built-in brain only.
  const AI = Object.assign({ endpoint: '', timeout: 20000 }, BOT.ai);
  const AI_ON = /^https?:\/\/\S+$/i.test(String(AI.endpoint || '').trim());
  // Messages for you: visitors write one in the chat and it goes to the same Worker (/message), which keeps it for
  // the Inbox on its /stats page (and can email you each new one). It is never sent to Claude. messages: false turns it off.
  const MSG_ON = AI_ON && BOT.messages !== false;
  const MSG_URL = String(AI.endpoint || '').trim().replace(/\/+$/, '') + '/message';
  const MSG_MAX = 1000;                              // characters (the Worker takes no more)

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

  function groupMap() {
    const m = new Map();
    SKILLS.filter((s) => s && s.name).forEach((s) => {
      const g = s.group || 'Other';
      if (!m.has(g)) m.set(g, []);
      m.get(g).push(s);
    });
    return m;
  }
  // A few skills to mention: one from each group in turn, in the order they're listed. He never ranks them
  // (the ★ on every tile is only decoration).
  function someSkills(n) {
    const lists = Array.from(groupMap().values()), out = [];
    for (let i = 0; out.length < n && lists.some((l) => l[i]); i++) lists.forEach((l) => { if (l[i] && out.length < n) out.push(l[i]); });
    return out;
  }
  function skillSpan() {                             // "from **A** and **B** to **C** and **D**"
    const s = someSkills(4).map((x) => `**${x.name}**`);
    return s.length === 4 ? `from ${s[0]} and ${s[1]} to ${s[2]} and ${s[3]}` : `like ${joinList(s)}`;
  }
  const statFind = (re) => STATS.find((s) => re.test(s.label));
  const statText = (s) => `${s.value}${s.suffix || ''} ${String(s.label).toLowerCase()}`;

  /* ---------- Hello and goodbye: by the visitor's own clock, and whether they've been here before ---------- */
  const PARTS = ['morning', 'afternoon', 'evening', 'night'];
  function dayPart(d) {
    const h = (d || new Date()).getHours();
    if (h >= 5 && h < 12) return { key: 'morning', hello: 'Good morning', emoji: '☀️', tl: 'umaga',
      wish: "Hope your morning's off to a great start.", bye: 'Have a great day! ☀️' };
    if (h >= 12 && h < 18) return { key: 'afternoon', hello: 'Good afternoon', emoji: '🌤️', tl: h < 13 ? 'tanghali' : 'hapon',
      wish: "Hope your afternoon's going well.", bye: 'Enjoy the rest of your afternoon! 🌤️' };
    if (h >= 18 && h < 22) return { key: 'evening', hello: 'Good evening', emoji: '🌙', tl: 'gabi',
      wish: "Hope you're having a nice evening.", bye: 'Have a lovely evening! 🌙' };
    return { key: 'night', hello: 'Hey there, night owl', emoji: '🦉', tl: 'gabi', early: h < 5,
      wish: 'Up late, huh?', bye: 'Get some sleep! 😴' };
  }
  // A visit count and the time of the last visit, kept on the visitor's own device (a reload isn't a new visit)
  const VISIT_KEY = 'portfolio-chat-visits';
  const VISIT = (() => {
    const first = { back: false, n: 1, away: 0 };
    try {
      const kept = sessionStorage.getItem(VISIT_KEY);
      if (kept) return Object.assign(first, JSON.parse(kept), { same: true });      // (same: the page was only reloaded)
      const prev = JSON.parse(localStorage.getItem(VISIT_KEY) || 'null') || {};
      const now = Date.now(), n = Math.max(0, Math.floor(Number(prev.n) || 0));
      const v = { back: n > 0, n: n + 1, away: n > 0 && prev.last ? Math.max(0, now - Number(prev.last)) : 0 };
      localStorage.setItem(VISIT_KEY, JSON.stringify({ n: n + 1, last: now }));
      sessionStorage.setItem(VISIT_KEY, JSON.stringify(v));
      return v;
    } catch (e) { return first; }                                 // storage blocked (private browsing)
  })();
  addEventListener('pagehide', () => {                           // "time away" counts from when they left
    try {
      const kept = JSON.parse(localStorage.getItem(VISIT_KEY) || 'null') || {};   // another tab may have counted more
      localStorage.setItem(VISIT_KEY, JSON.stringify({ n: Math.max(VISIT.n, Number(kept.n) || 0), last: Date.now() }));
    } catch (e) { /* private mode */ }
  });
  const HOUR = 3600000;
  // "Good evening! 🌙" the first time, "Good evening — welcome back! 🌙" after that
  const helloLine = (p = dayPart()) => (VISIT.back ? `${p.hello} — welcome back! ${p.emoji}` : `${p.hello}! ${p.emoji}`);
  // Returning visitors: a playful line, never the raw count (a big number reads oddly). A quick return or a long
  // absence comes first; otherwise regulars get a "rank" that grows with their visits. The speech bubble and the
  // chat greeting don't say the same line twice in a row.
  let lastBack = '';
  function backLine() {
    if (!VISIT.back) return '';
    const away = VISIT.away, n = VISIT.n;
    const lines = away > 0 && away < 10 * 60000
      ? ['Back so soon? I barely had time to park my broom! 🧹', 'That was quick! Forget something? 😄', 'Whoa, speedy! Did you miss me already? 😄']
      : away >= 7 * 24 * HOUR
        ? ["It's been a while! I kept the fireflies glowing for you. ✨", 'Long time no see! I was starting to miss you. 🥺', "You're back! I've been practicing broom tricks. 🧹"]
        : n >= 50
          ? ['Achievement unlocked: Portfolio Legend! 🏆', 'At this point, you could give the tour yourself! 😄', "My favorite visitor! Don't tell the others. 🤫"]
          : n >= 10
            ? ["VIP guest spotted! 🎟️ Front row's all yours.", "You're officially a regular! The usual? ☕", 'You visit so much, I should name a firefly after you! ✨']
            : n >= 3
              ? ['You keep coming back. I like that! 😄', "I'm starting to think you like it here! 😄", "Oh hey, you again! I was hoping you'd drop by. ✨"]
              : away < 12 * HOUR ? ['Missed me already? 😄', "Couldn't stay away, huh? 😄"] : ['Good to see you again! 😊', 'Yay, you came back! 🎉'];
    const fresh = lines.filter((s) => s !== lastBack);
    return (lastBack = pick(fresh.length ? fresh : lines));
  }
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
      .replace(/\bfull\s*-?\s*stack\b/g, 'fullstack').replace(/\bhelp\s*-?\s*desk\b/g, 'helpdesk')
      .replace(/\bexcel(?:s|led|ling|lent)?\s+(at|in)\b/g, 'strength $1')     // "what does he excel at?" isn't MS Excel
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
    ['location', { location: 3, located: 3, based: 3, hometown: 3, live: 2, city: 2, country: 2, province: 2, address: 1, where: 1, from: 1, office: 1 },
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
    ['name', { owner: 2 }, { 'full name': 5, 'his name': 5, 'whose portfolio': 5, 'whose site': 5, 'whose website': 5, 'who made this': 5,
      'who built this': 5, 'who owns': 5, 'who created this': 5, 'who designed this': 5, 'who is the developer': 5, 'who is the owner': 5 }],
    ['site', { site: 1, website: 1, shader: 2, glsl: 2, webgl: 2, threejs: 3 },
      { 'this site': 3, 'this website': 3, 'this portfolio': 2, 'this page': 2, 'how was this': 3, 'how did you make': 3,
        'how did you build': 3, 'built with': 2, 'made with': 2, 'source code': 3, 'tech behind': 3 }],
    ['projects', { project: 3, work: 2, built: 2, made: 2, created: 2, app: 2, showcase: 2, demo: 2, portfolio: 2, build: 1, create: 1, repo: 1 },
      { 'what have you built': 4, 'what have you made': 4, 'did you build': 3, 'your work': 2 }],
    ['skills', { skill: 3, stack: 3, expertise: 3, tech: 2, technology: 2, tool: 2, proficient: 2, proficiency: 2, ability: 2, strength: 2,
      programming: 2, coding: 2, framework: 2, code: 1, library: 1, know: 1, good: 1, best: 1, favorite: 1, favourite: 1, language: 1 },
      { 'good at': 2, 'best at': 2, 'tech stack': 3 }],
    ['stats', { stat: 3, statistic: 3 }, { 'how many': 2, 'how long': 3 }],
    ['focus', { focus: 3, specialty: 3, speciality: 3, specialize: 3, specialization: 3, passion: 3, profession: 3, niche: 2, interest: 2,
      passionate: 2, goal: 2, dream: 2, aspire: 2, role: 2, learn: 2, learning: 2, developer: 2, dev: 2, programmer: 2, engineer: 2, coder: 2 },
      { 'what do you do': 4, 'what kind of developer': 4 }],
    ['about', { bio: 3, biography: 3, yourself: 3, introduce: 3, introduction: 3, about: 2, background: 2, story: 2, summary: 2, personality: 2, who: 1 },
      { 'tell me about you': 3, 'who is': 2, 'get to know': 3, 'his photo': 4, 'his picture': 4, 'his pic': 4, 'the photo': 3, 'the picture': 3,
        'profile photo': 4, 'profile picture': 4 }],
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
  // [nickname, skill]: used only when that skill is on the list (the first one that is wins), so
  // "how good is he at prompting?" finds Prompt Engineering, and "javascript" finds HTML/CSS/JS-type skills
  const SKILL_ALIASES = [
    ['js', 'JavaScript'], ['ecmascript', 'JavaScript'], ['py', 'Python'], ['sql', 'MySQL'], ['html5', 'HTML'], ['css3', 'CSS'],
    ['reactjs', 'React'], ['ux', 'UI/UX'], ['ui', 'UI/UX'], ['algo', 'Algorithms'], ['dsa', 'Algorithms'],
    ['data structures', 'Algorithms'], ['object oriented', 'OOP'],
    ['ai development', 'AI-Assisted Development'], ['ai dev', 'AI-Assisted Development'], ['ai coding', 'AI-Assisted Development'],
    ['coding with ai', 'AI-Assisted Development'], ['ai assisted coding', 'AI-Assisted Development'], ['vibe coding', 'AI-Assisted Development'],
    ['prompt', 'Prompt Engineering'], ['prompting', 'Prompt Engineering'], ['prompt engineer', 'Prompt Engineering'],
    ['ai integration', 'AI Integration & Automation'], ['automation', 'AI Integration & Automation'],
    ['automate', 'AI Integration & Automation'], ['automating', 'AI Integration & Automation'],
    ['web dev', 'Web Development'], ['web developer', 'Web Development'], ['web developing', 'Web Development'],
    ['website development', 'Web Development'], ['html', 'Web Development'], ['css', 'Web Development'],
    ['javascript', 'Web Development'], ['js', 'Web Development'], ['frontend', 'Web Development'],
    ['backend', 'Backend & API Integration'], ['api', 'Backend & API Integration'], ['api integration', 'Backend & API Integration'],
    ['rest api', 'Backend & API Integration'], ['server side', 'Backend & API Integration'],
    ['fullstack', 'AI-Assisted Full-Stack Developer'],
    ['editing', 'Basic Editing'], ['video edit', 'Basic Editing'], ['photo edit', 'Basic Editing'],
    ['it support', 'Help Desk'], ['tech support', 'Help Desk'], ['technical support', 'Help Desk'], ['service desk', 'Help Desk'],
    ['customer support', 'Help Desk'], ['customer service', 'Help Desk'],
    ['troubleshoot', 'Basic Troubleshooting'], ['troubleshooting', 'Basic Troubleshooting'], ['tech support', 'Basic Troubleshooting'],
    ['it support', 'Basic Troubleshooting'], ['computer repair', 'Basic Troubleshooting'],
    ['graphic design', 'Canva'],
    ['encoding', 'Data Entry'], ['encoder', 'Data Entry'], ['data encoding', 'Data Entry'], ['data encoder', 'Data Entry'],
    ['data input', 'Data Entry'], ['typing', 'Data Entry'], ['typist', 'Data Entry'],
    ['admin', 'Administrative Tasks'], ['administrative', 'Administrative Tasks'], ['administration', 'Administrative Tasks'],
    ['clerical', 'Administrative Tasks'], ['office work', 'Administrative Tasks'], ['office support', 'Administrative Tasks'],
    ['office tasks', 'Administrative Tasks'], ['document management', 'Administrative Tasks'], ['paperwork', 'Administrative Tasks'],
    // (not bare "office" or "word": "where's his office?" and "in a word" aren't about Microsoft Office)
    ['ms office', 'Microsoft Office'], ['office suite', 'Microsoft Office'], ['office apps', 'Microsoft Office'],
    ['office 365', 'Microsoft Office'], ['microsoft 365', 'Microsoft Office'], ['ms word', 'Microsoft Office'],
    ['microsoft word', 'Microsoft Office'], ['excel', 'Microsoft Office'], ['ms excel', 'Microsoft Office'],
    ['microsoft excel', 'Microsoft Office'], ['spreadsheet', 'Microsoft Office'], ['powerpoint', 'Microsoft Office'],
    ['ms powerpoint', 'Microsoft Office'], ['microsoft powerpoint', 'Microsoft Office']
  ];
  SKILL_ALIASES.forEach(([alias, name]) => {
    const target = SKILL_KEYS.get(keyOf(name));
    if (target !== undefined && !SKILL_KEYS.has(keyOf(alias))) SKILL_KEYS.set(keyOf(alias), target);
  });

  // Well-known tech that is NOT in your skills, so the bot can say so honestly
  const TECH = ['TypeScript', 'Node.js', 'Express.js', 'Vue', 'Angular', 'Svelte', 'Next.js', 'Django', 'Flask', 'FastAPI', 'Laravel',
    'Kotlin', 'Swift', 'Rust', 'Golang', 'C++', 'C#', '.NET', 'Ruby', 'Docker', 'Kubernetes', 'AWS', 'Azure', 'Firebase', 'Supabase',
    'MongoDB', 'PostgreSQL', 'Postgres', 'SQLite', 'Redis', 'GraphQL', 'Tailwind', 'Bootstrap', 'Sass', 'jQuery', 'Unity', 'Unreal',
    'Godot', 'Roblox', 'Blender', 'Photoshop', 'Illustrator', 'Canva', 'Flutter', 'Dart', 'React Native', 'Android', 'iOS', 'MS Excel',
    'WordPress', 'MATLAB', 'TensorFlow', 'PyTorch', 'Machine Learning', 'Arduino', 'Cybersecurity', 'Perl', 'Scala', 'Haskell', 'Lua',
    'Bash', 'PowerShell', 'Vite', 'Webpack', 'Jira', 'Java', 'Linux', 'Figma', 'PHP', 'Git', 'VS Code', 'OOP', 'Algorithms', 'UI/UX',
    'Python', 'React', 'React.js', 'MySQL', 'SQL'];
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
  // A reply: text (safe mini-markup), suggestion chips, page actions to run, and the emotion Ezeekiel shows
  // (optional: think() picks one from the kind of reply). `more` = follow-up messages, e.g. a punchline.
  // `ask` = a follow-up question he asks once he has shown you the thing: answering "yes" runs ask.yes.
  const R = (text, chips, actions, mood) => ({ text, chips: (chips || []).filter(Boolean), actions: actions || [], mood });
  function withAsk(r, text, yes, yesLabel) {
    r.ask = { text, yes };
    if (yes && yesLabel) r.chips.unshift({ label: yesLabel, reply: yes });
    return r;
  }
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
    return Object.assign(R(setup, [{ label: 'Another one 😄', reply: hJoke }, funChip(), CHIP.projects], [], 'mischief'),
      { more: [{ text: punch, mood: 'amusement' }] });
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
    return R(`**Fun fact:** ${FACTS[factAt]}`, [{ label: 'Another fact 🤓', reply: hFact }, sayChip(`A fact about ${FIRST}`, `Fun fact about ${FIRST}`), funChip()], [], 'fascination');
  }
  // Facts about the developer come only from config/profile.js — never made up
  function factsAboutOwner() {
    const out = [];
    if (LOCATION) out.push(`${FIRST} is based in **${LOCATION}**.`);
    const work = TIMELINE.find((t) => t && t.title && t.type === 'work');
    if (work) out.push(`${FIRST} worked as ${/^[aeiou]/i.test(work.title) ? 'an' : 'a'} **${work.title}**${work.place ? ` at ${work.place}` : ''}${work.year ? ` (${work.year})` : ''}.`);
    const n = SKILLS.filter((s) => s && s.name).length;
    if (n > 3) out.push(`${FIRST} works with **${plural(n, 'skill')} & tools**, ${skillSpan()}.`);
    STATS.forEach((s) => out.push(`Quick stat — **${s.value}${s.suffix || ''}** ${String(s.label).toLowerCase()}.`));
    out.push(`${FIRST} built this whole site — the 3D valley, the skills globe and me — with plain JavaScript. 🛠️`);
    return out;
  }
  let ownerFactAt = -1;
  function hOwnerFact() {
    const list = factsAboutOwner();
    ownerFactAt = ownerFactAt < 0 ? Math.floor(Math.random() * list.length) : (ownerFactAt + 1) % list.length;
    ctx.last = { kind: 'owner-fact' };
    return R(`**Fun fact about ${FIRST}:** ${list[ownerFactAt]}`, [{ label: 'Another one', reply: hOwnerFact }, CHIP.about, CHIP.projects], [], 'pride');
  }

  // Mini games. While one runs, answers that fit it are moves; anything else is answered as usual.
  let game = null;
  const gameMenuChips = () => [sayChip('🪨 Rock paper scissors', 'Play rock paper scissors'), sayChip('🔢 Guess the number', 'Play guess the number'),
    sayChip('🧠 Trivia', 'Play trivia'), sayChip('🪙 Flip a coin'), sayChip('🎲 Roll a die'), sayChip('🎱 Magic 8-ball', 'Magic 8 ball')];
  const hGames = () => R("Let's play! 🎮 Pick a game:", gameMenuChips(), [], 'excitement');
  const otherGames = () => sayChip('Other games', "Let's play a game");

  const RPS = { rock: ['🪨', 'Rock'], paper: ['📄', 'Paper'], scissors: ['✂️', 'Scissors'] };
  const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
  const rpsChips = () => [sayChip('🪨 Rock', 'rock'), sayChip('📄 Paper', 'paper'), sayChip('✂️ Scissors', 'scissors'), sayChip('Stop playing', 'stop')];
  function startRps() {
    game = { kind: 'rps', you: 0, me: 0 };
    ctx.last = { kind: 'game', start: startRps };
    return R('Rock, paper, scissors — **shoot!** Pick one 👇', rpsChips(), [], 'eagerness');
  }
  function rpsMove(raw) {
    const said = ['rock', 'paper', 'scissors'].filter((k) => ({ rock: /\b(rock|bato|stone)\b/, paper: /\b(paper|papel)\b/, scissors: /\b(scissors?|gunting)\b/ })[k].test(raw));
    if (said.length !== 1) return null;                    // "rock paper scissors" = asking for the game, not a move
    const you = said[0], mine = pick(Object.keys(RPS));
    let line, mood;
    if (you === mine) { line = "It's a **tie**! Great minds… 🤝"; mood = 'amused disbelief'; }
    else if (BEATS[you] === mine) { game.you++; line = `${RPS[you][1]} beats ${RPS[mine][1].toLowerCase()} — **you win** this round! 😮`; mood = 'astonishment'; }
    else { game.me++; line = `${RPS[mine][1]} beats ${RPS[you][1].toLowerCase()} — **I win!** 😎`; mood = 'cheekiness'; }
    return R(`I picked ${RPS[mine][0]} **${RPS[mine][1]}**… ${line}\nScore: you **${game.you}** – me **${game.me}**`, rpsChips(), [], mood);
  }

  const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
    'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
  const giveUpChip = () => sayChip('Give up', 'I give up');
  function startGuess() {
    game = { kind: 'guess', n: 1 + Math.floor(Math.random() * 20), tries: 0 };
    ctx.last = { kind: 'game', start: startGuess };
    return R("I'm thinking of a number from **1 to 20**… 🤔 Take a guess!", [giveUpChip()], [], 'mischief');
  }
  function guessMove(raw) {
    if (/\b(give up|i give up|tell me|reveal|what is it|what was it|i quit)\b/.test(raw)) {
      const n = game.n;
      game = null;
      return R(`It was **${n}**! 😄 Want to try again?`, [sayChip('Play again', 'Play guess the number'), otherGames()], [], 'cheekiness');
    }
    const digits = raw.match(/\b(\d{1,3})\b/);
    const word = raw.split(' ').length <= 3 ? raw.split(' ').map((w) => NUMBER_WORDS.indexOf(w)).find((i) => i >= 0) : undefined;
    const g = digits ? Number(digits[1]) : word;
    if (g === undefined) return null;                      // not a guess: answer it normally
    if (g < 1 || g > 20) return R('Between **1 and 20**, please! 🙂', [giveUpChip()], [], 'confusion');
    game.tries++;
    if (g === game.n) {
      const t = game.tries;
      game = null;
      return R(`🎉 **Yes — it was ${g}!** You got it in **${t} ${t === 1 ? 'try' : 'tries'}**${t <= 3 ? '. Are you a mind reader?! 🤯' : '.'}`,
        [sayChip('Play again', 'Play guess the number'), otherGames(), CHIP.projects], [], 'elation');
    }
    const close = Math.abs(g - game.n) <= 2;
    return R(`${g < game.n ? 'Higher! ⬆️' : 'Lower! ⬇️'}${close ? " You're so close! 🔥" : ''}`, [giveUpChip()], [], close ? 'anticipation' : 'curiosity');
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
    return R(`Trivia time! 🧠 Five quick questions.\n${triviaAsk()}`, triviaChips(), [], 'enthusiasm');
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
    if (game.i < game.qs.length) return R(`${verdict}\n${triviaAsk()}`, triviaChips(), [], right ? 'delight' : 'sympathy');
    const s = game.score, n = game.qs.length;
    game = null;
    return R(`${verdict}\nThat's the quiz! You scored **${s}/${n}** ${s === n ? '🏆 Perfect!' : s >= 3 ? '🎉' : '— good try! 💪'}`,
      [sayChip('Play again', 'Play trivia'), otherGames(), CHIP.projects], [], s === n ? 'triumph' : s >= 3 ? 'excitement' : 'encouragement');
  }

  const EIGHT_BALL = ['It is certain. ✨', 'Without a doubt. 😎', 'Yes — definitely! 👍', 'Most likely. 🙂', 'Signs point to yes. 👉', 'Outlook good. 🌤️',
    'Reply hazy… try again. 🌫️', 'Ask again later. ⏳', 'Better not tell you now. 🤐', 'Cannot predict now. 🔮', "Don't count on it. 🙅", 'Very doubtful. 🤨'];
  function start8Ball(q) {
    game = { kind: '8ball' };
    ctx.last = { kind: 'game', start: start8Ball };
    const asked = q && q.raw ? q.raw.replace(/^.*?\b(?:8 ?ball|eight ball|magic ball)\b\s*/, '') : '';   // "magic 8 ball, will I pass?" → shake it now
    return (asked && eightBallMove(asked, asked)) || R('🎱 Ask me any **yes-or-no** question…', [], [], 'mock seriousness');
  }
  function eightBallMove(raw, text) {
    if (!/\?\s*$/.test(String(text)) && !/^(will|should|shall|is|am|are|was|do|does|did|can|could|would|may|might|have|has)\b/.test(raw)) return null;
    game = null;                                           // one answer per shake: later questions are answered normally
    const i = Math.floor(Math.random() * EIGHT_BALL.length);   // yes … maybe … no: his face follows the answer
    return R(`🎱 (shake, shake…) **${EIGHT_BALL[i]}**`, [sayChip('Ask another 🎱', 'Magic 8 ball'), otherGames()], [], i < 6 ? 'excitement' : i < 10 ? 'mock seriousness' : 'awkwardness');
  }
  // Said something that isn't a move (and isn't anything else either): remind them what we're playing
  function gameHint() {
    if (!game) return null;
    const stop = sayChip('Stop playing', 'stop');
    if (game.kind === 'rps') return R('We\'re mid-game! Pick **rock**, **paper** or **scissors** 👇 (or say “stop”)', rpsChips(), [], 'patience');
    if (game.kind === 'guess') return R('Still guessing! Pick a number from **1 to 20** 🔢 (or say “give up”)', [giveUpChip(), stop], [], 'patience');
    if (game.kind === 'trivia') return R(`Answer with **A**, **B** or **C** 👇\n${triviaAsk()}`, triviaChips(), [], 'patience');
    if (game.kind === '8ball') return R('🎱 Ask me a **yes-or-no** question — like “Will it rain tomorrow?”', [stop], [], 'patience');
    return null;
  }

  function hCoin() {
    ctx.last = { kind: 'game', start: hCoin };
    return R(`🪙 Flipping… **${pick(['Heads', 'Tails'])}!**`, [sayChip('Flip again', 'Flip a coin'), sayChip('🎲 Roll a die'), otherGames()], [], 'anticipation');
  }
  function hDice(raw) {
    const two = /\b(2|two|pair of)\b/.test(raw);
    const roll = () => 1 + Math.floor(Math.random() * 6);
    const a = roll(), b = roll();
    ctx.last = { kind: 'game', start: () => hDice(raw) };
    return R(two ? `🎲🎲 You rolled **${a}** and **${b}** — that's **${a + b}**!` : `🎲 You rolled a **${a}**!`,
      [sayChip('Roll again', two ? 'Roll two dice' : 'Roll a die'), sayChip('🪙 Flip a coin'), otherGames()], [], a === 6 || (two && a === b) ? 'elation' : 'happiness');
  }

  const STOP_GAME = /^(stop|quit|exit|end|enough|cancel|no more|stop playing|end game|end the game|quit game|stop the game|i m done|im done|i am done|done)( please| thanks| thank you| po)?$/;
  function gameTurn(raw, text) {
    if (STOP_GAME.test(raw)) {
      const g = game;
      game = null;
      const extra = g.kind === 'rps' ? ` Final score: you **${g.you}** – me **${g.me}**.` : g.kind === 'guess' ? ` (It was **${g.n}**, by the way!)`
        : g.kind === 'trivia' && g.i ? ` You got **${g.score}/${g.i}** right.` : '';
      return R(`Game over! 🏁${extra} What next?`, [otherGames(), CHIP.projects, CHIP.skills, CHIP.contact], [], 'contentment');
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
  // "dance": one of his dances (the one they named, if they named one: "dance the robot"), with a beat
  const DANCE_IN = [[/\brobot/, 'robot'], [/\bfloss/, 'floss'], [/\bdab/, 'dab'], [/\bmoon ?walk/, 'moonwalk'], [/\bshuffl/, 'shuffle'], [/\bdisco\b/, 'disco'],
    [/\bsprinkler/, 'sprinkler'], [/\brunning man\b/, 'running-man'], [/\b(head ?spin|break ?danc)/, 'headspin'], [/\bwave\b/, 'wave-dance'], [/\bhype/, 'hype'],
    [/\b(vibe|vibing|chill)/, 'vibe']];
  function hDance(raw) {
    if (reduceMotion) return R(pick(['💃 Watch this!', '🕺 Let me show you my moves!', '🎶 Dance break!']), [sayChip('🎤 Sing!', 'Sing a song'), funChip()], [EZ('dance')], 'excitement');
    const named = raw && DANCE_IN.find(([re]) => re.test(raw));
    return hTrick(named ? named[1] : pick(KINDS.dance.filter((n) => n !== anticLast)));
  }
  const hMeme = () => hTrick(reduceMotion ? '' : pick(KINDS.meme.filter((n) => n !== anticLast)));
  // "play with the website": something with the page that's on screen now (a party, if nothing is)
  function hPagePlay() {
    if (reduceMotion) return hTrick();
    const can = KINDS.page.filter((n) => n !== anticLast && canDo(n));
    return hTrick(can.length ? pick(can) : 'page-party');
  }
  // "shake the buttons", "make the logo bounce", "hide his name": something on the page, and what he should do to it
  const POKE_VERB = { spin: 'spin', twirl: 'spin', rotate: 'spin', whirl: 'spin', flip: 'flip', bounce: 'bounce', boop: 'bounce', hop: 'bounce',
    shake: 'shake', rattle: 'shake', vibrate: 'shake', wobble: 'wobble', wiggle: 'wobble', jiggle: 'wobble', grow: 'grow', enlarge: 'grow',
    embiggen: 'grow', inflate: 'grow', shrink: 'shrink', hide: 'hide', vanish: 'hide', tilt: 'tilt', tip: 'tilt', jump: 'jump',
    throw: 'throw', toss: 'throw', hurl: 'throw', chuck: 'throw', fling: 'throw', yeet: 'throw', drop: 'throw', drag: 'drag', pull: 'drag', tug: 'drag',
    tow: 'drag', haul: 'drag', move: 'drag', take: 'take', grab: 'take', steal: 'take', carry: 'take', snatch: 'take', kidnap: 'take',
    borrow: 'take', bring: 'take' };
  const POKE_MAKE = Object.assign({ bigger: 'grow', larger: 'grow', huge: 'grow', smaller: 'shrink', tiny: 'shrink', disappear: 'hide', invisible: 'hide',
    dance: 'wobble', fly: 'throw' }, POKE_VERB);
  const POKE_WORD = { photo: 'photo', photos: 'photo', picture: 'photo', pictures: 'photo', pic: 'photo', pics: 'photo', image: 'photo', portrait: 'photo', selfie: 'photo', laptop: 'laptop',
    computer: 'laptop', notebook: 'laptop', globe: 'globe', sphere: 'globe', logo: 'logo', menu: 'menu', navigation: 'menu', navbar: 'menu',
    socials: 'socials', icons: 'socials', icon: 'socials', button: 'buttons', buttons: 'buttons', card: 'cards', cards: 'cards', boxes: 'cards', headings: 'headings',
    titles: 'headings', title: 'title', heading: 'title', headline: 'title', badge: 'badge', stats: 'stats', statistics: 'stats', numbers: 'stats',
    counters: 'stats', name: 'name', names: 'name', letters: 'name', letter: 'name' };
  const POKE_SKIP = new Set(['the', 'his', 'her', 'their', 'all', 'of', 'those', 'these', 'that', 'this', 'a', 'an', 's', 'profile', 'around', 'top', 'at',
    'on', 'social', 'media', 'links', 'link', 'nav', 'bar', 'it', 'little', 'bit', 'big', 'skills', 'skill', 'section', 'page', 'website', 'site', 'hero',
    'main', 'whole', 'every', 'each', 'one', 'some', '3d', 'floating', 'spinning', 'my', 'parts', 'part', 'pieces', 'piece', 'and', 'with', 'you', 'him', 'away',
    'up', 'down', 'across', 'over', 'out', 'off', 'in', 'from', 'to', 'home', 'screen', 'there', 'here', 'air', 'few', 'couple']);
  function pokeAsk(raw) {
    const w = raw.replace(FUN_PRE, '').replace(FUN_POST, '').trim().split(' ');
    if (w.length < 2 || w.length > 10) return null;
    if (/^(pull|bring|take) (up|me|us)\b|^(move|bring|take|pull|drop)( me| us)? (to|down to|over to|back to)\b|^bring (back|it)\b/.test(w.join(' '))) return null;      // ("bring up the projects": that's a place to go)
    let fx = POKE_VERB[w[0]], rest = w.slice(1);
    if (!fx && w[0] === 'make' && w.length >= 3) { fx = POKE_MAKE[w[w.length - 1]]; rest = w.slice(1, -1); }   // "make the logo bounce"
    if (!fx) return null;
    let thing = '';
    for (const x of rest) {                          // (the last thing named wins: "shake Jhoncarlo's photo" is the photo)
      const t = POKE_WORD[x] || (OWNER.has(x) ? 'name' : '');
      if (t) thing = t;
      else if (!POKE_SKIP.has(x)) return null;       // something else in there: not a poke
    }
    if (fx === 'take' && thing === 'photo' && /\b(a|an|another|some) (\w+ )?(photos?|pictures?|pics?|images?|selfie)\b/.test(raw)) return null;       // ("take a picture": with a camera)
    return thing ? { fx, thing } : null;
  }
  const THING_LABEL = { name: `${FIRST}'s name`, title: 'the title', headings: 'the headings', photo: `${FIRST}'s photo`, laptop: 'the laptop',
    globe: 'the skills globe', logo: 'the logo', menu: 'the menu', socials: 'the social links', buttons: 'the buttons', cards: 'the cards',
    badge: 'the badge', stats: 'the stats' };
  const POKE_SAY = { spin: (t) => `Spinning ${t}! 🌀`, flip: (t) => `Flipping ${t}! 🔄`, bounce: (t) => `Bouncing ${t}! 🏀`,
    shake: (t) => `Giving ${t} a good shake! 📳`, wobble: (t) => `Making ${t} wobble! 🍮`, grow: (t) => `Making ${t} bigger! 🔍`,
    shrink: (t) => `Shrinking ${t}! 🤏`, hide: (t) => `Now you see ${t}… now you don't! 🙈`, tilt: (t) => `Tilting ${t}! 📐`, jump: (t) => `Making ${t} jump! 🦘`,
    throw: (t) => `Heads up, I'm throwing ${t}! 🤾`, drag: (t) => `Heave-ho! Dragging ${t} away! 💪`, take: (t) => `Ooh, ${t}! Finders keepers. 😏` };
  const POKE_DID = { spin: 'Spinning', flip: 'Flipping', bounce: 'Bouncing', shake: 'Shaking', wobble: 'Wobbling', grow: 'Growing', shrink: 'Shrinking',
    hide: 'Hiding', tilt: 'Tilting', jump: 'Bouncing', throw: 'Throwing', drag: 'Dragging', take: 'Borrowing' };
  function hPoke(p) {
    if (reduceMotion) return hTrick();
    const { fx, thing } = p, spinny = fx === 'spin' || fx === 'flip', handy = HANDY.includes(fx);
    // (the ones with a trick of their own)
    if (spinny && thing === 'name') return hTrick('spin-name');
    if (spinny && thing === 'title') return hTrick('spin-title');
    if (spinny && thing === 'cards') return hTrick('flip-cards');
    if (spinny && thing === 'photo') return hTrick('spin-photo');
    if (fx === 'bounce' && thing === 'socials') return hTrick('bounce-socials');
    if (thing === 'laptop' && fx === 'hide') return hTrick('hide-laptop');
    if (thing === 'laptop' && fx !== 'shake' && fx !== 'wobble' && !handy) return hLaptop();
    if (thing === 'globe' && spinny) return hGlobe();
    const there = thing === 'laptop' ? !!window.PortfolioScene : POKE_EL[thing]().some(visibleEl);
    if (!there) return R(`Hmm, I can't find ${THING_LABEL[thing]} on this page. 🤔`, [sayChip('Play with the page 🎮', 'Play with the page'), CHIP.projects], [], 'confusion');
    const idea = pick([['Hide in the laptop 💻', 'Hide in the laptop'], [`Judge ${FIRST}'s photo 🔍`, `Judge ${FIRST}'s photo`], ['Prank the name 😜', 'Prank the name'],
      ['Throw the letters 🤾', 'Throw the letters'], ['Drag the title 💪', 'Drag the title'], ['Take the logo 😏', 'Take the logo with you'], [`Paint ${FIRST}'s photo 🎨`, `Paint ${FIRST}'s photo`]]
      .filter(([, say]) => !say.toLowerCase().startsWith(fx)));
    return Object.assign(R(POKE_SAY[fx](THING_LABEL[thing]), [{ label: 'Again! 🔁', reply: () => hPoke(p) }, sayChip(idea[0], idea[1]), sayChip('Stay still', 'Stay still')],
      [EZ('poke', { fx, thing })], 'mischief'), { staged: true });
  }
  const hFlip = () => R(pick(['Hup! 🤸', 'Watch this — backflip! 🤸', 'Wheee! 🌀']), [{ label: 'Again!', reply: hFlip }, sayChip('Dance!', 'Dance'), CHIP.projects], [EZ('flip')], 'whimsy');
  const hJump = () => R(pick(['Boing! 🐸', 'Hop hop! 🐰']), [{ label: 'Higher!', reply: hJump }, sayChip('Dance!', 'Dance')], [EZ('jump')], 'delight');
  const hComeHere = () => R(pick(['Coming! 🏃', "I'm right here! 👋"]), mainChips(), [EZ('home')], 'happiness');
  const hHide = () => R(`Okay, I'll hide… 🙈 I'll be peeking from the side — ${tap} me when you need me!`, [], [{ do: 'close' }, EZ('peek')], 'mischief');
  const hSleep = () => R(pick(['Yaaawn… 😴 Wake me if you need anything.', 'Nap time! 😴 Zzz…']), [sayChip('Wake up!', 'Wake up')], [EZ('sleep')], 'sleepy');

  // Tricks: broom stunts, dances, memes, walking and running, playing with the page. He goes off and does one (on
  // phones the chat folds away so you can watch). `staged`: the trick itself is the answer, so it isn't repeated in
  // his speech bubble (that would call him straight back).
  const TRICK_LINES = { loop: 'Loop-de-loop, coming up! 🎢', zoom: 'Zoom zoom! 💨', sweep: 'Time to tidy up! 🧹', heart: 'Watch the sky! 💚',
    spin: 'Round and round… 🌀', sneeze: 'Ah… ah… 🤧', firefly: 'Ooh — a firefly! ✨', surf: "Surf's up! 🏄", hello: 'Hiii! 👋', peekaboo: 'Now you see me… 🙈',
    'barrel-roll': 'Do a barrel roll! 🌀', 'figure-eight': 'One figure eight, coming up! ♾️', zigzag: 'Zig… zag! ⚡', dvd: 'Screensaver mode… will I hit the corner? 📀',
    orbit: 'Entering orbit! 🪐', teleport: 'Teleporting in 3… 2… ⚡', rocket: 'Countdown started! 🚀', yoyo: 'Yo-yo time! 🪀', tornado: 'Tornado mode! 🌪️', bounce: 'Boing boing! 🏀',
    walk: 'Off for a little stroll! 🚶', run: 'Watch me run! 🏃💨',
    robot: 'Activating robot mode… 🤖', floss: 'Time to floss! 🕺', dab: 'Dab incoming! 😎', moonwalk: 'Smooth moves, coming up… 🌙', shuffle: 'Shuffle time! 👟',
    disco: 'Disco fever! 🪩', sprinkler: 'The sprinkler — a classic! 💦', 'running-man': 'Running man, go! 🏃', headspin: 'Headspin! Hold my broom… 🌀',
    'wave-dance': 'Riding the wave! 🌊', hype: "LET'S GOOO! 🔥", vibe: 'Just gonna vibe for a bit… 🎧',
    'deal-with-it': 'Deal with it. 😎', 'big-brain': 'Big brain time! 🧠', stonks: 'Stonks! 📈', loading: 'Loading… please wait ⏳',
    'works-on-my-machine': 'Well… it works on my machine. 🤷', 'error-404': 'Uh oh… ⚠️', sheesh: 'SHEEEESH 🥶', bruh: 'bruh. 😐', npc: 'Entering NPC mode… 🎮',
    'vibe-check': 'Vibe check incoming! 🔍', 'touch-grass': 'Okay, okay — going to touch grass. 🌱', 'floor-is-lava': 'Uh oh… the floor is lava! 🔥',
    speedrun: 'Any% speedrun, starting now! ⏱️', hacker: "I'm going in… 💻", 'mic-drop': 'Mic check… 🎤', 'let-him-cook': 'Let him cook! 🧑‍🍳',
    'caught-4k': '*sneaks around* 🤫', sus: 'Hmm… something is sus. 🤨', 'ctrl-z': 'Watch this… and undo! ⏪', 'main-character': 'Main character moment! ✨',
    'spin-name': `Spinning the letters of ${FULL}! 🔤`, 'spin-title': 'Spinning the title! 🔤', 'spin-laptop': 'Off to give the laptop a spin! 💻',
    'spin-globe': 'Off to spin the skills globe! 🌐', 'flip-cards': 'Card flip time! 🃏', 'bounce-socials': 'Boop boop boop! 🎵', 'page-party': 'PAGE PARTY! 🎉',
    'prank-name': `Hehe… let me borrow a letter from ${FIRST}'s name. 😜`, 'hide-laptop': 'Hide and seek: I call the laptop! 💻🙈',
    'judge-photo': `Let me take a closer look at ${FIRST}'s photo… 🔍`, 'spin-photo': `Spinning ${FIRST}'s photo! 📸`, poke: 'Let me play with something on the page… 👆',
    'paint-photo': `Beret on, brush ready… hold still, ${FIRST}! 🎨`, code: 'Coding mode: on. Watch me write something! 💻', doodle: 'Let me draw you something… ✏️✨',
    throw: 'Hehe… what can I throw? 🤾', drag: "Let's move some furniture! 💪", take: "Ooh, what's this? I'm taking it with me. 😏",
    juggle: 'Ladies and gentlemen… 🤹', bubbles: 'Bubble time! 🧼', coffee: 'Coffee break! ☕',
    'hello-flags': 'Look up, I wrote you something! 🎏', 'hello-bonk': 'Watch this landing… 💨', 'hello-gift': 'I got you something! 🎁', 'hello-fog': 'Let me write you something… ✍️',
    'hello-magic': 'Nothing up my sleeves… 🪄', 'hello-drop': 'Look up! 🪂', 'hello-slot': "Let's see what you get… 🎰", 'hello-carpet': 'Make way, make way! 📸' };
  // Asked for by name: "do the robot", "moonwalk!", "can you walk?", "the floor is lava", "spin his name", "flip the cards"
  const FUN_SAY = {
    'barrel-roll': 'barrel roll', 'figure-eight': 'figure eight|figure 8|infinity|infinity sign', zigzag: 'zigzag|zig zag',
    dvd: 'dvd|dvd logo|dvd screensaver|screensaver|screensaver mode|bounce like a dvd logo|hit the corner', orbit: 'orbit|orbit me|orbit around me|circle me|circle around me|fly around me',
    teleport: 'teleport|teleportation', rocket: 'rocket|blast off|liftoff|lift off|launch|to the moon|countdown', yoyo: 'yoyo|yo yo', tornado: 'tornado|twister|spiral',
    bounce: 'bounce|bounce around|bouncy ball|bounce like a ball',
    walk: 'walk|walking|walk around|go for a walk|take a walk|stroll|go for a stroll|take a stroll|use your legs|stretch your legs|walk on your feet',
    run: 'run|running|run around|go for a run|sprint|jog|jogging|race|run fast|run really fast',
    robot: 'robot|robot dance|robot mode|beep boop', floss: 'floss|flossing', dab: 'dab|dabbing|dab on them|dab on em', moonwalk: 'moonwalk|moon walk|moonwalking',
    shuffle: 'shuffle|shuffling|cutting shapes', disco: 'disco|disco dance', sprinkler: 'sprinkler', 'running-man': 'running man',
    headspin: 'headspin|head spin|breakdance|break dance|breakdancing', 'wave-dance': 'wave dance|the wave', hype: 'hype|hype dance|hype up|get hype|get hyped',
    vibe: 'vibe|vibing|just vibe|vibe out',
    'deal-with-it': 'deal with it|sunglasses|put on your sunglasses|put on sunglasses|shades|put on your shades|cool glasses',
    'big-brain': 'big brain|galaxy brain|big brain time|think hard|think really hard', stonks: 'stonks|stonk', loading: 'loading|loading bar|buffering',
    'works-on-my-machine': 'works on my machine|it works on my machine', 'error-404': 'error 404|404|404 error|glitch|blue screen', sheesh: 'sheesh',
    bruh: 'bruh|bruh moment', npc: 'npc|npc mode|act like an npc|be an npc', 'vibe-check': 'vibe check', 'touch-grass': 'touch grass|go touch grass',
    'floor-is-lava': 'floor is lava|the floor is lava|lava', speedrun: 'speedrun|speed run|speedrunning|any percent',
    hacker: 'hack|hacker|hacking|hacker mode|hack the mainframe|hack the website|hack this|hack the site', 'mic-drop': 'mic drop|drop the mic',
    'let-him-cook': 'let him cook|let me cook|cook|cooking', 'caught-4k': 'caught in 4k|caught in 4 k', sus: 'sus|kinda sus|that s sus|thats sus|among us|amogus',
    'ctrl-z': 'ctrl z|control z|undo', 'main-character': 'main character|main character energy|spotlight',
    'page-party': 'page party|website party|site party|make the page dance|make the website dance|make everything dance|party on the page|throw a party|throw a page party',
    'prank-name': 'prank|a prank|do a prank|pull a prank|play a prank|prank the name|prank his name|prank him|prank the website|prank the page|steal a letter|' +
      'steal a letter from his name|swap a letter|mess with the name|mess with his name|mess up the name|mess up his name|change a letter',
    'hide-laptop': 'hide in the laptop|hide inside the laptop|go in the laptop|go inside the laptop|get in the laptop|get inside the laptop|jump in the laptop|' +
      'jump into the laptop|fly into the laptop|hide in the computer|hide behind the laptop|laptop hide and seek|hide and seek in the laptop',
    'judge-photo': 'judge the photo|judge his photo|judge the picture|judge his picture|judge his pic|rate the photo|rate his photo|rate the picture|' +
      'rate his picture|rate his looks|roast the photo|roast his photo|roast his picture|is he handsome|is he cute|is he good looking|is he pogi|' +
      'is he gwapo|how does he look|what do you think of the photo|what do you think of his photo|what do you think of his picture',
    'spin-photo': 'spin the photo|spin his photo|spin the picture|spin his picture|spin the pic|spin his pic|flip the photo|flip his photo|' +
      'flip the picture|rotate the photo|rotate his photo|twirl the photo',
    throw: 'throw something|throw things|throw stuff|throw something around|throw things around|throw stuff around|throw it|toss something|yeet something',
    drag: 'drag something|drag things|drag stuff|drag something around|drag things around|pull something|move something|move things|move things around|move something around',
    take: 'take something|take something with you|take anything|grab something|carry something|carry something around|borrow something|steal something|snatch something',
    juggle: 'juggle|juggling|juggle something|juggle balls|juggle some balls|juggle three balls', bubbles: 'blow bubbles|blow a bubble|blow some bubbles|bubbles|soap bubbles|make bubbles',
    coffee: 'drink coffee|drink some coffee|drink a coffee|have coffee|have a coffee|have some coffee|coffee break|take a coffee break|sip coffee|sip some coffee|get some coffee',
    'hello-flags': 'flags|little flags|banner|fly a banner|fly with a banner|pull a banner|write in the sky|sky banner',
    'hello-bonk': 'bonk|bonk into the screen|fly into the screen|fly into the glass|crash into the screen|bump into the screen|hit the screen|fly at the screen|fly at me',
    'hello-gift': 'gift|present|a gift|a present|open a gift|open a present|open the gift|open the present|jump out of a box|jump out of a gift|jump out of a present|hide in a box|surprise me|surprise us|jack in the box',
    'hello-fog': 'fog|fog up the screen|fog up the glass|write on the glass|write on the screen|write on the window|breathe on the glass|breathe on the screen',
    'hello-magic': 'magic|do magic|do some magic|show me magic|show me some magic|magic show|magic hat|magician|be a magician|abracadabra|hocus pocus|rabbit out of a hat|pull a rabbit out of a hat|pull a rabbit out of your hat',
    'hello-drop': 'parachute|parachuting|skydive|skydiving|use a parachute|jump with a parachute|open your parachute',
    'hello-slot': 'slot machine|hello machine|jackpot|hello in every language|hello in all languages|hello in other languages|say hello in every language|say hello in all languages|say hello in other languages|' +
      'say hello in different languages|say hi in every language|say hi in other languages|say hi in different languages|say hello in my language|say hi in my language',
    'hello-carpet': 'red carpet|roll out the red carpet|walk the red carpet|vip|vip treatment|paparazzi|superstar|be a star|be famous',
    '*hello': 'entrance|make an entrance|make your entrance|big entrance|grand entrance|greet me|greet us|say hello|say hello to me|say hi to me|say hi again|say hello again|greet me again|another hello|another entrance|' +
      'one more hello|welcome me|batiin mo ako|mag hello ka|mag hello ka naman|mag hi ka|bumati ka',
    '*meme': 'meme|memes|meme mode|random meme|funny meme|meme trick|something funny|be funny',
    '*page': 'play with the website|play with the page|play with the site|play with my website|play with the portfolio|interact with the website|interact with the page|mess with the website|mess with the page|play with something|play around with the website'
  };
  const FUN_PRE = /^(?:(?:can|could|would|will) (?:you|u) |please |pls |now |ok |okay |hey |yo |let s |lets |let us |i want to see (?:you )?|i wanna see (?:you )?|show me (?:you )?|show us )*(?:do |try |perform |give me |go |start |play )?(?:a |an |the |another |some |your |ur |one more |a cool |a funny |that |this )?/;
  const FUN_POST = /(?: (?:for me|for us|please|pls|bro|po|again|now|real quick|quickly|ezeekiel|ezekiel|zeke|dance|meme|trick|move|moves|mode))+$/;
  let FUN_INDEX = null, NAME_RE = null, NAME_OWNER = null, LOOKS_RE = null;   // (built on first use)
  function funName(raw) {
    if (!FUN_INDEX) {
      FUN_INDEX = new Map();
      Object.keys(FUN_SAY).forEach((k) => FUN_SAY[k].split('|').forEach((p) => FUN_INDEX.set(normalize(p), k)));
      const owner = uniq(normalize(FULL).split(' ').filter((w) => w.length > 2));     // "spin jhoncarlo", "flip agripa"
      NAME_RE = new RegExp('\\b(name|names|letters?' + owner.map((w) => '|' + reEsc(w)).join('') + ')\\b');
      const who = owner.map(reEsc).join('|') || 'him';
      NAME_OWNER = new RegExp(`\\b(${who})\\b`);
      // "is he handsome?", "he's so cute", "is Jhoncarlo good looking?", "gwapo ba siya?", "ang pogi ni Jhoncarlo"
      const looks = '(handsome|cute|good looking|gwapo|guwapo|pogi|poge|attractive)', him = `(he|him|siya|sya|${who})`;
      LOOKS_RE = new RegExp(`\\b(is|isn t|isnt) ${him}\\b.*\\b${looks}\\b|\\b${him} (is |s )?(so |very |really |super |ang )?${looks}\\b|` +
        `\\b${looks}( ba)? (si |ni )?${him}\\b|\\b${looks}\\b.*\\b(photo|picture|pic)\\b`);
    }
    const s = raw.replace(FUN_PRE, '').trim();
    const hit = FUN_INDEX.get(raw) || FUN_INDEX.get(s) || FUN_INDEX.get(s.replace(FUN_POST, '').replace(FUN_PRE, '').trim());
    if (hit) return hit;
    if (/^she+sh+$/.test(s) || /^bru+h+$/.test(s)) return /^s/.test(s) ? 'sheesh' : 'bruh';
    const short = raw.split(' ').length <= 10;      // (a longer sentence is a question, not a trick: Claude takes it)
    const photo = /\b(photo|photos|picture|pic|pics|image|portrait|selfie|profile (picture|photo|pic))\b/.test(raw);
    const mine = /\b(i|me|my|ako|ko)\b/.test(raw);   // (their own photo or looks: he can't see those)
    // the photo: "rate his picture", "is Jhoncarlo handsome?", "gwapo ba siya?"
    if (short && !mine && (photo || /\blooks\b/.test(raw)) && /\b(judge|rate|roast|review|critique)\b/.test(raw)) return 'judge-photo';
    if (short && !mine && LOOKS_RE.test(raw)) return 'judge-photo';
    // "prank his name", "steal a letter", "hide in the laptop"
    if (short && (/\bprank\b/.test(raw) || (/\b(steal|swap|borrow|scramble|switch|replace|remove|change|mess with|mess up)\b/.test(raw) &&
      (/\bletters?\b/.test(raw) || /\bhis name\b/.test(raw) || NAME_OWNER.test(raw))))) return 'prank-name';
    if (short && /\b(hide|go|get|jump|climb|crawl|fly|sneak|dive)( back)? (in|into|inside|behind) (the |that |this |his |jhoncarlo s )?(3d )?(laptop|computer|notebook)\b/.test(raw)) return 'hide-laptop';
    // playing with the page: "spin his name", "flip the letters", "turn the title", "flip the cards", "bounce the icons"
    if (/\b(spin|twirl|flip|rotate|turn|roll|wave|animate|move|play with|mess with)\b/.test(raw)) {
      if (photo && short) return 'spin-photo';
      if (/\b(title|heading|headline|header)\b/.test(raw)) return 'spin-title';
      if (/\bcards?\b/.test(raw)) return 'flip-cards';
      if (NAME_RE.test(raw) && !/\b(your|ur) name\b/.test(raw)) return 'spin-name';
    }
    if (/\b(bounce|boop|tap|hop on|jump on|play with)\b.*\b(socials?|social (icons|links|media)|icons|links)\b/.test(raw)) return 'bounce-socials';
    return '';
  }
  /* "paint his photo in pop art", "draw a moustache on the picture", "sketch the diploma", "draw me a cat", "write some code",
     "turn off gravity": one of the tricks he makes things in, and how they'd like it → { name, want }. Anything he has no lines for
     ("draw a dragon"), a question ("who painted this?") or real programming help ("write code that sorts a list") isn't his: null. */
  const ART_STYLE = [[/\b(oils?|van gogh|classic|classical|renaissance|old master)\b/, 'oil'], [/\b(pop ?art|pop|warhol|comics?)\b/, 'pop'], [/\b(pencils?|sketch|charcoal|graphite)\b/, 'sketch'],
    [/\b(neon|glow|glowing|cyberpunk|synthwave)\b/, 'neon'], [/\b(pixels?|pixel ?art|pixelated|8 ?bit|16 ?bit|retro)\b/, 'pixel'], [/\b(low ?poly|poly|polygons?|geometric|triangles?)\b/, 'poly']];
  const ART_STYLE_NAME = { oil: 'oil painting', pop: 'pop art portrait', sketch: 'pencil sketch', neon: 'neon portrait', pixel: 'pixel portrait', poly: 'low-poly portrait' };
  const ART_DOODLE = [[/\bcrowns?\b/, 'crown'], [/\b(sun ?glasses|shades|glasses)\b/, 'shades'], [/\b(mou?staches?|beard)\b/, 'moustache'], [/\b(party ?hat|birthday hat|hat)\b/, 'party-hat'],
    [/\b(head ?phones?|headset)\b/, 'headphones'], [/\b(halo|angel)\b/, 'halo'], [/\bhearts?\b/, 'hearts'], [/\bstars?\b/, 'stars'], [/\ba ?plus\b|\bgrade\b/, 'aplus']];
  const ART_AIR = [[/\b(cats?|kitty|kitten)\b/, 'cat'], [/\bstars?\b/, 'star'], [/\b(rockets?|spaceship)\b/, 'rocket'], [/\bbutterfl(y|ies)\b/, 'butterfly'], [/\b(smileys?|smile|smiley face|happy face)\b/, 'smiley'], [/\bhearts?\b/, 'heart']];
  const ART_PROG = [[/\b(gravity|floats?|floating|weightless)\b/, 'gravity'], [/\bhello,? world\b/, 'hello'], [/\b(light|white) (mode|theme)\b|\btheme\b/, 'theme'], [/\b(party|confetti)\b/, 'party'],
    [/\b(dance|dances|dancing)\b/, 'dance'], [/\b(flips?|flipping|cards?)\b/, 'flip']];
  const firstOf = (list, raw) => { const hit = list.find(([re]) => re.test(raw)); return hit ? hit[1] : ''; };
  const ART_ASKING = /^(do (?:you|u|they|we|i|he|she)|did|does|who|whose|what|whats|which|how|why|when|where|is|are|was|were|has|have|tell)\b/;
  const ART_SMALL = new Set(['me', 'us', 'for', 'something', 'anything', 'a', 'an', 'the', 'some', 'one', 'picture', 'drawing', 'painting', 'doodle', 'art', 'masterpiece', 'nice', 'cute', 'cool',
    'funny', 'pretty', 'beautiful', 'little', 'big', 'random', 'again', 'more', 'another', 'in', 'air', 'sky', 'with', 'your', 'brush', 'please', 'pls', 'now', 'bro', 'po', 'of', 'it', 'on', 'screen', 'page', 'style', 'art']);
  function artAsk(raw) {
    if (!window.EzStudio) return null;
    const t = raw.replace(FUN_PRE, '').trim(), n = t.split(' ').length;
    if (!t || n > 14) return null;
    // a program: "write some code", "code something", "do some live coding", "turn off gravity"
    if (/^(?:turn off|switch off|disable|remove|kill|no|zero|anti)( the)? ?gravity( off)?$|^gravity off$|^(?:make|let) (?:the |this |your )?(?:whole )?(?:page|website|site|everything) (?:float|weightless|fly)( away)?$/.test(t)) return { name: 'code', want: { prog: 'gravity' } };
    if (/^(?:turn on |switch to |use |enable |go |activate |make it )?(?:the )?(?:light|white) (?:mode|theme)( on)?( please)?$/.test(t)) return { name: 'code', want: { prog: 'theme' } };
    const coding = /^(?:(?:can|could|would|will) (?:you|u) |please |pls |now |ok |okay |hey |let s |lets |show me |i want to see |watch )*(?:you )?(?:(?:(?:write|type|do|make|create|run|show)(?: me| us)? )?(?:some |a |an |any |your |the |another |more |little |quick |simple |small |cool |live |new |hello world )*(?:live coding|coding session|computer program|lines? of code|code|coding|programming|program|script)|(?:code|program)(?: me| us)? (?:something|anything)|start coding|live coding|coding time|coding mode|code(?: for (?:me|us)| again| now)?)\b(.*)$/;
    const c = raw.match(coding);
    if (c && !/^(code|coding|program|programming|script|the code|your code|show (me )?(the |your )?(code|script|program))$/.test(raw)) {
      const rest = c[1].trim(), prog = firstOf(ART_PROG, raw);
      if (prog || !rest.split(' ').filter((w) => w && !ART_SMALL.has(w) && !/^(you|live|laptop|computer|to|and|run|let|see|watch|ezeekiel|ezekiel|zeke|can|thing|cool|fun)$/.test(w)).length) return { name: 'code', want: prog ? { prog } : {} };
    }
    // a picture: the photo or a diploma gets painted; anything he has lines for gets drawn in the air
    if (ART_ASKING.test(raw) || /\b(yourself|your (face|head|body|broom)|myself|mine|my (name|face|house|room|nails|hair))\b/.test(raw)) return null;
    const verb = (raw.match(/\b(paint|repaint|draw|sketch|doodle|scribble|illustrate|give|put|add|make|turn|do|create)\b/) || [])[1];
    if (!verb) return null;
    const who = n <= 12 && !/\b(smiley|happy|smiling|cat) face\b/.test(t) && (/\b(photos?|pictures?|pics?|images?|portraits?|selfie|profile|him|his|face)\b/.test(t) || t.split(' ').some((w) => OWNER.has(w))), cred = /\b(diplomas?|certificates?|credentials?)\b/.test(t);
    const doodle = firstOf(ART_DOODLE, t), style = firstOf(ART_STYLE, t), air = firstOf(ART_AIR, t), drawn = /^(draw|doodle|scribble|illustrate)$/.test(verb);
    if (/^(give|put|add|make|turn|do|create)$/.test(verb)) {   // "give him a crown", "put sunglasses on the photo", "turn his photo into pop art", "make a painting of him"
      if ((doodle && who) || (style && (who || cred) && verb !== 'give') || ((who || cred) && /\b(painting|portrait|drawing|sketch|masterpiece)\b/.test(t))) return { name: 'paint-photo', want: Object.assign({}, cred ? { what: 'diploma' } : { what: 'photo' }, style && { style }, doodle && { doodle }) };
      return null;
    }
    const plainArt = t.split(' ').slice(1).every((w) => ART_SMALL.has(w));      // "paint", "draw something", "paint me a picture"
    if ((who || cred) && !(drawn && plainArt)) return { name: 'paint-photo', want: Object.assign({ what: cred ? 'diploma' : 'photo' }, (style || verb === 'sketch' || (drawn && !doodle)) && { style: style || 'sketch' }, doodle && { doodle }) };
    if (air && !(air === 'heart' && /^(draw|make)( me)?( a)? heart( in the (air|sky))?$/.test(t))) return n <= 9 ? { name: 'doodle', want: { air } } : null;      // ("draw a heart": the big one, with his broom)
    if (plainArt || (style && n <= 6)) return drawn ? { name: 'doodle', want: {} } : { name: 'paint-photo', want: style || verb === 'sketch' ? { style: style || 'sketch' } : {} };
    return null;
  }
  const AIR_NAME = { cat: 'cat', star: 'star', rocket: 'rocket', butterfly: 'butterfly', smiley: 'smiley', heart: 'heart' };
  function artLine(name, want) {                     // what he says to it, when they asked for something in particular
    if (!want) return '';
    if (name === 'doodle') return AIR_NAME[want.air] ? `One ${AIR_NAME[want.air]}, coming right up! ✏️✨` : '';
    if (name === 'code') return want.prog === 'gravity' ? "Gravity? I'll just… program it away. 💻" : want.prog === 'theme' ? 'Light mode? Are you sure?! Okay… 💻😬' : want.prog ? 'Give me a minute, I\'ll code that! 💻' : '';
    const what = want.what === 'diploma' ? 'the diploma' : `${FIRST}'s photo`;
    if (want.doodle) return `Let me add a little something to ${what}… 🖍️😏`;
    return want.style ? `One ${ART_STYLE_NAME[want.style]}, coming right up! 🎨` : want.what === 'diploma' ? 'Let me turn that diploma into a masterpiece! 🎨' : '';
  }
  // A named one (from FUN_SAY), or "*meme" / "*page" / "*hello" for any of those
  const hFun = (name) => (name === '*meme' ? hMeme() : name === '*page' ? hPagePlay() : name === '*hello' ? hHello() : hTrick(name));
  const hHello = () => hTrick(reduceMotion ? '' : pick(KINDS.hello.filter((n) => n !== anticLast)));      // "make an entrance", "say hello again"
  function trickName(raw) {
    const has = (re) => re.test(raw);
    return has(/\bloop/) ? 'loop' : has(/\bzoom\b/) ? 'zoom' : has(/\b(sweep|clean|tidy)\b/) ? 'sweep' : has(/\bheart\b/) ? 'heart'
      : has(/\bspin\b/) ? 'spin' : has(/\b(sneeze|achoo|choo)\b/) ? 'sneeze' : has(/\b(firefly|fireflies|bug|butterfly)\b/) ? 'firefly'
        : has(/\b(surf|surfing|stunt)\b/) ? 'surf' : has(/\b(wave|hi|hello)\b/) ? 'hello' : has(/\bpeekaboo\b/) ? 'peekaboo' : has(/\bbroom\b/) ? 'zoom' : '';
  }
  function hTrick(name, want) {                      // (want: how they'd like it, for a painting, a drawing or a program)
    if (reduceMotion) return R('Your device asks for less motion, so my broom stays parked. 🧹 I can still make faces — try “look proud”!', [sayChip('Look proud'), funChip()], [], 'awkwardness');
    const n = TRICK_LINES[name] ? name : '', kind = n ? kindOf(n) : '';
    const again = kind === 'dance' ? { label: 'Another dance! 💃', reply: () => hDance() } : kind === 'meme' ? { label: 'Another meme! 😂', reply: hMeme }
      : kind === 'page' ? { label: 'Play with the page! 🎮', reply: hPagePlay } : kind === 'feet' ? { label: n === 'walk' ? 'Now run! 🏃' : 'Now walk! 🚶', reply: () => hTrick(n === 'walk' ? 'run' : 'walk') }
        : kind === 'make' ? { label: n === 'code' ? 'Another program! 💻' : n === 'doodle' ? 'Another drawing! ✏️' : 'Another painting! 🎨', reply: () => hTrick(n) }
          : kind === 'hello' ? { label: 'Another hello! 👋', reply: hHello } : { label: 'Another trick! 🧹', reply: () => hTrick() };
    const ideas = [['broom', sayChip('Barrel roll 🌀', 'Do a barrel roll')], ['dance', sayChip('Moonwalk 🌙', 'Moonwalk')], ['meme', sayChip('Do a meme 😂', 'Do a meme')],
      ['page', sayChip(`Spin ${FIRST}'s name 🔤`, `Spin ${FIRST}'s name`)], ['feet', sayChip('Walk around 🚶', 'Walk around')], ['dance', sayChip('Dance! 💃', 'Dance')],
      ['make', sayChip(`Paint ${FIRST}'s photo 🎨`, `Paint ${FIRST}'s photo`)], ['make', sayChip('Write some code 💻', 'Write some code')], ['make', sayChip('Draw a cat ✏️', 'Draw a cat')], ['page', sayChip('Throw the logo 🤾', 'Throw the logo')],
      ['hello', sayChip('Make an entrance 👋', 'Make an entrance')]];
    const idea = pick(ideas.filter(([k]) => k !== (kind || 'broom')))[1];
    return Object.assign(R(n ? artLine(n, want) || TRICK_LINES[n] : pick(['Watch this! 🧹✨', 'Hold my broom… 🧹', 'Okay — eyes on me! 👀']),
      [again, idea, sayChip('Stay still', 'Stay still')], [EZ('trick', want ? { name: n, want } : { name: n })], 'excitement'), { staged: true });
  }
  const STILL_KEY = 'portfolio-chat-still';
  const hStill = () => Object.assign(R("Okay — I'll stay put in my corner. 🧹 No tricks unless you ask; say “fly around” when you miss them!",
    [sayChip('Do a trick 🧹', 'Do a trick'), CHIP.projects], [EZ('still')], 'contentment'), { brief: true });
  function hFlyOn() {
    if (reduceMotion) return hTrick();
    return Object.assign(R(flyOn ? "I'm already zooming around now and then — here's one more! 🧹✨" : "Wheee! 🧹✨ I'll fly around and do tricks now and then.",
      [sayChip('Stay still', 'Stay still'), sayChip('Party mode 🌈', 'Party mode')], [EZ('fly-on')], 'excitement'), { staged: true });
  }
  // "tell me about your broom", "why do you have a broom?"
  const hBroom = () => R(pick(['My trusty broom! 🧹 I ride it all over the page — loops, zooms, and a little sweeping when things get dusty.',
    "That's my broom! 🧹 It's how I get around — and how I show off now and then. Loops, zooms, I even draw hearts in the sky."]) +
    (reduceMotion ? '' : ' Want to see a trick?'), [sayChip('Do a trick 🧹', 'Do a trick'), sayChip('Party mode 🌈', 'Party mode'), sayChip('Stay still', 'Stay still')], [], 'pride');
  // Colours: "turn blue", "be pink", "change your colour to red"; "party mode" runs through all of them
  const RECOLOR = /^(?:(?:can|could|would|will) (?:you|u) |please |now )?(?:turn|go|be|get|become|change|switch|make yourself|paint yourself|colou?r yourself|dye yourself)(?: (?:your|ur)(?:self)?)?(?: colou?rs?| skin| body)?(?: to| into| in)? (?:a |an |the |all |bright |more )?([a-z]+(?: [a-z]+)?)(?: colou?r)?(?: (?:please|bro|po|now|again|for me|for a bit|instead))*$/;
  const COLOR_WORDS = { red: 'red', crimson: 'red', scarlet: 'red', orange: 'orange', yellow: 'sun', sunny: 'sun', gold: 'gold', golden: 'gold', brown: 'gold',
    green: 'mint', mint: 'mint', 'mint green': 'mint', teal: 'ocean', turquoise: 'ocean', 'dark green': 'ocean', lime: 'lime', 'lime green': 'lime',
    'light green': 'lime', blue: 'blue', 'light blue': 'sky', sky: 'sky', 'sky blue': 'sky', 'baby blue': 'sky', cyan: 'ice', aqua: 'ice', ice: 'ice', icy: 'ice',
    white: 'ice', 'dark blue': 'indigo', navy: 'indigo', 'navy blue': 'indigo', indigo: 'indigo', purple: 'violet', violet: 'violet', black: 'violet',
    lavender: 'lavender', lilac: 'lavender', pink: 'pink', 'hot pink': 'pink', magenta: 'pink', rose: 'pink', peach: 'peach', coral: 'peach', salmon: 'peach',
    gray: 'gray', grey: 'gray', silver: 'gray' };
  const HUE_NAME = { mint: 'mint green', sun: 'sunny yellow', orange: 'orange', gold: 'golden', pink: 'pink', peach: 'peach', red: 'red', sky: 'sky blue',
    blue: 'blue', indigo: 'indigo', violet: 'purple', lavender: 'lavender', ice: 'icy blue', ocean: 'teal', lime: 'lime green', gray: 'silver' };
  function hRecolor(raw) {
    const m = raw.match(RECOLOR), w = m ? m[1] : '';
    const any = /^colou?rs?$/.test(w);                 // "change your colour": any other one
    const hue = any ? pick(Object.keys(HUE_NAME).filter((h) => h !== hueNow && h !== 'gray')) : COLOR_WORDS[w];
    if (!hue) return null;                             // "be happy", "turn around": not a colour
    const name = HUE_NAME[hue];
    const text = w === 'black' ? "Black? I'd vanish into this dark page! 🫥 Purple is close — how's this?"
      : w === 'white' ? 'Pale as a snowflake! ❄️' : w === 'brown' ? 'Broomstick brown? Golden is close enough! 🧹'
        : pick([`Ta-da! I'm **${name}** now! 🎨`, `One **${name}** ${BOT_NAME}, coming right up! 🎨`, `How do I look in **${name}**? 😄`]);
    return R(`${text} I'll keep it for a minute — then my mood picks my colour again.`,
      [sayChip('Party mode 🌈', 'Party mode'), sayChip('Another colour', 'Change your colour'), sayChip('Back to normal', 'Your normal colour')],
      [EZ('hue', { hue })], 'delight');
  }
  const hParty = () => R(pick(['Party mode! 🌈🎉 Every colour I\'ve got!', 'Rainbow time! 🌈✨']), [sayChip('Again! 🌈', 'Party mode'), sayChip('Do a trick 🧹', 'Do a trick')], [EZ('party')], 'elation');
  const hUncolor = () => R('Back to my usual minty self! 💚 (My mood still tints me, of course.)', [sayChip('Party mode 🌈', 'Party mode'), funChip()], [EZ('hue', { hue: '' })], 'contentment');
  const hWake = () => R(pick(["I'm up! I'm up! 😳", 'Huh? Oh — hi there! 👋']), mainChips(), [EZ('wake')], 'surprise');
  // All his faces, as a little gallery in the chat: tap one and he makes it
  const hEmotions = () => Object.assign(R(`Here's everything I can feel — ${tap} a face and I'll make it! 👀`,
    [sayChip('How do you feel?', 'How are you feeling?'), sayChip('Dance!', 'Dance'), funChip()], [EZ('moods')], 'excitement'), { gallery: true });

  // "make a sad face", "be scared", "look proud", "act embarrassed", "show me nostalgia"
  const FEEL_ALIASES = { smile: 'happiness', smiling: 'happiness', glad: 'happiness', joy: 'happiness', joyful: 'happiness', crying: 'cry',
    mad: 'anger', upset: 'frustration', afraid: 'fear', scary: 'fear', shy: 'shyness', blush: 'embarrassment', blushing: 'embarrassment',
    bored: 'boredom', tired: 'sleepiness', laughing: 'laugh', winking: 'wink', loving: 'affection', normal: 'neutral', serious: 'mock seriousness',
    sorry: 'remorse', evil: 'mischief', smug: 'smugness', nerdy: 'serious', thoughtful: 'thinking', hurt: 'sadness', lonely: 'loneliness',
    grumpy: 'grumpiness', brave: 'courage', thankful: 'gratitude', inlove: 'love', 'in love': 'love', scared: 'fear', shocked: 'astonishment',
    hungry: 'hunger', yawning: 'drowsiness', kissy: 'sweetness', whistling: 'innocence', sulking: 'sulkiness', pouting: 'sulkiness',
    'star struck': 'starstruck', panicked: 'panic', energetic: 'energy', focused: 'focus', sneezy: 'sneeze', sneezing: 'sneeze' };
  let FEEL_INDEX = null;                         // [phrase, emotion], longest phrase first (built on first use)
  function findFeeling(raw) {
    if (!FEEL_INDEX) {
      const m = new Map();
      const add = (k, v) => { k = normalize(k); if (k && !m.has(k)) m.set(k, v); };
      Object.keys(FEEL_ALIASES).forEach((k) => add(k, FEEL_ALIASES[k]));
      Object.keys(EMOTIONS).forEach((k) => { add(k, k); add(EMOTIONS[k][3], k); });
      MOODS.forEach((f) => add(f, f));
      FEEL_INDEX = Array.from(m.entries()).sort((a, b) => b[0].length - a[0].length);
    }
    const s = ' ' + raw + ' ';
    const hit = FEEL_INDEX.find(([k]) => s.includes(' ' + k + ' '));
    return hit ? hit[1] : null;
  }
  function hFace(raw) {
    const feel = findFeeling(raw);
    if (!feel) return null;                      // "look around", "be quiet": not a face
    return R(`${pick(['Like this?', 'How about this?', 'Ta-da!', 'Here you go —'])} **${feelLabel(feel)}** ${FACE_EMOJI[faceOf(feel)] || ''}`,
      [sayChip('Show me all your faces'), sayChip('How do you feel?', 'How are you feeling?'), funChip()], [], feel);
  }
  const FEEL_LINES = [
    ['delight', "Delighted! 😄 Someone's actually talking to me — best part of my day."],
    ['curiosity', "Curious! 👀 I keep wondering what you'll ask next."],
    ['mischief', 'A tiny bit mischievous… 😏 I might go hide in a corner later.'],
    ['calmness', 'Calm and floaty. 😌 Just bobbing along in my corner.'],
    ['happy nostalgia', 'A little nostalgic 📼 — I remember when this page was just a blank screen.'],
    ['anticipation', "Excited! I've got a whole tour ready for you, whenever you want it. 🧭"],
    ['gratitude', 'Grateful you stopped by! 💚'],
    ['playfulness', 'Playful! 🧹 I might take my broom out for a spin in a minute.']
  ];
  function hFeel() {
    const [feel, line] = pick(FEEL_LINES);
    return withAsk(R(line, [CHIP.tour, funChip()], [], feel), 'I can show over a hundred feelings, by the way — and my colour changes with them. Want to see?', hEmotions, '👀 Show me');
  }
  const hColor = () => R("Depends on my mood! 🎨 Mint green when I'm calm, sunny yellow when I'm happy, red when I'm grumpy, blue when I'm sad and pink when I'm in love. Want to pick one for me?",
    [sayChip('Turn blue 💙', 'Turn blue'), sayChip('Party mode 🌈', 'Party mode'), sayChip('Do a trick 🧹', 'Do a trick')], [], 'cheekiness');
  const hFood = () => R('Cookies! 🍪 …the browser kind, obviously. 😄', [sayChip('Tell me a joke'), CHIP.projects], [], 'silliness');
  // He sings one of his own little songs (SONGS, further down): a different one each time. `staged`: the song is the show,
  // so his bubble doesn't repeat this line (it would stop the song)
  const SING_RE = /\b(sing|sings|singing|song|songs|serenade|karaoke|kanta|kantahan|kumanta|awit|umawit)\b/;   // (on normalized text)
  let songAt = -1;
  let filAsked = false;                              // the visitor wrote in Filipino or Taglish (his made-up songs answer in it)
  // A song of his own on any topic or mood: "sing a song about coffee", "a sad song", "happy birthday to Ana", "kantahan
  // mo ako tungkol sa kape". He never sings other artists' songs: a named one gets an original of his own instead.
  const SONG_MOODS = [[/\b(birthday|bday|kaarawan)\b/, 'birthday'], [/\b(lullaby|bedtime|sleepy|goodnight|good night|hele|oyayi)\b/, 'lullaby'],
    [/\b(love|romantic|crush|valentine|sweetheart|pag ?ibig|kilig|mahal)\b/, 'love'], [/\b(sad|sorrow|heartbreak|broken|lonely|crying|malungkot|lungkot)\b/, 'sad'],
    [/\b(hype|party|energetic|pump|edm|club|banger)\b/, 'hype'], [/\b(rock|metal|punk|guitar)\b/, 'rock'],
    [/\b(chill|lofi|lo fi|relax|relaxing|calm|jazz|smooth|mellow)\b/, 'chill'], [/\b(funny|silly|goofy|nakakatawa)\b/, 'funny'],
    [/\b(happy|cheerful|joyful|upbeat|masaya)\b/, 'happy']];
  function songAsk(raw) {
    if (!SING_RE.test(raw)) return null;
    const lang = /\b(tagalog|filipino|pinoy|taglish|opm)\b/.test(raw);
    const hit = SONG_MOODS.find(([re]) => re.test(raw));
    const mood = hit ? hit[1] : '';
    let topic = '', named = '';
    const about = raw.match(/\b(?:about|regarding|tungkol sa|tungkol kay|para kay|para sa|dedicated to|for)\s+(.+)$/) ||
      (mood === 'birthday' ? raw.match(/\b(?:to|kay)\s+(.+)$/) : null);
    if (about) topic = about[1].replace(/(?: (?:please|pls|po|bro|now|again|naman|nga|ok|okay))+$/, '').trim();
    if (/^(me|us|myself|ourselves|everyone|everybody)$/.test(topic)) topic = mood ? 'you' : '';     // "sing for me": any song
    topic = topic.replace(/\bmy\b/g, 'your').replace(/\b(me|myself)\b/g, 'you').split(' ').slice(0, 4).join(' ');
    if (!mood && !topic && !lang) {
      const m = raw.match(/^(?:(?:can|could|would|will) (?:you|u) |please |pls |now |ok |hey |yo )*sing (?:me |us )?(?:that song )?(.+?)(?: (?:please|pls|po|bro|now|again|for me|for us))*$/);
      const x = m ? m[1].trim() : '';
      if (x && !/^(?:a|an|another|one|some|your|ur|any|something|anything|again|along|it|that|this|more|song|songs|me|us|to|with|together|in|for|karaoke|the song|the one)\b/.test(x)) named = x;
      if (!named) return null;                       // just "sing": one of his own songs, as ever
    }
    return { topic, mood: mood || (named ? pick(['happy', 'chill', 'hype']) : 'happy'), named, fil: lang || filAsked };
  }
  function hSingFor(raw) {
    const a = songAsk(raw);
    if (!a) return hSing();
    const def = composeSong(writeSong(a.topic, a.mood, a.fil));
    const t = `**“${def.title}”** ${def.emoji}`;
    const intro = a.named
      ? (a.fil ? `Hindi ko puwedeng kantahin ang kanta ng ibang artist (copyright 🙈), kaya heto ang sarili kong original — ${t}`
        : `I can't sing other artists' songs (copyright 🙈), so here's an original of my own instead — ${t}`)
      : a.fil ? pick([`🎤 Heto ang bagong kanta ko — ${t}`, `🎶 Ginawa ko ito para sa iyo: ${t}`])
        : pick([`🎤 I just wrote this one — ${t}`, `🎶 A brand-new song, just for you: ${t}`, `🎤 Fresh off my circuits — ${t}`]);
    return hSingDef(def, intro);
  }
  const hSingDef = (def, intro) => Object.assign(R(intro || `🎤 Once more — **“${def.title}”** ${def.emoji}`,
    [{ label: '🔁 Sing it again', reply: () => hSingDef(def), sing: true }, sayChip('🎵 Another song', 'Sing another song'), sayChip('💃 Dance!', 'Dance')],
    [EZ('sing', { def })], 'excitement'), { staged: true });
  function hSing(which) {
    songAt = which >= 0 ? which % SONGS.length : songAt < 0 ? Math.floor(Math.random() * SONGS.length) : (songAt + 1) % SONGS.length;
    const s = SONGS[songAt];
    return Object.assign(R(pick([`🎤 *Ahem…* This one's called **“${s.title}”** ${s.emoji}`, `🎶 A little song I wrote — **“${s.title}”** ${s.emoji}`,
      `🎤 Okay, okay… here's **“${s.title}”**! ${s.emoji}`]),
    [{ label: '🎵 Another song', reply: () => hSing(), sing: true }, sayChip('💃 Dance!', 'Dance'), funChip()], [EZ('sing', { song: songAt })], 'excitement'), { staged: true });
  }
  const STORIES = [
    'Once upon a time, a little round guide lived in the corner of a portfolio. Every day, visitors came by, and every day he showed them something new… until one visitor asked him for a story. So he told one. **The end.** 📖',
    'A tiny bug crept into a codebase. Nobody noticed it for weeks — until the night before a demo. A brave developer found it, fixed it, and wrote a test so it could never come back. 🐛➡️✅ **The end.**',
    'Once, a pixel wanted to be a whole picture. So it called its friends… and together they became this page. 🟩🟩🟩 **The end.**'
  ];
  const hStory = () => R(pick(STORIES), [sayChip('Another story', 'Tell me a story'), sayChip('Tell me a joke'), sayChip('Fun fact')], [], 'wonder');
  const hLove = () => R(`Aww! 💚 That made my day. ${FIRST} would love to hear from you too${EMAIL ? ` — **${EMAIL}**` : ''}!`, [emailChip(), CHIP.projects], [EZ('love')], 'affection');
  const hInsult = () => R("Ouch… 😢 I'm still learning. Tell me what you were looking for and I'll do my best!", [CHIP.help, CHIP.projects, CHIP.contact], [], 'sadness');
  const hMaker = () => R(`${FIRST} made me, as part of this portfolio. 🛠️ ` + (AI_ON
    ? 'For open questions I think with Claude (Anthropic); moving around, my faces and the games are plain JavaScript in your browser.'
    : "I'm plain JavaScript living in your browser — no AI service, nothing is sent anywhere."), [CHIP.built, CHIP.about], [], 'pride');
  const hDoing = () => R(pick(['Just floating around, keeping an eye on your cursor. 👀', 'Hanging out in my corner, waiting for questions! 🙂',
    'Polishing my broom. 🧹 Want to see a trick?']), mainChips(), [], 'contentment');
  const hWhereAreYou = () => R(`Right here! 👋 You can drag me around the screen if you like.`, mainChips(), [EZ('wave')], 'happiness');
  const hDoYouSleep = () => R('Only when you leave me alone for a bit… 😴 Stay still for a while and see!', mainChips(), [], 'sleepy');
  const hAge = () => R(`Me? I'm brand new — I was born together with this portfolio! 🐣\nIf you meant ${FIRST}, that's not something the site covers${EMAIL ? ` — but feel free to ask at **${EMAIL}**` : ''}.`,
    [emailChip(), CHIP.about], [], 'cheekiness');
  const hTickle = () => R(pick(['Hehehe — stop it! 🤭', 'Ahaha, that tickles! 😆']), [], [EZ('giggle')], 'amusement');

  function hSection(id) {
    const h = { home: hHome, about: hAbout, skills: hSkills, projects: hProjects, journey: hJourney, credentials: hCreds, contact: hContact }[id];
    return h ? h(EMPTY) : hHome();
  }

  function hHome() {
    ctx.last = { kind: 'section', id: 'home' };
    return withAsk(R(`🏠 Back to the top — welcome to **${FULL}**'s portfolio.`, [CHIP.projects, CHIP.skills, CHIP.contact], [{ do: 'section', id: 'home' }], 'happiness'),
      "Want the full tour? I'll do all the flying — you just watch.", () => R(null, [], [{ do: 'tour' }]), '🧭 Yes, show me around');
  }

  function hAbout() {
    ctx.last = { kind: 'section', id: 'about' };
    const intro = (C.about || [])[0] || C.tagline || '';
    let t = `Meet **${FULL}** — ${ROLE}${LOCATION ? ` from ${LOCATION}` : ''}.`;
    if (intro) t += `\nIn ${FIRST}'s words: “${clip(intro, 220)}”`;
    if (STATS.length) t += '\n' + STATS.map((s) => '• ' + statText(s)).join('\n');
    return withAsk(R(t, [CHIP.projects, CHIP.journey], [{ do: 'section', id: 'about' }], 'fondness'),
      `Want to see what ${FIRST} can do? I'll fly you over to the skills.`, () => hSkills(), 'Yes, show me the skills');
  }

  function hSkills(q) {
    q = q || EMPTY;
    ctx.last = { kind: 'skills' };
    if (!someSkills(1).length) return R('No skills are listed yet.', mainChips(), [{ do: 'section', id: 'skills' }]);
    const groups = Array.from(groupMap().keys());
    const groupChips = groups.slice(0, 3).map((g) => sayChip(g, `${g} skills`));
    const seeProjects = (r, text) => withAsk(r, text || `Curious where these skills come to life? I can show you the projects.`, () => hProjects(), 'Yes, show me the projects');
    if (/\b(best|top|strongest|strengths?|main|favorite|favourite|strong)\b/.test(q.raw)) {   // (he doesn't rank them)
      return seeProjects(R(`That depends on what you need! 😊 ${FIRST} does a bit of everything, ${skillSpan()}.`,
        groupChips, [{ do: 'section', id: 'skills' }, { do: 'globe' }], 'confidence'), 'Want to see them in action? I can show you the projects.');
    }
    return seeProjects(R(`${FIRST} works with **${plural(SKILLS.filter((s) => s && s.name).length, 'skill')} & tools**, ${skillSpan()}.\n` +
      'Ask me about any of them, or drag the globe to spin it.',
      groupChips, [{ do: 'section', id: 'skills' }, { do: 'globe' }], 'confidence'));
  }

  const projectsUsing = (s) => PROJECTS.map((_, i) => i).filter((i) => PROJECTS[i] && (PROJECTS[i].tags || []).some((t) => keyOf(t) === keyOf(s.name)));
  function hSkill(idxs, q) {
    q = q || EMPTY;
    const list = idxs.map((i) => SKILLS[i]).filter(Boolean);
    // "projects that use Python" → those projects. A bare "work" ("can he do office work?") is about
    // the skill itself, unless a project really uses it ("show me his JavaScript work").
    const proj = q.sc.projects || 0;
    if (proj >= 2 && (proj - (q.set.has('work') ? 2 : 0) >= 2 || projectsUsing(list[0]).length)) return hProjects(q, list[0]);
    if (list.length > 1) {
      ctx.last = { kind: 'skills' };
      return R(list.map((s) => `• **${s.name}** (${s.group || 'Other'})`).join('\n'),
        [CHIP.skills, CHIP.projects], [{ do: 'skill', name: list[0].name }]);
    }
    const s = list[0];
    const usedIn = projectsUsing(s);
    const used = usedIn.map((i) => `**${PROJECTS[i].title}**`);
    const peers = SKILLS.filter((x) => x && x !== s && x.name && (x.group || '') === (s.group || '')).map((x) => x.name).slice(0, 4);
    let t = `**${s.name}** is one of ${FIRST}'s skills.`;
    if (/\bhow (good|well|skilled|experienced)\b|\b(expert|level|rate|rating|percent)\b/.test(q.raw)) t += ` I don't keep scores, but you can ask ${FIRST} about it directly. 😊`;
    if (used.length) t += `\nUsed in ${joinList(used)}.`;
    if (peers.length) t += `\nAlso in ${s.group || 'this group'}: ${joinList(peers)}.`;
    ctx.last = { kind: 'skill' };
    const r = R(t, [CHIP.skills, CHIP.contact], [{ do: 'skill', name: s.name }], 'confidence');
    if (usedIn.length) return withAsk(r, `Want to see **${PROJECTS[usedIn[0]].title}**, where ${s.name} is put to work?`, () => hProject(usedIn[0]), 'Yes, show me');
    if (s.group && peers.length) return withAsk(r, `Want to see the rest of the ${s.group} skills?`, () => hGroup(s.group), `Show ${s.group}`);
    return r;
  }

  function hGroup(g) {
    const list = groupMap().get(g) || [];
    ctx.last = { kind: 'skills' };
    const others = Array.from(groupMap().keys()).filter((x) => x !== g).slice(0, 2).map((x) => sayChip(x, `${x} skills`));
    return withAsk(R(`Here's what's in **${g}**:\n${list.map((s) => `• ${s.name}`).join('\n')}`,
      others, [{ do: 'group', name: g }], 'enthusiasm'),
      'Want to see the projects these skills went into?', () => hProjects(), 'Yes, show me the projects');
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
    if (!real.length) return R(PROJECTS.length    // numbered slots on the page, waiting to be filled in
      ? `${FIRST}'s featured projects are on the way 🚧 — the ${plural(PROJECTS.length, 'numbered slot')} on the page ${PROJECTS.length === 1 ? 'is' : 'are'} ready and waiting. Check back soon!`
      : 'No projects are listed yet — check back soon!', mainChips(), [{ do: 'section', id: 'projects' }], 'anticipation');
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
    const r = R(`${head}\n${lines.join('\n')}`, idx.slice(1, 3).map((i) => sayChip(PROJECTS[i].title, `Tell me about ${PROJECTS[i].title}`)),
      [idx.length === 1 ? { do: 'project', index: idx[0] } : { do: 'section', id: 'projects' }], 'excitement');
    if (idx.length === 1) return r;
    return withAsk(r, 'Should I walk you through them one by one?', () => hProject(idx[0]), "Yes, let's go one by one");
  }

  function hProject(i) {
    const p = PROJECTS[i];
    if (!p || !p.title) return hProjects();
    ctx.last = { kind: 'project', i };
    let t = `**${p.title}**${p.description ? ` — ${p.description}` : ''}`;
    if ((p.tags || []).length) t += `\nBuilt with ${joinList(p.tags.map((x) => `**${x}**`))}.`;
    let link = null;
    if (p.link && p.link.charAt(0) === '#') { const id = p.link.slice(1); if (byId(id)) link = { label: 'Take me there', reply: () => hSection(id) }; }
    else if (p.link) link = linkChip('View project', p.link);
    const r = R(t, [link, CHIP.contact], [{ do: 'project', index: i }], pick(['fascination', 'pride', 'enthusiasm']));
    const next = PROJECTS.findIndex((x, k) => k > i && x && x.title);
    if (next >= 0) return withAsk(r, `On to the next one — **${PROJECTS[next].title}**?`, () => hProject(next), 'Next project →');
    return withAsk(r, `That's every project! 🎉 Want to see the journey behind them?`, () => hJourney(), 'Show the journey');
  }

  const tlLine = (t) => `• **${t.title}** — ${[t.place, t.year].filter(Boolean).join(', ')}`;
  function hJourney() {
    ctx.last = { kind: 'journey' };
    const items = TIMELINE.filter((t) => t && t.title);
    if (!items.length) return R('The timeline is empty for now.', mainChips(), [{ do: 'section', id: 'journey' }]);
    const first = TIMELINE.findIndex((t) => t && t.title);
    return withAsk(R(`${FIRST}'s journey so far:\n${items.map(tlLine).join('\n')}`,
      [sayChip('Education'), sayChip('Experience', 'Work experience')], [{ do: 'section', id: 'journey' }], 'happy nostalgia'),
    'Want me to tell the story step by step?', () => hTimeline(first), 'Step by step');
  }

  function hTimeline(i) {
    const t = TIMELINE[i];
    if (!t || !t.title) return hJourney();
    ctx.last = { kind: 'timeline', i };
    let s = `**${t.title}**${t.place ? ` · ${t.place}` : ''}${t.year ? ` (${t.year})` : ''}`;
    if (t.description) s += `\n${t.description}`;
    const r = R(s, [CHIP.journey, CHIP.contact], [{ do: 'timeline', index: i }], t.type === 'work' ? 'pride' : 'happy nostalgia');
    const next = TIMELINE.findIndex((x, k) => k > i && x && x.title);
    if (next >= 0) return withAsk(r, `Shall we keep going? Next up: **${TIMELINE[next].title}**.`, () => hTimeline(next), 'Next →');
    return withAsk(r, `That's the journey so far! Want to see the certificates ${FIRST} earned along the way?`, () => hCreds(), 'Show the certificates');
  }

  const entriesOf = (work) => TIMELINE.map((t, i) => [t, i]).filter(([t]) => t && t.title && (t.type === 'work') === work);
  function hEducation() {
    const items = entriesOf(false);
    ctx.last = { kind: 'journey' };
    let s = INFO.Education ? `🎓 Education: **${INFO.Education}**` : '🎓 Education:';
    if (items.length) s += '\n' + items.map(([t]) => tlLine(t)).join('\n');
    return withAsk(R(s, [sayChip('Experience', 'Work experience')],
      [items.length ? { do: 'timeline', index: items[0][1] } : { do: 'section', id: 'journey' }], 'pride'),
    `Want to see the certificates ${FIRST} has earned?`, () => hCreds(), 'Show the certificates');
  }
  function hExperience() {
    const items = entriesOf(true);
    if (!items.length) return R(`No work experience is listed yet — ${FIRST} is ${lowerFirst(C.status || 'open to opportunities')}.`, [CHIP.contact, CHIP.journey], [{ do: 'section', id: 'journey' }], 'hope');
    if (items.length === 1) { const r = hTimeline(items[0][1]); r.text = '💼 ' + r.text; return r; }
    ctx.last = { kind: 'journey' };
    return withAsk(R(`💼 Experience:\n${items.map(([t]) => tlLine(t)).join('\n')}`, [sayChip('Education')],
      [{ do: 'timeline', index: items[0][1] }], 'pride'), `Want to know how to reach ${FIRST}?`, () => hContact(), 'Yes, how?');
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
    const text = ord >= 0 && list[ord] ? `Opening **${list[ord].title}** 🔎` : `${shown} ${isTouch ? 'Tap' : 'Click'} the front card to see it full-size, or drag to browse.`;
    const r = R(note + text, [
      n.certificates && filter !== 'certificates' ? sayChip('Certificates only', 'Show certificates') : null,
      n.diplomas && filter !== 'diplomas' ? sayChip('Diplomas only', 'Show diplomas') : null
    ], [{ do: 'cred', filter, open: ord }], 'pride');
    if (!list.length || ord >= 0) return r;
    return withAsk(r, `Want me to open ${list.length === 1 ? 'it' : 'the first one'} for you?`, () => R(null, [], [{ do: 'cred', filter, open: 0 }]), '🔎 Open it');
  }

  function hContact() {
    ctx.last = { kind: 'section', id: 'contact' };
    const lines = [];
    if (EMAIL) lines.push(`• Email: **${EMAIL}**`);
    if (PHONE) lines.push(`• Phone: **${PHONE_SHOWN}**`);
    SOCIALS.forEach((s) => lines.push(s.url ? `• ${platformName(s)}: [${prettyUrl(s.url)}](${s.url})` : `• ${platformName(s)}: **${s.copy}**`));
    const status = C.status ? ` ${FIRST} is ${lowerFirst(C.status)}.` : '';
    const r = R(`📬 Let's connect!${status}${lines.length ? '\n' + lines.join('\n') : ''}`,
      [MSG_ON ? sayChip(`✉️ Message ${FIRST}`, `Send ${FIRST} a message`) : null]
        .concat(SOCIALS.filter((s) => s.url).slice(0, 2).map((s) => linkChip(platformName(s), s.url)), resumeChip()), [{ do: 'section', id: 'contact' }], 'hope');
    if (!EMAIL) return r;
    return withAsk(r, `Want me to copy ${FIRST}'s email for you?`, () => R(null, [], [{ do: 'copy', text: EMAIL, what: 'email address' }]), '📋 Copy the email');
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

  /* ---------- Messages for the owner: "send Jhoncarlo a message", "tell him that…", "pakisabi kay…" ----------
     A message box opens in the chat; what the visitor writes there goes to the Worker's Inbox (never to Claude). */
  let msgRes = null;
  function msgRe() {                                 // built on first use (the names come from the config)
    if (msgRes) return msgRes;
    const names = uniq(normalize(FULL).split(' ').filter((w) => w.length > 2)).join('|') || 'owner';
    const who = `(?:him|them|the (?:owner|developer|dev|creator|author)|(?:mr |sir |kuya )?(?:${names})(?: (?:${names}))*)`;
    const det = '(?: (?:a|an|my|some|this|the|one|quick|little|short|small|nice|private|anonymous))';
    const ask = new RegExp([
      // send / leave / drop… (him) a message, a note, feedback, a review…
      `\\b(?:send|leave|drop|pass|shoot|post)(?: (?:${who}|it))?${det}* (?:messages?|msgs?|notes?|dms?|pms?|feedback|comments?|reviews?|shout ?outs?)\\b`,
      `\\bgive(?: ${who})?${det}* (?:messages?|notes?|feedback|shout ?outs?)\\b|\\bwrite(?: ${who})?${det}+ (?:messages?|msgs?|notes?)\\b`,
      `\\b(?:send|leave|drop) (?:a |some |my )?suggestions?\\b|\\bdrop (?:${who} )?a line\\b`,
      // message / dm / talk to… him or the owner by name
      `\\b(?:message|msg|dm|pm|ping|talk to|talk with|speak to|speak with|chat with|write to) ${who}\\b`,
      `\\b(?:say|send) (?:hi|hello|thanks|thank you|something|my regards|regards|greetings) to ${who}\\b`,
      // tell him… / let Jhoncarlo know… (but not "tell him about", and "let him cook" is a meme)
      `^(?:(?:hey|hi|hello|yo|ok|okay) )?(?:(?:can|could|would|will) (?:you|u) |please |pls |plz |kindly )*(?:tell ${who}|let ${who} know)\\b(?! about\\b)`,
      `\\b(?:contact|message) form\\b|^(?:messages?|feedback|leave a message|send a message|send feedback|leave feedback|suggestion box|guest ?book)$`
    ].join('|'));
    // "can you give feedback on my code?" asks for HIS opinion: not a message for the owner, unless the owner is named
    const forMe = /\b(?:can|could|would|will) (?:you|u) (?:please )?(?:give|leave|post|write|drop)\b/;
    const named = new RegExp(`\\b${who}\\b`);
    // Where the message itself sits in what they typed (in their own words, case and all)
    const whoText = who.replace(/ /g, '\\s+');
    const tell = [
      /\b(?:saying|that says|which says)\b[\s:,–—-]*(.+)$/i,
      /\b(?:message|msg|note|dm|pm|mensahe)\b[^:]{0,50}:\s*(.+)$/i,
      new RegExp(`\\b(?:tell\\s+${whoText}|let\\s+${whoText}\\s+know)\\b(?!\\s+about\\b)[\\s,:–—-]*(?:that\\b[\\s,:]*)?(.+)$`, 'i'),
      new RegExp(`\\b(?:message|msg|dm|pm|ping|write to)\\s+${whoText}\\s*(?::\\s*|\\s+that\\s+)(.+)$`, 'i'),
      /\b(?:paki ?sabi(?:han)?|sabihin mo|sabihan mo|paki ?parating|iparating mo)\b(?:\s+(?:po|naman|nga))*(?:\s+(?:sa\s+(?:kanya|kaniya)|kay\s+\S+(?:\s+\S+)?|kina\s+\S+))?\s+(?:na|that)\b[\s,:]*(.+)$/i
    ];
    return (msgRes = { ask, forMe, named, tell });
  }
  const msgAsk = (s) => { const m = msgRe(); return m.ask.test(s) && !(m.forMe.test(s) && !m.named.test(s)); };   // (on normalized text)
  function msgPrefill(said) {
    const s = String(said || '').replace(/\s+/g, ' ').trim();
    for (const re of msgRe().tell) {
      const m = s.match(re);
      if (!m) continue;
      const t = m[1].trim().replace(/^["“'‘]+|["”'’]+$/g, '').replace(/[\s,]+(?:please|pls|po|for me|thanks|thank you)[.!?]*$/i, '').trim();
      if (t.length < 2 || /^(?:that|na|about)$/i.test(t)) continue;
      return (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, MSG_MAX);
    }
    return '';
  }
  function hMessage(prefill) {
    ctx.last = { kind: 'message' };
    if (!MSG_ON) {                                   // no Worker: the email it is
      if (!EMAIL) return hContact();
      return R(filAsked ? `Hindi ako makapagpasa ng mensahe mula rito, pero puwede mong i-email si ${FIRST}! 📧`
        : `I can't pass messages along from here, but you can email ${FIRST} directly! 📧`,
      [emailChip(), linkChip('✉️ Write an email', 'mailto:' + EMAIL)], [], 'sympathy');
    }
    const text = prefill
      ? (filAsked ? 'Sige! ✉️ Naisulat ko na para sa iyo: basahin mo muna, tapos pindutin ang **Send**.'
        : `Got it! ✉️ I wrote that down for you: check it, then hit **Send** and it goes straight to ${FIRST}.`)
      : filAsked ? pick([`Sige! ✉️ Isulat mo sa ibaba ang mensahe mo para kay ${FIRST}, at ipapadala ko.`,
        `Oo naman! 💌 I-type mo lang sa ibaba, at diretso itong makakarating kay ${FIRST}.`])
        : pick([`Sure! ✉️ Write your message for ${FIRST} below and I'll deliver it.`, `Of course! 💌 Type it below and it goes straight to ${FIRST}.`]);
    return R(text, [], [{ do: 'compose', text: prefill || '' }], 'eagerness');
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
  // The résumé (app.js finds it in assets/resume/). On computers he opens it right in the page; elsewhere it opens in
  // a new tab, which a browser only allows from a real tap, so he hands over a button for it.
  const cvInfo = () => (P.resume ? P.resume.info() : null);
  function resumeChip(label) {
    const cv = cvInfo();
    if (!cv) return null;
    label = label || (cv.type === 'doc' ? '📄 Download the résumé' : '📄 Open the résumé');
    return cv.inViewer ? { label, act: { do: 'resume' } } : { label, href: cv.href, download: cv.type === 'doc' };
  }
  function hResume() {
    const cv = cvInfo();
    if (cv) {
      if (cv.inViewer) return R(`📄 Here's ${FIRST}'s résumé — opening it for you!`, [resumeChip('📄 Open it again'), CHIP.contact, CHIP.projects], [{ do: 'resume' }], 'pride');
      return R(`📄 Here's ${FIRST}'s résumé — ${tap} the button below to ${cv.type === 'doc' ? 'download' : 'open'} it.`, [resumeChip(), CHIP.contact, CHIP.projects], [], 'pride');
    }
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
    return withAsk(R(`📊 By the numbers:\n${STATS.map((s) => `• **${s.value}${s.suffix || ''}** ${String(s.label).toLowerCase()}`).join('\n')}`,
      [CHIP.creds], [{ do: 'el', sel: '#stats', section: 'about' }], 'pride'), 'Want to see some of those projects?', () => hProjects(), 'Yes, show me');
  }
  function hFocus() {
    let t = INFO.Focus ? `🎯 ${FIRST}'s focus: **${INFO.Focus}**.` : `🎯 ${FIRST}: **${ROLE}**.`;
    if (ROLES.length > 1) t += `\nRoles: ${joinList(ROLES)}.`;
    if (C.tagline) t += `\n“${C.tagline}”`;
    return withAsk(R(t, [CHIP.projects], [{ do: 'section', id: 'home' }], 'determination'), 'Want to see the skills behind that?', () => hSkills(), 'Show the skills');
  }
  function hSite() {
    const r = R('✨ This portfolio is built with **Three.js**, custom **GLSL shaders** and plain JavaScript — no frameworks. ' +
      'The misty valley, waterfall, fireflies and floating laptop are all generated in code, and the skills globe places items on a Fibonacci sphere.',
    [CHIP.projects, CHIP.contact], [], 'pride');
    return window.PortfolioScene ? withAsk(r, 'Want to see it move? I can spin the laptop for you.', () => hLaptop(), '🌀 Spin it!') : r;
  }
  function hName() {
    return R(`This is the portfolio of **${FULL}** — ${ROLE}${LOCATION ? ` from ${LOCATION}` : ''}.`, [CHIP.about, CHIP.contact], [{ do: 'section', id: 'home' }]);
  }
  function hPersonal() {
    return R(`That's not something the site covers 🙂 — but ${FIRST} is happy to chat${EMAIL ? `: **${EMAIL}**` : ' (see the contact section)'}.`,
      [emailChip(), CHIP.about]);
  }
  function hCompliment() {
    return withAsk(R(pick([`Thank you! 😊 I'll pass that on to ${FIRST}.`, `That's kind — ${FIRST} put a lot of care into this. 🙌`, 'Appreciate it! ✨']),
      [CHIP.contact], [], 'gratitude'), 'Want to see how it was built?', () => hSite(), 'Yes, how?');
  }
  function hInfo(key) {
    if (key === 'Email') return hEmail();
    if (key === 'Phone') return hPhone();
    if (key === 'Location') return hLocation();
    return R(`**${key}:** ${INFO[key]}`, [CHIP.about, CHIP.contact], [{ do: 'info', key }]);
  }

  function hIdentity() {
    const brain = AI_ON ? 'I think with Claude (Anthropic), and I know this portfolio inside out' : 'I run entirely in your browser (no AI service, nothing is sent anywhere)';
    return R(`I'm **${BOT_NAME}** — the little round guide who lives in ${FIRST}'s portfolio. 😄 ${brain}. I can:\n` +
      `• fly you to anything and explain it — or give you a hands-free tour\n• answer ${AI_ON ? 'just about any question' : 'questions about skills, projects and experience'}\n` +
      `• tell jokes and fun facts, play games, and show over a hundred feelings\n• ride my broom, do tricks 🧹, paint ${FIRST}'s photo 🎨 and write code 💻\n• throw the logo around when nobody's looking 🤫\n• help you get in touch`,
      [CHIP.tour, CHIP.about, funChip()], [], 'enthusiasm');
  }
  /* ---------- Filipino and Taglish ----------
     The built-in brain thinks in English, so a Filipino or Taglish message is turned into the English it knows first:
     whole phrases ("ipakita mo", "sino si", "paano ko siya makokontak"), then words ("kasanayan" → skills), and the
     little words that only hold a sentence together are dropped. Claude gets the visitor's own words, and answers in
     their language. */
  const FIL_HINT = /\b(nga|ano|anong|anu|sino|saan|paano|pano|bakit|ilan|ipakita|pakita|patingin|siya|sya|niya|nya|naman|po|opo|mga|yung|ung|ang|ng|ko|mo|ako|ikaw|tayo|natin|kasanayan|proyekto|trabaho|karanasan|basahin|tumahimik|kumanta|sumayaw|sayaw|maglaro|laro|biro|dalhin|punta|pumunta|tara|gusto|pwede|puwede|paki|kanya|kaniya|maglakad|lakad|tumakbo|takbo|paikutin|ikutin|pangalan|mensahe|sabi|pakisabi|pakisabihan|sabihin|sabihan|iparating|pakiparating|iwan|iiwan|iwanan|padala|magpadala|ipadala|padalhan|sulat|itapon|ihagis|hilahin|hilain|kunin|nakawin|buhatin|pinturahan|pintahan|ipinta|magpinta|iguhit|gumuhit|iguhitan|letra|titik|pindutan|bigote|litrato|larawan)\b/;
  const FIL_PHRASES = [
    [/^(ano|anong|anu) (ang |ung |yung )?(kaya mong gawin|kaya mo|pwede mong gawin|puwede mong gawin|magagawa mo)\b.*$/, 'what can you do'],
    [/\b(sino|cno) ka( ba)?\b/, 'who are you'],
    // a question for him: "pakisabi naman kung ano…", "sabihin mo sa akin…", "sabihan mo ako kung…"
    [/\b(sabihan mo (ako|kami)\b|(paki ?sabi|sabihin mo)( (po|naman|nga))*( (sa akin|sakin|sa amin|samin)\b|(?= (kung|ano|anong|anu|sino|saan|san|paano|pano|bakit|ilan|ilang|kailan|alin)\b)))/, 'tell me'],
    // a message for the owner: "pakisabi kay Jhoncarlo na…", "mag-iwan ng mensahe", "magpadala ng mensahe", "i-message"
    [/\b(paki ?sabi(han)?|sabihin mo|sabihan mo|paki ?parating|iparating mo)( (po|naman|nga))*( sa (kanya|kaniya))?( (kay|kina))?\b/, 'tell him'],
    [/\b(mag ?iwan|mag iiwan|iiwan|iwanan|iwan)( (ako|ko|kita|po|lang|ka|na))*( (ng|nang))? (mensahe|message|msg|sulat|note|feedback)\b/, 'leave a message'],
    [/\b(mag ?padala|magpapadala|padalhan|ipadala|mag ?send|i ?send)( (ako|ko|kita|po|lang|mo|ka|siya|sya|na))*( (ng|nang))? (mensahe|message|msg|sulat|dm)\b/, 'send a message'],
    [/\b(i ?message|i ?dm|mag ?message|mag ?dm)\b/, 'message him'],
    [/\b(sino|cno) (ba )?(si|c) /, 'who is '],
    // "gwapo ba siya?", "ang pogi niya": the photo gets judged ("siya" and "niya" are dropped as glue below)
    [/\b(ang )?(gwapo|guwapo|pogi|poge|cute)( (ba|naman|nga|po|talaga|din|rin))* (siya|sya|niya|nya)\b/, 'is he handsome'],
    [/\b(ilibot mo ako|i libot mo ako|ilibot mo kami|libutin natin|ikot tayo|tour tayo|samahan mo ako)\b/, 'give me the tour'],
    [/\b(magbiro ka|mag joke ka|joke ka( naman)?|bigyan mo ako ng biro|patawanin mo ako)\b/, 'tell me a joke'],
    [/\b(batiin mo|kumustahin mo|kamustahin mo)( (naman|nga|po|ulit|muli))* (ako|kami)\b|\b(bumati|mag ?hello|mag ?hi) ka\b/, 'say hello to me'],
    [/\b(maglaro tayo|laro tayo|tara laro|tara maglaro)\b/, 'lets play a game'],
    [/\b(kumanta ka|kanta ka|kantahan mo ako|kumanta ka naman)\b/, 'sing a song'],
    [/\b(sumayaw ka|sayaw ka|sumayaw ka naman)\b/, 'dance'],
    [/\b(maglakad ka|lakad ka|lumakad ka|mag lakad ka|maglakad lakad|maglakad)\b/, 'walk'],
    [/\b(tumakbo ka|takbo ka|tumakbo)\b/, 'run'],
    [/\b(paikutin mo|paikutin|ikutin mo|ikutin|iikot mo)\b/, 'spin'],
    [/^(pwede |puwede |paki ?)?(basahin mo|basa mo|ikaw na (ang )?magbasa|ayoko(ng)? magbasa|ayaw ko(ng)? magbasa|tamad ako(ng)? magbasa)\b.*$/, 'read it to me'],
    [/^(tumahimik ka|tahimik ka|tumahimik)\b.*$/, 'be quiet'],
    [/\b(paano|pano) (ko |kita |ba )*(siya |sya |sila )?(makokontak|makontak|ma contact|macontact|kokontakin|maabot)\b|\b(paano|pano) (makipag ugnayan|kumontak)\b/, 'how can i contact him'],
    [/\b(taga saan|tagasaan|taga san) (siya|sya|si \w+)\b|\b(saan|san) (siya|sya) (nakatira|galing|nakabase)\b/, 'where is he based'],
    [/\b((saan|san) )?(siya |sya |ba |po )*(nag ?aral|nag aaral|nagaaral|nag ?tapos|grumaduate|nag graduate)\b/, 'education'],
    [/\b(ilang taon|ilan taon) (na )?(siya|sya)\b/, 'how old is he'],
    [/\b(magaling|galing) (ba )?(siya |sya )?(sa|mag) /, 'how good is he at '],
    [/\b(isa akong|ako ay isang|ako ay|ako si|ako yung) (recruiter|hr|employer|hiring manager)\b/, 'i am a $2'],
    [/\b(ipakita mo|pakita mo|ipakita|pakita|patingin( ng)?|patingin naman ng|tingnan natin( ang)?)\b/, 'show me'],
    [/\b(dalhin mo ako sa|dalhin mo ko sa|punta tayo sa|pumunta tayo sa|pumunta sa|tara sa|puntahan natin( ang)?|puntahan( ang)?)\b/, 'go to'],
    // his hands and his brush: "itapon mo ang logo", "hilahin mo ang pamagat", "kunin mo ang litrato", "pinturahan mo siya", "gumuhit ka ng pusa"
    [/\b(itapon|ihagis|ibato)( (mo|natin|nga|naman))*\b/, 'throw'], [/\b(hilahin|hilain|hatakin|kaladkarin)( (mo|natin|nga|naman))*\b/, 'drag'],
    [/\b(kunin|nakawin|buhatin|dalhin|hiramin)( (mo|natin|nga|naman))*\b/, 'take'],
    [/\b(pinturahan|pintahan|ipinta|magpinta|i ?paint|mag ?paint)( (mo|ka|natin|nga|naman|tayo))*( (siya|sya))?\b/, 'paint'],
    [/\b(iguhit|iguhitan|gumuhit|magguhit|mag ?drawing|i ?drawing|mag ?drowing|drowingan)( (mo|ka|natin|nga|naman|tayo|ako))*\b/, 'draw'],
    [/\b(mag ?code|mag ?coding|mag ?program)( (ka|tayo|nga|naman|po))*\b/, 'write some code'],
    [/\b(anong|ano ang|ano ung|ano yung|ano|anu)\b/, 'what'], [/\b(paano|pano)\b/, 'how'], [/\bsaan\b|\bsan(?= (siya|sya|ka|ba|po|nag|galing|nakatira|ang|ung|yung)\b)/, 'where'],
    [/\bbakit\b/, 'why'], [/\b(ilan|ilang)\b/, 'how many'], [/\b(gusto ko|gusto kong|gusto ko ng)\b/, 'i want'],
    [/\b(pwede|puwede) (ba|bang|mo)\b/, 'can you']
  ];
  const FIL_WORD = { kasanayan: 'skills', abilidad: 'skills', galing: 'skills', proyekto: 'projects', gawa: 'projects', trabaho: 'work',
    karanasan: 'experience', paaralan: 'school', eskwelahan: 'school', eskwela: 'school', kolehiyo: 'college', pinag: '', aralan: 'education',
    nag: '', aaral: 'education', aral: 'education', sertipiko: 'certificate', tirahan: 'location', telepono: 'phone', numero: 'number', edad: 'age',
    pangalan: 'name', larawan: 'pictures', litrato: 'pictures', wika: 'languages', lenggwahe: 'languages', biro: 'joke', laro: 'game',
    letra: 'letters', titik: 'letters', pindutan: 'buttons', pamagat: 'title', bigote: 'moustache', korona: 'crown', salamin: 'glasses', pusa: 'cat', bituin: 'star',
    puso: 'heart', paruparo: 'butterfly', kanta: 'song', tungkol: 'about', salamat: 'thanks', oo: 'yes', hindi: 'no', lakad: 'walk', takbo: 'run', sayaw: 'dance', ikot: 'spin' };
  const FIL_GLUE = new Set(['ba', 'naman', 'nga', 'po', 'ho', 'mo', 'ko', 'niya', 'nya', 'nila', 'ang', 'ng', 'nang', 'mga', 'yung', 'ung',
    'si', 'kay', 'sa', 'na', 'pa', 'lang', 'din', 'rin', 'ito', 'iyan', 'yan', 'dito', 'siya', 'sya', 'ka', 'kayo', 'natin', 'namin',
    'ni', 'ay', 'kanya', 'kaniya', 'kanyang', 'kaniyang', 'niyang', 'nyang', 'akin', 'sakin', 'mong', 'kong', 'daw', 'raw', 'kasi', 'eh']);
  // Is the visitor writing in Filipino? English is the default: one short word that also turns up in English
  // ("ng-model", "PO box", "Tara", "with gusto") isn't enough on its own, a clearly Filipino word or two of them are.
  const FIL_SHY = new Set(['ang', 'ng', 'ko', 'mo', 'po', 'tara', 'gusto', 'ilan', 'yung']);
  const FIL_HINT_ALL = new RegExp(FIL_HINT.source, 'g');
  function filWrites(t) {
    const hits = uniq(String(t || '').match(FIL_HINT_ALL) || []);
    return hits.some((w) => !FIL_SHY.has(w)) || hits.length >= 2;
  }
  function fromFilipino(text) {
    let t = normalize(text);
    if (!FIL_HINT.test(t) || GREETING.test(t) && t.split(' ').length <= 3) return text;   // English, or a Filipino hello (already known)
    FIL_PHRASES.forEach(([re, en]) => { t = t.replace(re, en); });
    const out = t.split(' ').map((w) => (w in FIL_WORD ? FIL_WORD[w] : w)).filter((w) => w && !FIL_GLUE.has(w));
    return out.length ? out.join(' ') : text;
  }

  /* ---------- Recruiter mode: everything a recruiter needs, in one message ---------- */
  function hRecruiter() {
    ctx.last = { kind: 'recruiter' };
    const some = someSkills(6).map((s) => s.name), more = SKILLS.filter((s) => s && s.name).length - some.length, real = PROJECTS.filter((p) => p && p.title);
    const work = TIMELINE.filter((t) => t && t.title && t.type === 'work'), edu = TIMELINE.find((t) => t && t.title && t.type !== 'work');
    const n = credCounts(), year = (y) => { const m = String(y || '').match(/\b(?:19|20)\d{2}\b/); return m ? ` (${m[0]})` : ''; };
    const L = [`💼 **Recruiter summary: ${FULL}**`, `• **Role:** ${ROLE}${INFO.Focus ? `, focused on ${INFO.Focus}` : ''}`];
    if (INFO.Education || edu) L.push(`• **Education:** ${INFO.Education || edu.title}`);
    if (work.length) L.push(`• **Experience:** ${joinList(work.slice(0, 2).map((t) => `${t.title}${t.place ? ` at ${t.place.split(' — ')[0]}` : ''}${year(t.year)}`))}`);
    if (some.length) L.push(`• **Skills:** ${more > 0 ? `${some.join(', ')} and ${more} more` : joinList(some)}`);
    L.push(`• **Projects:** ${real.length ? joinList(real.slice(0, 3).map((p) => p.title)) : 'featured projects coming soon'}`);
    if (n.certificates + n.diplomas) L.push(`• **Credentials:** ${joinList([n.certificates ? plural(n.certificates, 'certificate') : '', n.diplomas ? plural(n.diplomas, 'diploma') : ''].filter(Boolean))}`);
    if (LOCATION) L.push(`• **Based in:** ${LOCATION}`);
    if (INFO.Languages) L.push(`• **Languages:** ${INFO.Languages}`);
    L.push(`• **Availability:** ${C.status || 'open to opportunities: just ask'}`);
    if (EMAIL) L.push(`• **Contact:** ${EMAIL}`);
    return withAsk(R(L.join('\n'), [resumeChip('📄 Résumé'), emailChip(), sayChip('🎯 Best project for me', 'Recommend a project'), CHIP.skills], [], 'confidence'),
      cvInfo() ? `Want the full résumé? 📄` : `Want me to copy ${FIRST}'s email so you can reach out? 📋`,
      cvInfo() ? () => hResume() : (EMAIL ? () => R(null, [], [{ do: 'copy', text: EMAIL, what: 'email address' }]) : null));
  }

  /* ---------- Project recommendation: the best match for what the visitor is into ---------- */
  const INTERESTS = [                                // an interest → words that point to it in a project
    ['AI', ['ai', 'artificial', 'intelligence', 'machine', 'learning', 'ml', 'llm', 'claude', 'gpt', 'chatbot', 'bot', 'prompt', 'automation', 'agent', 'neural']],
    ['web', ['web', 'website', 'site', 'html', 'css', 'javascript', 'js', 'frontend', 'react', 'threejs', 'webgl', 'landing', 'page']],
    ['design', ['design', 'ui', 'ux', 'uiux', 'figma', 'interface', 'animation', 'creative', 'visual']],
    ['data', ['data', 'database', 'sql', 'mysql', 'python', 'analytics', 'dashboard', 'excel', 'spreadsheet', 'entry']],
    ['backend', ['backend', 'api', 'server', 'node', 'php', 'cloud', 'worker', 'integration']],
    ['games', ['game', 'games', 'gaming', '3d', 'unity', 'interactive', 'puzzle']],
    ['mobile', ['mobile', 'android', 'ios', 'app', 'flutter', 'kotlin']]
  ];
  const projectWords = (p) => normalize([p.title, p.description, (p.tags || []).join(' ')].join(' ')).split(' ');
  function interestsIn(q) {
    const words = new Set(q.raw.split(' ').concat(q.toks));
    return INTERESTS.filter(([, w]) => w.some((x) => words.has(x)));
  }
  function hRecommend(q) {
    q = q || EMPTY;
    ctx.last = { kind: 'recommend' };
    const want = interestsIn(q), real = PROJECTS.map((p, i) => [p, i]).filter(([p]) => p && p.title);
    const asks = INTERESTS.slice(0, 4).map(([name]) => sayChip(name === 'AI' ? '🤖 AI' : name === 'web' ? '🌐 Web' : name === 'design' ? '🎨 Design' : '📊 Data',
      `Recommend a project about ${name}`));
    if (!real.length) {                              // no projects yet: the skills that match instead
      const skills = want.length ? SKILLS.filter((s) => s && s.name && want.some(([, w]) => w.some((x) => normalize(s.name + ' ' + (s.group || '')).split(' ').includes(x)))) : [];
      if (skills.length) {
        return R(`${FIRST}'s featured projects are coming soon 🚧, but for **${want.map(([n]) => n).join(' & ')}** you'll like these skills: ` +
          `${joinList(skills.slice(0, 4).map((s) => `**${s.name}**`))}.`, [CHIP.skills, sayChip('💼 Recruiter summary', 'Recruiter mode'), CHIP.contact],
        [{ do: 'skill', name: skills[0].name }], 'enthusiasm');
      }
      if (want.length) {
        return R(`${FIRST}'s featured projects are coming soon 🚧, and nothing here is about **${want.map(([n]) => n).join(' & ')}** yet. ` +
          `Want to see what ${FIRST} works with instead?`, [CHIP.skills, sayChip('💼 Recruiter summary', 'Recruiter mode')].concat(asks.slice(0, 2)), [], 'sympathy');
      }
      return R(`${FIRST}'s featured projects are coming soon 🚧. Tell me what you're into (AI, web, design…) and I'll point you to the skills that match!`,
        asks.concat(CHIP.skills), [], 'anticipation');
    }
    if (!want.length) {
      return R("I'd love to pick one for you! 🎯 What are you into?", asks.concat(sayChip('Surprise me!', 'Show me the first project')), [], 'curiosity');
    }
    const scored = real.map(([p, i]) => {
      const words = new Set(projectWords(p)), tags = (p.tags || []).map((t) => normalize(t));
      let s = 0;
      want.forEach(([, w]) => w.forEach((x) => { if (tags.some((t) => t.split(' ').includes(x))) s += 3; else if (words.has(x)) s += 1; }));
      return { p, i, s };
    }).sort((a, b) => b.s - a.s);
    const best = scored[0], also = scored.slice(1).filter((x) => x.s > 0).slice(0, 2);
    if (!best.s) {
      return R(`None of ${FIRST}'s projects is about **${want.map(([n]) => n).join(' & ')}** yet, but **${best.p.title}** is a great place to start! ✨`,
        [sayChip('Show me all projects', 'Show me the projects'), CHIP.contact], [{ do: 'project', index: best.i }], 'optimism');
    }
    return R(`Into **${want.map(([n]) => n).join(' & ')}**? Then check out **${best.p.title}** 🎯${best.p.description ? `: ${clip(best.p.description, 150)}` : ''}`,
      also.map((x) => sayChip(clip(x.p.title, 30), `Tell me about ${x.p.title}`)).concat(sayChip('Show me all projects', 'Show me the projects')),
      [{ do: 'project', index: best.i }], 'excitement');
  }

  /* ---------- Slash commands: /skills, /projects, /resume, /contact, /help… ---------- */
  const SLASH = [                                    // [command, what it means, shown in /help]
    ['help', '', 'everything I understand'], ['skills', 'What are the skills?', 'skills & tools'], ['projects', 'Show me the projects', 'the projects'],
    ['resume', 'Show me the résumé', 'the résumé'], ['contact', 'How can I get in touch?', 'how to get in touch'],
    ['about', `Tell me about ${FIRST}`, `who ${FIRST} is`], ['recruiter', 'Recruiter mode', 'a summary for recruiters'],
    ['recommend', 'Recommend a project', 'the best project for you'], ['tour', 'Give me the tour', 'the guided tour'],
    ['listen', 'Read it to me', 'I read everything out loud'], ['mute', 'Mute', 'no sounds'], ['unmute', 'Unmute', 'sounds back on'],
    ['journey', 'Show the journey', 'education & experience'], ['certificates', 'Show the certificates', 'certificates & diplomas'],
    ['email', 'Copy the email', 'copy the email address'], ['games', "Let's play a game", 'games'], ['joke', 'Tell me a joke', 'a joke'],
    ['paint', `Paint ${FIRST}'s photo`, `I paint ${FIRST}'s photo`], ['draw', 'Draw something', 'I draw something in the air'], ['code', 'Write some code', 'I write a program, live'],
    ['message', `Send ${FIRST} a message`, `send ${FIRST} a message`],
    ['secrets', 'Secrets', 'the hidden secrets you found'], ['privacy', 'Privacy', 'what I keep track of'], ['clear', 'Clear', 'a fresh start']
  ];
  const SLASH_ALIAS = { cv: 'resume', 'résumé': 'resume', hire: 'recruiter', recruit: 'recruiter', certs: 'certificates', mail: 'email', commands: 'help', eggs: 'secrets', read: 'listen', reset: 'clear',
    msg: 'message', dm: 'message', feedback: 'message', note: 'message' };
  // "/skills" → what it stands for; "/rec ai" → "Recommend a project about ai"; null = not a slash command
  function slashText(text) {
    const m = String(text || '').trim().match(/^\/\s*([^\s/]*)\s*(.*)$/);
    if (!m) return null;
    const word = SLASH_ALIAS[m[1].toLowerCase()] || m[1].toLowerCase();
    const hits = SLASH.filter(([c]) => c === word).concat(word ? SLASH.filter(([c]) => c !== word && c.startsWith(word)) : []);
    if (!word || !hits.length) return { help: true, typed: m[1] };                 // "/" or an unknown one: the list
    if (hits[0][0] !== word && hits.length > 1) return { help: true, typed: m[1], some: hits.map(([c]) => c) };   // "/rec": which one?
    const [cmd, means] = hits[0];
    if (cmd === 'help') return { help: true };
    return { cmd, text: cmd === 'recommend' && m[2] ? `${means} about ${m[2]}` : means, arg: m[2] };   // ("/message Hi!" keeps "Hi!")
  }
  function hSlash(typed, some) {
    if (some) return R(`Did you mean ${joinList(some.map((c) => `**/${c}**`)).replace(/ and /, ' or ')}? 🤔`, some.map((c) => ({ label: '/' + c, say: '/' + c })), [], 'curiosity');
    const list = SLASH.map(([c, , what]) => `• **/${c}** — ${what}`).join('\n');
    return R(`${typed ? `I don't know “/${clip(typed, 20)}” 🤔 ` : ''}⌨️ **Shortcuts** you can type:\n${list}`,
      ['skills', 'projects', 'resume', 'contact', 'recruiter'].map((c) => ({ label: '/' + c, say: '/' + c })), [], 'eagerness');
  }
  // While the visitor types "/…": the matching commands, ready to tap
  const cmdBox = document.createElement('div');
  function showCmds() {
    const v = input.value, m = v.match(/^\/(\S*)$/);
    cmdBox.textContent = '';
    if (!m) { cmdBox.hidden = true; return; }
    const w = m[1].toLowerCase();
    SLASH.filter(([c]) => c.startsWith(w)).slice(0, 8).forEach(([c, , what]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chat-cmd';
      b.innerHTML = `<span class="mono">/${c}</span> ${esc(what)}`;
      b.addEventListener('click', () => { input.value = ''; showCmds(); sendBtn.disabled = true; converse('/' + c); input.focus({ preventScroll: true }); });
      cmdBox.appendChild(b);
    });
    cmdBox.hidden = !cmdBox.childElementCount;
  }

  /* ---------- Secrets (Easter eggs): found ones are remembered on this device ---------- */
  const EGG_KEY = 'portfolio-chat-eggs';
  const SECRETS = [
    ['konami', 'An old-school cheat code works on this page… ⬆️⬆️⬇️⬇️'],
    ['sudo', 'Try talking to me like a Linux admin. 🐧'],
    ['hello-world', "Every programmer's very first words. 👶"],
    ['life', 'Ask me the meaning of life. 🌌'],
    ['party', 'I love a good party. 🌈'],
    ['tickle', "Click me while I'm sitting in the chat header… I'm ticklish. 🤭"],
    ['caught', 'Grab me in the middle of a broom trick. 🧹'],
    ['fling', 'Drag me and throw me across the screen. 🚀'],
    ['letters', 'Click the big name at the top of the page. 🔤'],
    ['pet', 'Pet me: stroke your pointer back and forth over me, gently. 🫳'],
    ['overheat', 'Tickle me too many times in a row and I might overheat. 🔥'],
    ['inspect', 'Developers love to right-click things. Try it on me. 🔍'],
    ['dvd', 'Ask for the DVD screensaver… and hope I hit the corner. 📀']
  ];
  const eggs = new Set((() => { try { return JSON.parse(localStorage.getItem(EGG_KEY) || '[]'); } catch (e) { return []; } })());
  function found(id) {                               // a secret found: a little fanfare (the first time only)
    if (eggs.has(id) || !SECRETS.some(([k]) => k === id)) return;
    eggs.add(id);
    try { localStorage.setItem(EGG_KEY, JSON.stringify(Array.from(eggs))); } catch (e) { /* private mode */ }
    track('egg', id);
    const all = eggs.size >= SECRETS.length;
    setTimeout(() => {
      shout(all ? `🏆 All ${SECRETS.length} secrets found!` : `🥚 Secret found! ${eggs.size}/${SECRETS.length}`, 2600);
      puff(all ? ['🏆', '🎉', '✨'] : ['🥚', '✨'], all ? 6 : 3);
    }, 900);
  }
  function hSecrets() {
    const left = SECRETS.filter(([k]) => !eggs.has(k));
    if (!left.length) return R(`🏆 You found all **${SECRETS.length}** secrets! You know this portfolio better than I do. 😄`, [funChip(), CHIP.projects], [], 'triumph');
    return R(`🥚 You've found **${eggs.size} of ${SECRETS.length}** secrets so far${eggs.size ? '. Nice!' : '.'} A few hints:\n` +
      left.slice(0, 3).map(([, hint]) => `• ${hint}`).join('\n'), [funChip(), sayChip('Do a trick 🧹', 'Do a trick')], [], 'mischief');
  }
  const KONAMI = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright', 'b', 'a'];
  let konamiAt = 0;
  document.addEventListener('keydown', (e) => {
    const k = String(e.key || '').toLowerCase();
    konamiAt = k === KONAMI[konamiAt] ? konamiAt + 1 : k === KONAMI[0] ? 1 : 0;
    if (konamiAt < KONAMI.length) return;
    konamiAt = 0;
    ezDo(EZ('party', { quiet: true }));
    shout('🎮 Cheat code accepted!', 2200);
    found('konami');
  });

  /* ---------- Visitor analytics: anonymous counts only ----------
     What visitors ask about (the topic, never what they typed), which sections they view and ask for, and which
     features they use: sent in one small batch when they leave, to the same Cloudflare Worker as the AI brain.
     No names, no message text, no cookies and no ID; nothing at all when the browser asks not to be tracked. */
  const TRACK_ON = AI_ON && BOT.analytics !== false && !(navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true);
  const TRACK_URL = String(AI.endpoint || '').trim().replace(/\/+$/, '') + '/event';
  const tally = new Map(), viewed = new Set();
  function track(kind, name) {
    if (!TRACK_ON) return;
    name = String(name || '').toLowerCase().replace(/[^a-z0-9:_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    if (!name) return;
    const k = kind + '|' + name;
    tally.set(k, Math.min(20, (tally.get(k) || 0) + 1));
  }
  function sendTally() {
    if (!tally.size) return;
    const body = JSON.stringify({ e: Array.from(tally, ([k, n]) => k.split('|').concat(n)).slice(0, 60) });
    tally.clear();
    try { if (navigator.sendBeacon && navigator.sendBeacon(TRACK_URL, new Blob([body], { type: 'text/plain' }))) return; } catch (e) { /* send it another way */ }
    try { fetch(TRACK_URL, { method: 'POST', body, keepalive: true, credentials: 'omit', headers: { 'Content-Type': 'text/plain' } }).catch(() => {}); } catch (e) { /* offline */ }
  }
  if (TRACK_ON) {
    addEventListener('pagehide', sendTally);
    document.addEventListener('visibilitychange', () => { if (document.hidden) sendTally(); });
  }
  const topicOf = (r) => (r && (r.topic || r.why)) || 'other';

  /* ---------- Family-friendly, and secrets kept safe ----------
     The same rules as the Worker's, checked here first: an explicit message gets a polite no and never leaves this
     device, and anything that looks like a password or a key is blanked out before a message goes anywhere. */
  const NSFW_RE = /\b(?:nudes?|nudity|naked(?! (?:eye|domain|pointer|function|truth)s?\b)|porn\w*|nsfw|hentai|xvideos|xnxx|xhamster|brazzers|chaturbate|onlyfans|sex|sexy|sexual\w*|sexting|horny|boobs?|boobies|tits|titties|dicks?|dickpics?|cocks?|pussy|penis|vagina|anal|blow ?jobs?|hand ?jobs?|cumshots?|orgasm\w*|masturbat\w*|erotic\w*|fetish\w*|strippers?|striptease|bdsm|milf|genitals?|nipples?|lingerie|rape|raping|incest|hubad|nakahubad|maghubad|kantot\w*|kinantot|kantutan|jakol\w*|salsal|libog|malibog|titi|burat|pekpek|iyot|chupa|tamod|bembang|hindot)\b/;
  const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };   // "s3x", "p0rn"
  const SPACED = /\b(?:[a-z][\s.*_-]+){2,}[a-z]\b/g;                                   // "n.s.f.w", "s e x"
  const explicitText = (s) => NSFW_RE.test(String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[013457@$]/g, (c) => LEET[c]).replace(SPACED, (m) => m.replace(/[\s.*_-]+/g, '')).replace(/([a-z])\1{2,}/g, '$1'));
  const SECRET_RES = [/\bsk-ant-[A-Za-z0-9_-]{8,}/g, /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/g, /\bezk_[A-Za-z0-9]{8,}/g, /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
    /\bgithub_pat_[A-Za-z0-9_]{20,}/g, /\bAKIA[0-9A-Z]{16}\b/g, /\bAIza[0-9A-Za-z_-]{30,}/g, /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
    /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g];
  // (a password only counts when it looks like one: with a digit or a symbol, so "my password is forgotten" is left alone)
  const PASSWORD_RE = /\b(pass(?:word|wd|code)|pwd)((?:\s+ko)?(?:\s+(?:is|ay)\s+|\s*[:=]\s*))(?=[^\s.,!?;:]*[\d@#$%^&*_+=~<>|\\/-])(\S+)/gi;
  function hideSecretsHere(s, label = '••••••') {
    let t = String(s == null ? '' : s);
    SECRET_RES.forEach((re) => { t = t.replace(re, label); });
    return t.replace(PASSWORD_RE, (m, word, sep) => word + sep + label);
  }
  const hasSecret = (s) => hideSecretsHere(s) !== String(s == null ? '' : s);
  const hKeepClean = () => R(filAsked ? 'Pang-pamilya lang po tayo dito! 🙈 Iba na lang: isang trick, isang kanta, o silipin natin ang mga project?'
    : "Let's keep things family-friendly here! 🙈 How about something fun instead: a trick, a song, or a look at the projects?",
  [sayChip('Do a trick 🧹', 'Do a trick'), sayChip('Sing a song 🎤', 'Sing a song'), CHIP.projects], [EZ('puff', { chars: ['🙈'] })], 'embarrassment');
  const hSecretShared = () => R(filAsked ? 'Teka! 🔒 Mukhang password o susi iyan, kaya tinakpan ko at hindi ko ipinadala kahit saan. Huwag mo itong ibahagi kahit kanino, pati sa akin!'
    : "Whoa, hold on! 🔒 That looks like a password or a key, so I blanked it out and didn't send it anywhere. Never share those with anyone, me included!",
  [CHIP.projects, sayChip('Privacy', 'Privacy')], [EZ('summon', { char: '🔒', ms: 2600 })], 'concern');

  function hPrivacy() {
    return R(`🔒 Here's what I keep track of:\n• **Your visits and the secrets you've found** stay on your own device.\n` +
      (TRACK_ON ? `• **Anonymous counts** go to ${FIRST}'s own server: the topic of each question (like “skills”, never what you typed), which sections get viewed, and which features get used. No names, no cookies, no ID.\n` : '') +
      (AI_ON ? "• **Typed questions** are answered by Claude, so please don't share private info here.\n" : "• **Everything I say** comes from this page. Nothing you type is sent anywhere.\n") +
      (MSG_ON ? `• **Messages you send ${FIRST}** go to ${FIRST}'s own inbox (and email), with the name or email you add, if any. They are never sent to Claude.\n` : '') +
      '• **Anything that looks like a password or a key** is blanked out right here, before a message goes anywhere, and explicit messages are never sent at all.\n' +
      (TRACK_ON ? 'Turn on “Do Not Track” in your browser and I count nothing at all.' : ''), [CHIP.projects, CHIP.contact], [], 'reassurance');
  }

  function hHelp() {
    const skill = (someSkills(2).pop() || {}).name || 'JavaScript';
    const project = (PROJECTS.find((p) => p && p.title) || {}).title;
    return R('Here\'s what you can ask me:\n' +
      '• **Show me around** — “give me the tour” (I do all the flying, and press the menu for you), “go to projects”, “back to top”\n' +
      `• **Questions** — “what are the skills?”, “where is ${FIRST} based?”${AI_ON ? ', or anything else at all' : ''}\n` +
      `• **Details** — “does ${FIRST} know ${skill}?”${project ? `, “tell me about ${project}”` : ''}${cvInfo() ? ', “show me the résumé”' : ''}\n` +
      '• **Fun** — “tell me a joke”, “let\'s play a game”, “sing a song about pizza”, “look proud”, “show me your faces”\n' +
      '• **Tricks** — “dance!”, “moonwalk”, “do the robot”, “walk around”, “run!”, “barrel roll”, “do a meme”, “the floor is lava”\n' +
      `• **Play with the page** — “spin ${FIRST}'s name”, “spin the laptop”, “spin the globe”, “flip the cards”, “page party”\n` +
      `• **Mischief** — “throw the letters”, “drag the title”, “take the logo with you”, “hide in the laptop”, “judge ${FIRST}'s photo”, “prank the name”, “shake the buttons”\n` +
      `• **Art & code** — “paint ${FIRST}'s photo”, “paint it in pop art”, “give ${FIRST} a crown”, “draw a cat”, “write some code”, “turn off gravity”\n` +
      '• **Listen** — “read it to me” (or 🎧) and I\'ll read everything out loud, the tour too\n' +
      (MSG_ON ? `• **Message ${FIRST}** — “send ${FIRST} a message”, “tell ${FIRST} that…” and I'll deliver it\n` : '') +
      `• **Filipino & Taglish** — “ipakita mo ang skills”, “sino si ${FIRST}?”, “paano ko siya makokontak?”${AI_ON ? ' (and other languages too: just write in yours)' : ''}\n` +
      '• **Shortcuts** — type “/” for commands like /skills, /projects, /resume, /recruiter\n' +
      '• **Colours** — “turn blue”, “party mode”; and “stay still” / “fly around”\n' +
      'You can also drag me around the screen (even mid-trick), or double-click an empty spot and I\'ll fly over 👀', [CHIP.tour, CHIP.projects, funChip(), CHIP.contact], [], 'eagerness');
  }
  // "good morning" at 9 pm gets a playful nudge; the visitor's clock decides what time it is
  const SAID_PART = { morning: 'morning', afternoon: 'afternoon', evening: 'evening', umaga: 'morning', tanghali: 'afternoon', hapon: 'afternoon', gabi: 'evening' };
  function timeHello(raw) {
    const m = raw.match(/^(?:good (morning|afternoon|evening)|magandang (umaga|tanghali|hapon|gabi|araw))\b/);
    if (!m) return '';
    const p = dayPart(), word = m[1] || m[2], tl = !!m[2];
    const rin = (w) => (/[aeiouwy]$/.test(w) ? 'rin' : 'din');
    if (word === 'araw') return `Magandang araw rin! ${p.emoji}`;
    const said = SAID_PART[word];
    const fits = said === p.key || (said === 'evening' && p.key === 'night') || (said === 'morning' && p.early);
    if (fits) {
      if (tl) return `Magandang ${word} ${rin(word)}! ${p.emoji}`;
      return said === 'morning' && p.early ? 'Good morning, early bird! 🦉' : `Good ${said} to you too! ${p.emoji}`;
    }
    const sooner = PARTS.indexOf(p.key) < PARTS.indexOf(said);     // "good evening" at 10 am: it's still morning
    if (tl) return `Magandang ${word}? 😄 ${p.tl.charAt(0).toUpperCase() + p.tl.slice(1)} ${sooner ? 'pa lang' : 'na'} sa orasan mo — pero hello pa rin! ${p.emoji}`;
    return `Good ${said}? 😄 It's ${sooner ? 'still' : 'already'} ${p.key === 'night' ? 'nighttime' : p.key} on your clock — but hello anyway! ${p.emoji}`;
  }
  function hGreeting(q) {
    const hi = timeHello(q.raw) || (/^(kumusta|kamusta|musta)/.test(q.raw) ? 'Mabuti naman, salamat! 😄'
      : `${pick(['Hey there! 👋', 'Hi! 👋', 'Hello! 👋'])} ${dayPart().wish}`);
    return R(`${hi} Where would you like to go? I can give you a quick tour, or jump straight to a section.`, mainChips(), [], 'delight');
  }
  function hThanks(q) {
    return R(`${/salamat/.test(q.raw) ? 'Walang anuman! 😊' : pick(["You're welcome! 😊", 'Anytime! 🙌', 'Happy to help! ✨'])} Anything else you'd like to see?`, mainChips(), [], 'gratitude');
  }
  function hBye(q) {
    return R(`${/paalam|ingat/.test(q.raw) ? 'Ingat! 👋' : `${pick(['Thanks for stopping by! 👋', 'Aww, leaving already? See you around! 👋'])} ${dayPart().bye}`}` +
      `${EMAIL ? ` If you'd like to reach ${FIRST}, it's **${EMAIL}**.` : ''}`, [emailChip()], [], 'bittersweet joy');
  }
  const hAck = () => R(pick(['😊 What would you like to see next?', 'Got it! Where to next?', 'Alright — anything else?']), mainChips());
  // He flies over and gives it a push (less motion: it just spins)
  function hLaptop() {
    const PS = window.PortfolioScene;
    if (!PS) return R("The 3D scene isn't running on this device, so there's no laptop to spin. 😅", mainChips());
    if (!reduceMotion && PS.where && PS.where().visible) return hTrick('spin-laptop');
    return R(pick(['Wheee! 🌀', 'One spin, coming right up! 🌀', 'Round and round it goes! 🌀']), [{ label: 'Again!', reply: hLaptop }, CHIP.built], [{ do: 'laptop' }]);
  }
  const hGlobe = () => (reduceMotion || !P.sphere ? R('Spinning the skills globe! 🌐', [CHIP.skills], [{ do: 'section', id: 'skills' }, { do: 'globe' }]) : hTrick('spin-globe'));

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
  const GREETING = /^(hi+|hello+|helo|hey+|heya|hiya|yo|sup|wassup|what up|howdy|greetings|hola|good (morning|afternoon|evening|day)|kumusta|kamusta|musta|magandang (umaga|tanghali|hapon|gabi|araw))\b/;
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
    // a message for the owner (before "tour", "recruiter" and the tricks: "leave him a note about the tour" is a message)
    ['message', { test: (s) => msgAsk(s) }, () => hMessage(msgPrefill(heard))],
    // his voice, the little chirps as he talks: off / back on (before "quiet", which is about explaining as you scroll)
    ['recruiter', /^(recruiter|recruiter mode|recruiter view|hr mode|hiring mode|for recruiters?|summary|quick summary)$|\b(i ?m|i am|we ?re|we are) (a |an |from )?(recruiter|recruiters|hiring manager|hr|headhunter|talent (scout|acquisition)|employer|hiring|company looking)\b|\b(recruiter|hiring|hr|employer) (summary|overview|view|mode)\b|\bwhy (should (i|we) )?hire\b|\bsummar(y|ize|ise) (of )?(his |the |your owner s )?(qualifications|profile|resume|cv|skills and experience)\b|\bqualifications\b|\b(tl ?dr|elevator pitch)\b/, () => hRecruiter()],
    ['recommend', /\brecommend\b|\bsuggest (a |me a |one |some )?projects?\b|\bwhich project (should|to|do you)\b|\b(best|top) project for me\b|\bwhat (project )?should i (see|look at|check( out)?)\b|^(i m|im|i am) (really |very |mostly |more )?(into|interested in)\b|\bprojects? (about|for|on|with) (ai|web|design|data|games?|mobile|backend)\b/, (q) => hRecommend(q)],
    ['secrets', /^(secrets?|easter eggs?|hidden (things|secrets|stuff)|any secrets|show (me )?(the )?secrets|achievements?)$|\b(easter eggs?|how many secrets|secrets? (found|left)|any secrets)\b/, () => hSecrets()],
    ['privacy', /^(privacy|tracking|cookies|my data)$|\b(privacy|what do you (track|collect|store|save|log)|do you (track|collect|store|save|log|spy)|are you (tracking|spying|recording)|personal (data|information|info) (safe|stored|collected))\b/, () => hPrivacy()],
    ['sudo', /^sudo\b/, () => R(pick(["Nice try! 😏 You're not in the sudoers file. This incident will be reported… to my broom. 🧹", 'Permission denied! 🔒 Only my broom has root access here.']), [sayChip('Any other secrets?', 'Secrets')], [{ do: 'egg', id: 'sudo' }], 'cheekiness')],
    ['life', /\bmeaning of life\b|\banswer to (life|everything)\b|\blife,? the universe and everything\b/, () => R('**42.** 🌌 Obviously. (Now, what was the question again?)', [sayChip('Any other secrets?', 'Secrets')], [{ do: 'egg', id: 'life' }], 'mock seriousness')],
    ['talk-on', /^(please )?(can you |could you |will you )?(read (it |this |that |everything |all of it |them |the page )?(out loud|aloud|to me|for me)|read out loud|read aloud|talk out loud|speak( out loud| to me)?|say it out loud|(turn on |start )?listen(ing)? mode( on)?|i (want|wanna|d like|would like) to listen|let me listen|i (don ?t|do not) (want|wanna|like) to read|i ?m (too )?lazy to read|too lazy to read|text to speech|tts)( please| po| bro| for me)?$/, () => hTalk(true)],
    ['talk-off', /^(please )?(stop reading( out loud| aloud)?|stop speaking|don ?t read( it| everything)?( out loud| aloud)?|no (more )?reading( out loud| aloud)?|(turn off |stop |end )?listen(ing)? mode off|(turn off|stop|end) listen(ing)? mode|i ?ll read (it )?myself|i (will|can) read (it )?myself|let me read( it)?( myself)?)( please| po| bro)?$/, () => hTalk(false)],
    ['voice-off', /^(please )?(mute|mute (yourself|your voice|the sound|the sounds|the voice)|(sound|sounds|voice|audio) off|no (more )?(sound|sounds|noise|voice)|turn (off|down) (the |your )?(sound|sounds|voice|audio|volume)|turn (the |your )?(sound|sounds|voice|audio) off|stop (the |your |making )?(sound|sounds|noise|noises|chirping|beeping)|silent mode)( please| po| bro| for now| now)?$/, () => hVoice(false)],
    ['voice-on', /^(please )?(un ?mute|un ?mute (yourself|your voice|the sound)|(sound|sounds|voice|audio) on|turn on (the |your )?(sound|sounds|voice|audio)|turn (the |your )?(sound|sounds|voice|audio) (back )?on|let me hear you|i want to hear you|make (a )?(sound|sounds|noise))( again)?( please| po| bro)?$/, () => hVoice(true)],
    // explaining each section as the visitor scrolls: off / back on (before "face": "be quiet" isn't a face)
    ['quiet', /^(please )?(be quiet|quiet|keep quiet|stay quiet|shh+|hush|silence|stop (talking|explaining|narrating|popping up)( as i scroll)?|no more (explaining|explanations|narration|narrating|pop ?ups?)|don ?t (explain|talk)( anymore)?)( please| po| bro| for now| now)?$/, () => hQuiet()],
    ['unquiet', /^(please )?(talk (to me )?again|you can talk( again)?|narrate|keep explaining|start explaining( again)?|explain again|you can explain( again)?|explain (things |stuff |it )?(as|when|while) i scroll)( please| po| bro)?$/, () => hUnquiet()],
    ['tour-stop', /\b(stop|end|exit|quit|cancel|finish|skip)\b.*\btour\b/, () => (touring ? R('Tour ended. Ask me anything!', mainChips(), [{ do: 'tour-stop' }], 'contentment') : R("There's no tour running — want to start one?", [CHIP.tour]))],
    ['tour-pause', /\b(pause|hold|wait)\b.*\btour\b|^(pause|hold on|wait)$/, () => (touring ? R('Paused ⏸ — say “continue” whenever you\'re ready.', [{ label: '▶ Continue the tour', act: { do: 'tour-resume' } }], [{ do: 'tour-pause' }], 'patience') : null)],
    ['tour-resume', /\b(continue|resume|keep going|carry on|back to)\b.*\btour\b|^(resume|unpause|continue|go on|keep going|carry on)$/, () => (touring ? R(null, [], [{ do: 'tour-resume' }]) : null)],
    ['tour', /\btour\b|\bshow me around\b|\bwalk me (through|around)\b|\bguide me\b|\blook around\b|^explore( the)?( site| page| portfolio| website)?$|\bexplain (the |this |your |whole )*(portfolio|site|website|page)\b/, () => R(null, [], [{ do: 'tour' }])],
    ['where', /^(where am i|where are we)\b|\b(what|which) section\b|\bcurrent section\b/, () => hWhere()],
    ['next-section', /^(next section|next page|scroll down|go down|down)$/, () => hStep(1)],
    ['more', /^(next|next one|more|tell me more|go on|continue|keep going|what else|another|another one|and then|next project|onward|forward|again|one more|once more|play again)$/, () => hFollow()],
    ['back', /^(back|go back|previous|prev|previous section|scroll up|up|go up)$/, () => hStep(-1)],
    ['top', /^(top|home|beginning|back to (the )?top|top of (the )?page)$|\b(go|back|take me|scroll|jump) (to )?(the )?(top|home|beginning)\b/, () => hSection('home')],
    ['bottom', /\b(bottom|end of (the )?page|footer)\b/, () => hSection('contact')],
    ['copy-email', /\bcopy\b.*\b(email|gmail|mail|address)\b|\b(email|address)\b.*\bcopy\b/, () => (EMAIL ? R(null, [], [{ do: 'copy', text: EMAIL, what: 'email address' }]) : hContact())],
    ['his-number', new RegExp(`^(?:(?:can|could|may) i (?:have|get) |(?:please )?(?:give|show|tell) me |what s |what is |whats |i (?:want|need) )?(?:his|her|their|the owner s|the developer s|${reEsc(normalize(FIRST))}(?: s)?) (?:cell |mobile |contact )?number(?: please| po)?$`), () => hPhone()],
    ['dark-mode', /^(?:turn on |switch to |use |enable |go |activate )?(?:the )?dark (?:mode|theme)(?: on)?(?: please| po| bro)?$/, () => R("Already on! 😎 This page only comes in dark: light mode attracts bugs. 🐛", [sayChip('Try light mode 💡', 'Light mode'), CHIP.projects], [], 'coolness')],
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
    ['8ball', /\b(magic )?8 ?ball\b|\beight ball\b|\bmagic ball\b/, (q) => start8Ball(q)],
    ['games', /^(play|games?|let play|lets play|wanna play|want to play|play a game|play with me|play something|let play a game|lets play a game|can we play( a game)?|i m bored|im bored|i am bored|bored|entertain me|what games( can we play| do you have| can you play)?|any games)( please| bro| po| with me)?$/, () => hGames()],
    ['fact', /\bfun ?facts?\b|\b(tell me|give me|share|know) (a |an |another |some |any )?(cool |random |interesting )?facts?\b|\bdid you know\b|^facts?$|\b(tell me|say|share) something (interesting|cool|fun|random|new)\b|^something (interesting|cool|fun|random)\b/,
      (q) => (q.toks.some((w) => OWNER.has(w)) || /\b(him|the developer|the owner)\b/.test(q.raw) ? hOwnerFact() : hFact())],
    ['emotions', /\b(show|see)( me)? (all )?(of )?(your|ur) (emotions|faces|moods|expressions|feelings)\b|\b(what|which) (emotions|faces|moods|expressions) (can|do) (you|u)\b|\bcan (you|u) (show )?(emotions|feelings|expressions)\b|^(emotions|moods|faces|expressions)$/, () => hEmotions()],
    ['feel', /\bhow (do|are) (you|u) feel(ing)?\b|\bwhat (are|r) (you|u) feeling\b|\bhow is your mood\b|\bare (you|u) (happy|sad|ok|okay)\b/, () => hFeel()],
    // a trick, dance, meme or page play asked for by name (before "party": "disco" is a dance; "dance": "robot dance";
    // "flip": "barrel roll"; "jump": "bounce"; "face": "be sus")
    ['art', { test: (s) => !!artAsk(s) }, (q) => { const a = artAsk(q.raw); return hTrick(a.name, a.want); }],      // "paint his photo in pop art", "draw a cat", "write some code"
    ['fun', { test: (s) => !!funName(s) }, (q) => hFun(funName(q.raw))],
    ['poke', { test: (s) => !!pokeAsk(s) }, (q) => hPoke(pokeAsk(q.raw))],   // "shake the buttons", "make the logo bounce"
    // his broom and his colours (before "face": "be blue" is a colour, "stay still" isn't a feeling)
    ['still', /^(please )?(stay still|stop flying( around)?|stop (doing )?tricks|no (more )?(flying|tricks)|don ?t fly( around)?( anymore)?|sit still|be still|stay put|stay in (your|the) corner|stop moving( around)?|land)( please| po| bro| now| for now)?$/, () => hStill()],
    ['fly-on', /^(please )?(fly around|fly around again|you can fly( around)?( again)?|start flying( again)?|keep flying|do tricks( again)?|you can do tricks( again)?|move around( again)?|go have fun|have fun)( please| po| bro| now)?$/, () => hFlyOn()],
    ['trick', /^(?:(?:can|could|will) (?:you|u) |please |now )?(?:do |show me |show us |try )?(?:a |an |another |some |your |one more |a cool |a funny )?(?:trick|tricks|stunt|stunts|broom trick|magic trick)(?: for me| for us)?(?: please| bro| po| again)?$|^(?:(?:can|could|will) (?:you|u) |please |let s |lets )?(?:fly|fly for me|take off|go fly|ride (?:your|the|ur) broom(?: around)?|broom ride|go for a (?:ride|flight|spin)|show me (?:your|the|ur) broom|(?:do (?:a |the )?)?loops?(?: (?:de|the) loop)?|loop de loop|loopdeloop|zoom(?: around| across(?: the (?:screen|page))?)?|sweep(?: the (?:floor|page|screen))?|clean (?:up|the (?:floor|page|screen))|tidy up|(?:draw|make) (?:me )?(?:a )?heart(?: in the (?:air|sky))?|spin (?:until|till|til) (?:you re |youre |you are |u r |ur )?dizzy|spin (?:really |super )?fast|get dizzy|make yourself dizzy|sneeze|achoo|ah choo|(?:chase|catch) (?:a |the )?(?:firefly|fireflies|bug|butterfly)|surf|surfing|do a stunt|wave (?:at|to) (?:me|us)|wave hello|say hi)(?: for me| for us)?(?: please| bro| po| again)?$/,
      (q) => hTrick(trickName(q.raw))],
    ['broom', /\b(?:your|ur|his|the|that|a|ezeekiel s?) broom(?:stick)?\b|^broom(?:stick)?$/, () => hBroom()],
    ['bless',/^(god )?bless (you|u)$|^gesundheit$|^salud$/, () => R(pick(['Thank you! 😳 Sorry about that.', 'Hehe, thanks! 🤧💚']), [sayChip('Do a trick 🧹', 'Do a trick')], [], 'embarrassment')],
    ['party', /^(?:(?:let s|lets|let us) )?(?:party|party mode|party time|rainbow|rainbow mode|disco|disco mode|go rainbow|turn rainbow|be (?:a )?rainbow|rainbow colou?rs?|go colou?rful|be colou?rful|all the colou?rs)(?: (?:please|bro|po|now|time))*$/, () => hParty()],
    ['uncolor', /^(?:go |turn |change |switch )?(?:back )?(?:to )?(?:your )?(?:normal|default|original|usual|regular|own) colou?rs?(?: (?:please|bro|po|again))*$|^(?:go |turn )?back to (?:normal|mint|your (?:normal )?colou?r)(?: (?:please|bro|po))*$/, () => hUncolor()],
    ['recolor', RECOLOR, (q) => hRecolor(q.raw)],
    ['face', /\b(make|show|do|give)( me)? (a |an |your |the )?[a-z ]{2,30}? ?(face|look|mood|expression|emotion)\b|^(be|look|act|feel|get|show|show me|do) (so |very |really |a bit |a little )?[a-z]+( [a-z]+)?( please| po| bro)?$/, (q) => hFace(q.raw)],
    // a song about something, in a mood, or a named one (Claude writes it when it's on; else his own little composer)
    ['song', { test: (s) => SING_RE.test(s) && !!songAsk(s) }, (q) => hSingFor(q.raw)],
    ['sing', SING_RE, () => hSing()],                // (before "dance": "sing and dance" gets a song)
    ['dance', /\b(dance|dancing|boogie|groove|bust a move|dance moves)\b/, (q) => hDance(q.raw)],
    ['flip', /^(do )?(a )?(back ?flip|front ?flip|flip|somersault|cartwheel|spin around|do a spin|twirl)( for me)?( please)?$/, () => hFlip()],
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

  // The emotion Ezeekiel shows for each kind of answer (when the answer doesn't pick one itself)
  const MOOD_OF = {
    greeting: 'delight', yes: 'happiness', no: 'contentment', empty: 'curiosity', tour: 'eagerness', where: 'interest', laptop: 'excitement',
    globe: 'excitement', help: 'eagerness', identity: 'enthusiasm', 'how-are-you': 'happiness', thanks: 'gratitude', bye: 'bittersweet joy',
    nice: 'gratitude', ack: 'happiness', close: 'cheekiness', search: 'interest', fallback: 'confusion', project: 'fascination',
    skill: 'confidence', timeline: 'happy nostalgia', credential: 'pride', tag: 'interest', faq: 'happiness', 'game-hint': 'patience',
    'copy-email': 'happiness', 'copy-discord': 'happiness', message: 'eagerness', 'intent:compliment': 'gratitude', 'intent:personal': 'curiosity',
    'intent:site': 'pride', 'intent:contact': 'hope', 'intent:availability': 'hope'
  };
  // With Claude on, these stay here (instant, and they drive the page or a game); everything else is conversation for the AI
  const LOCAL_ONLY = new Set(['dark-mode', 'clear', 'close', 'hide', 'message', 'voice-off', 'voice-on', 'talk-on', 'talk-off', 'recruiter', 'recommend', 'secrets', 'privacy', 'sudo', 'life', 'quiet', 'unquiet', 'tour-stop', 'tour-pause', 'tour-resume', 'tour', 'where', 'next-section', 'back', 'top',
    'bottom', 'copy-email', 'copy-discord', 'coin', 'dice', 'rps', 'guess', 'trivia', '8ball', 'games', 'emotions', 'face', 'dance', 'flip',
    'jump', 'come', 'sleep', 'wake', 'tickle', 'laptop', 'globe', 'still', 'fly-on', 'trick', 'art', 'fun', 'poke', 'party', 'uncolor', 'recolor', 'sing']);

  /** The brain: message → reply ({ text, chips, actions, mood, why }). No page side effects.
      aiFirst: only answer what must stay local (games, yes/no to our own question, page commands)
      and return null for the rest, which then goes to Claude. */
  function think(text, aiFirst) {
    const ball = game && game.kind === '8ball' ? game : null;
    const r = understand(text, aiFirst);
    // The 8-ball waits for one yes-or-no question. Talk about something else and it's put away,
    // so a later "is he available?" gets a real answer, not "Don't count on it" from the ball.
    if (ball && game === ball && !(r && r.why === 'game-hint')) game = null;
    return r;
  }
  let heard = '';                                    // what the visitor typed, as typed (a message for the owner keeps their words)
  function understand(text, aiFirst) {
    const sl = slashText(text);                      // "/skills": what it stands for; "/" alone: the list
    if (sl && sl.help) return Object.assign(hSlash(sl.typed, sl.some), { why: 'slash', mood: 'eagerness' });
    heard = String(text || '');
    if (sl) { text = sl.text; heard = sl.cmd === 'message' && sl.arg ? 'message: ' + sl.arg : ''; }
    filAsked = filWrites(normalize(text));
    text = fromFilipino(text);                       // "ipakita mo ang projects" → "show me projects"
    let q = prep(text);
    if (/^hello,? (world|wolrd)$/.test(q.raw)) {     // (before "hello" is taken as a greeting)
      return Object.assign(R("Hello, World! 👋🌍 Every programmer's very first program, and you just ran it on me.", [sayChip('Any other secrets?', 'Secrets')],
        [{ do: 'egg', id: 'hello-world' }], 'delight'), { why: 'hello-world' });
    }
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
      if (!rest.length) return aiFirst ? null : tag('greeting', hGreeting(q));
      q = prep(rest.join(' '));
    }

    for (const [why, re, fn] of COMMANDS) {
      if (!re.test(q.raw)) continue;
      // "tell me more" continues our own list (projects, timeline...) but follows up on Claude's own answers there
      const local = LOCAL_ONLY.has(why) || (why === 'more' && ctx.last && ctx.last.kind !== 'ai');
      if (aiFirst && !local) return null;
      const r = fn(q);
      if (r) return tag(why, r);
    }
    const faq = matchFaq(q);                    // your own answers always win
    if (faq) return tag('faq', faq);
    if (aiFirst) return null;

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
    const techHits = findIn(TECH_KEYS, q), grp = findIn(GROUP_KEYS, q);
    // a word inside a longer name isn't a skill of its own: "react native" isn't React, "Office & Admin" isn't Admin
    const inNames = new Set([].concat(...techHits.concat(grp).filter((h) => h[2].includes(' ')).map((h) => h[2].split(' '))));
    const skills = uniq(findIn(SKILL_KEYS, q).filter((h) => !inNames.has(h[2])).map((h) => h[1]));
    if (skills.length) cands.push([4.5, 'skill', () => hSkill(skills, q)]);
    const tl = findTimeline(q);
    if (tl >= 0) cands.push([4, 'timeline', () => hTimeline(tl)]);
    if (!skills.length) {
      // a group named in full with several words ("Tools & Support") is specific: it beats the general skills topic
      if (grp.length) cands.push([grp[0][2].includes(' ') ? 5.5 : 3.5, 'group', () => hGroup(grp[0][1])]);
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
    reset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4.2h4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5h-8.5l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6.5v11M15 6.5v11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 6.2v11.6a.8.8 0 0 0 1.2.7l9.2-5.8a.8.8 0 0 0 0-1.4L9.7 5.5a.8.8 0 0 0-1.2.7z" fill="currentColor"/></svg>',
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.6h3.3l4.2-3.5v11.8l-4.2-3.5H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M15.2 9.3a3.8 3.8 0 0 1 0 5.4M17.9 6.6a7.6 7.6 0 0 1 0 10.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    muted: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.6h3.3l4.2-3.5v11.8l-4.2-3.5H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M15.6 9.6l4.8 4.8M20.4 9.6l-4.8 4.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    listen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 15v-2.5a7.5 7.5 0 0 1 15 0V15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="3.6" y="14" width="4.4" height="6" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="16" y="14" width="4.4" height="6" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>'
  };

  /* ---------- Ezeekiel's face: one circle, 52 expressions ---------- */
  // Drawn on a 64×64 grid: eyes around (23, 29) and (41, 29), mouth around (32, 42)
  const line = (d, cls) => `<path class="ez-line${cls ? ' ' + cls : ''}" d="${d}"/>`;
  const ink = (d) => `<path class="ez-ink" d="${d}"/>`;
  const eye = (cx, cy, rx = 3.6, ry = 4.6) => `<ellipse class="ez-ink" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>` +
    `<circle class="ez-glint" cx="${(cx + rx * 0.36).toFixed(2)}" cy="${(cy - ry * 0.37).toFixed(2)}" r="1.2"/>`;
  const eyes = (inner) => `<g class="ez-eyes">${inner}</g>`;          // the part that blinks
  const openEyes = (rx, ry, dy = 0, dx = 0) => eyes(eye(23 + dx, 29 + dy, rx, ry) + eye(41 + dx, 29 + dy, rx, ry));
  // big glossy eyes (awe, pleading): a large glint up top and a small one below
  const bigEye = (cx, cy, rx = 4.5, ry = 5.4) => `<ellipse class="ez-ink" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>` +
    `<circle class="ez-glint" cx="${(cx + rx * 0.3).toFixed(2)}" cy="${(cy - ry * 0.36).toFixed(2)}" r="${(rx * 0.38).toFixed(2)}"/>` +
    `<circle class="ez-glint" cx="${(cx - rx * 0.36).toFixed(2)}" cy="${(cy + ry * 0.42).toFixed(2)}" r="${(rx * 0.2).toFixed(2)}"/>`;
  const white = (cx, cy, r, dy = 0) => `<circle class="ez-white" cx="${cx}" cy="${cy}" r="${r}"/><circle class="ez-ink" cx="${cx}" cy="${cy + dy}" r="1.7"/>`;   // shocked, scared
  // half-closed: the lower half of each pupil under a flat lid (annoyed, smug, disappointed); dx = looking sideways
  const lid = (cx, cy, dx = 0) => `<path class="ez-ink" d="M${cx - 3.4 + dx} ${cy}h6.8a3.4 3.4 0 0 1-6.8 0z"/>` + line(`M${cx - 4.4} ${cy - 0.2}h8.8`);
  const lids = (dx = 0, dy = 0) => eyes(lid(23, 29 + dy, dx) + lid(41, 29 + dy, dx));
  const CLOSED = line('M19.5 30.5q3.5-4.4 7 0M37.5 30.5q3.5-4.4 7 0');               // ^ ^
  const CHEEKS = '<circle class="ez-cheek" cx="15.5" cy="37.5" r="3.6"/><circle class="ez-cheek" cx="48.5" cy="37.5" r="3.6"/>';
  const CHEEKS_BIG = '<circle class="ez-cheek big" cx="15" cy="37" r="4.8"/><circle class="ez-cheek big" cx="49" cy="37" r="4.8"/>';
  const BLUSH = line('M11.5 37.5l2.6-3.4M15.3 38.8l2.6-3.4M45.9 37.5l2.6-3.4M49.7 38.8l2.6-3.4', 'blush');
  const SWEAT = '<path class="ez-sweat" d="M51.5 13.5c-1.9 3-3 4.6-3 5.9a3 3 0 0 0 6 0c0-1.3-1.1-2.9-3-5.9z"/>';
  const TEAR = '<path class="ez-tear" d="M17.6 34c-1.6 2.6-2.6 4-2.6 5.2a2.6 2.6 0 0 0 5.2 0c0-1.2-1-2.6-2.6-5.2z"/>';
  const STREAMS = '<path class="ez-tear" d="M20.6 32.5h3.6v12.8q-1.8 2.4-3.6 0z"/><path class="ez-tear" d="M39.8 32.5h3.6v12.8q-1.8 2.4-3.6 0z"/>';
  const GLOOM = line('M22.5 6.5v6M27.2 5.2v7.6M32 4.8v8M36.8 5.2v7.6M41.5 6.5v6', 'gloom');
  const VEIN = line('M45.2 10.6q2.6 1 2.6 3.6M53 10.6q-2.6 1-2.6 3.6M45.2 20.6q2.6-1 2.6-3.6M53 20.6q-2.6-1-2.6-3.6', 'vein');
  const MONOCLE = '<circle class="ez-glass" cx="41" cy="29" r="6.8"/>' + line('M47.7 30q3.2 7-.6 14.5', 'thin');
  const heart = (cx, cy) => `<path class="ez-heart" d="M${cx} ${cy + 4.5}c-6-4.5-4.6-9.6 0-6.6c4.6-3 6 2.1 0 6.6z"/>`;
  function star(cx, cy, outer = 5.4, inner = 2.3) {
    let d = '';
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? inner : outer, a = -Math.PI / 2 + (i * Math.PI) / 5;
      d += (i ? 'L' : 'M') + (cx + r * Math.cos(a)).toFixed(2) + ' ' + (cy + r * Math.sin(a)).toFixed(2);
    }
    return `<path class="ez-star" d="${d}z"/>`;
  }
  const twinkle = (cx, cy, r) => `<path class="ez-sparkle" d="M${cx} ${cy - r}Q${cx} ${cy} ${cx + r} ${cy}Q${cx} ${cy} ${cx} ${cy + r}Q${cx} ${cy} ${cx - r} ${cy}Q${cx} ${cy} ${cx} ${cy - r}z"/>`;
  const spiral = (cx, cy) => line(`M${cx} ${cy}a1.1 1.1 0 0 1 2.2 0a2.2 2.2 0 0 1-4.4 0a3.3 3.3 0 0 1 6.6 0a4.4 4.4 0 0 1-8.8 0`, 'thin');
  const BROWS = {
    up: 'M18.5 20.5q4.5-3 9 0M36.5 20.5q4.5-3 9 0', high: 'M18.5 17.5q4.5-3 9 0M36.5 17.5q4.5-3 9 0',
    sad: 'M18.5 23.5l8-2.5M45.5 23.5l-8-2.5', soft: 'M19 23q3.8-2.4 7.6-1.8M45 23q-3.8-2.4-7.6-1.8',
    angry: 'M18.5 20.5l8 3.4M45.5 20.5l-8 3.4', focus: 'M18.5 22l8 1.8M45.5 22l-8 1.8', flat: 'M18.5 22.5h8M37.5 22.5h8',
    skeptic: 'M18.5 23.5h8M37 21.5q4-3.4 8.5-.8', sly: 'M18.5 21.5l8 2.2M37 22.5q4-2.2 8.5-.4'
  };
  const brow = (k) => line(BROWS[k]);
  const SMILE = line('M25.5 40.5q6.5 5 13 0');
  const SOFT = line('M27.5 41.5q4.5 3 9 0');
  const WIDE = line('M23.5 39.5q8.5 7.5 17 0');
  const GRIN = ink('M24 38.5h16q-1 8.5-8 8.5t-8-8.5z');
  const FLAT = line('M27 43h10');
  const FROWN = line('M25.5 44.5q6.5-5 13 0');
  const POUT = line('M28 44q4-2.8 8 0');
  const WAVY = line('M24.5 42q2.5-2.5 5 0t5 0 5 0');
  const WOBBLE = line('M26.5 43.5q1.4-1.6 2.8 0t2.8 0 2.8 0 2.8 0');
  const SMIRK = line('M26.5 42.6q6.5 2.2 11-2.8');
  const SLANT = line('M27 44.2l10-2.2');
  const O = (rx, ry, cx = 32, cy = 43) => `<ellipse class="ez-ink" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;
  const TEETH = '<rect class="ez-teeth" x="23.5" y="38.6" width="17" height="7.6" rx="2.6"/>' + line('M24 42.4h16M28.2 38.8v7.2M32 38.8v7.2M35.8 38.8v7.2', 'thin');
  const TONGUE = line('M25 40q7 5.6 14 0') + '<path class="ez-tongue" d="M30.6 43.2h7v2.6a3.5 3.5 0 0 1-7 0z"/>';

  const FACES = {
    neutral: openEyes(3.6, 4.6) + SMILE,
    happy: line('M19.5 30.5q3.5-5 7 0M37.5 30.5q3.5-5 7 0') + GRIN + CHEEKS,
    laugh: line('M19.5 26l6 3.2-6 3.2M44.5 26l-6 3.2 6 3.2') + ink('M22.5 37.5h19q-1 11-9.5 11t-9.5-11z') +
      '<path class="ez-tongue" d="M27.6 45.3q4.4-3.2 8.8 0q-1.8 2.9-4.4 2.9t-4.4-2.9z"/>' + CHEEKS,
    love: heart(23, 29) + heart(41, 29) + line('M25 40q7 6 14 0') + CHEEKS,
    wink: eyes(eye(23, 29)) + line('M37.5 30q3.5-4 7 0') + line('M26 40.5q7 5 12.5-1'),
    excited: star(23, 29) + star(41, 29) + GRIN + CHEEKS,
    surprised: brow('up') + openEyes(4.2, 4.9, 0.5) + O(3.6, 4.4),
    thinking: line('M37 21q4-2.8 8.5-.5') + openEyes(3.3, 4.3, -1.6, 1.6) + line('M28 42.5q4.5-2 9-.5'),
    confused: line('M18.5 22.5l8 1.2M37.5 22l8-2.6') + eyes(eye(23, 29) + eye(41, 29.5, 2.8, 3.4)) + WAVY,
    sad: brow('sad') + openEyes(3.4, 4.2, 1) + line('M25.5 44.5q6.5-5 13 0') + TEAR,
    sleepy: line('M19.5 30q3.5 3 7 0M37.5 30q3.5 3 7 0') + O(2.4, 2.8, 32, 42.5),
    cool: ink('M15 25h34v3h-1.5c0 4.4-3 7.5-7 7.5s-7-3.1-7-7.5h-3c0 4.4-3 7.5-7 7.5s-7-3.1-7-7.5H15z') +
      line('M19.5 29.8l3.2-1.6M37 29.8l3.2-1.6', 'glint') + line('M27 41.5q6 3 11.5-1.5'),
    dizzy: spiral(23, 29) + spiral(41, 29) + WAVY,
    proud: CLOSED + WIDE + CHEEKS + twinkle(53, 15, 3.4) + twinkle(11.5, 19, 2.2),
    relieved: line('M19.5 29.5q3.5 3 7 0M37.5 29.5q3.5 3 7 0') + SOFT + SWEAT,
    curious: brow('skeptic') + openEyes(3.4, 4.4, -1, 0.9) + O(2, 2.4, 33.5, 43),
    awe: brow('up') + eyes(bigEye(23, 29.5) + bigEye(41, 29.5)) + O(2.2, 2.7, 32, 44) + twinkle(10.5, 17, 3) + twinkle(53.5, 13, 2.4),
    silly: eyes(eye(23, 29)) + line('M44.5 26l-6 3.2 6 3.2') + TONGUE + CHEEKS,
    smirk: brow('sly') + lids(1.4) + SMIRK,
    serious: brow('flat') + openEyes(3.1, 3.9) + MONOCLE + FLAT,
    shocked: brow('high') + white(23, 29, 5.6) + white(41, 29, 5.6) + O(4.2, 6, 32, 45.5),
    nervous: brow('soft') + openEyes(3.1, 4.1) + TEETH + SWEAT,
    warm: CLOSED + SOFT + CHEEKS_BIG,
    caring: brow('sad') + openEyes(3.2, 4.1, 0.6) + SOFT + CHEEKS,
    worried: brow('sad') + openEyes(3.4, 4.4, 0.8) + WOBBLE,
    calm: line('M19.5 30q3.5 2.6 7 0M37.5 30q3.5 2.6 7 0') + SOFT,
    hopeful: brow('up') + openEyes(3.5, 4.5, -1.6) + SOFT + twinkle(53, 14, 2.8),
    determined: brow('angry') + openEyes(3.6, 3.7, 0.6) + line('M26 42.6q6 2.2 12 0'),
    disappointed: brow('soft') + lids(0, 1.2) + POUT,
    wistful: brow('soft') + openEyes(3.2, 4.2, -1.8, -1.3) + SOFT,
    cry: brow('sad') + line('M19.5 31q3.5-4 7 0M37.5 31q3.5-4 7 0') + STREAMS + ink('M24.5 47.5q7.5-9.5 15 0z'),
    skeptical: brow('skeptic') + eyes(lid(23, 29.4) + eye(41, 29)) + SLANT,
    awkward: brow('soft') + openEyes(3.1, 4.1, 0, 2.2) + FLAT + SWEAT,
    embarrassed: brow('soft') + openEyes(3.2, 4.2, 1.2, -1.4) + CHEEKS_BIG + BLUSH + WOBBLE,
    pleading: brow('sad') + eyes(bigEye(23, 30.5, 5.3, 6.1) + bigEye(41, 30.5, 5.3, 6.1)) + line('M29 44.5q3-2 6 0'),
    annoyed: brow('flat') + line('M19 30h7.4M37.6 30h7.4') + FLAT,
    frustrated: brow('angry') + line('M19.5 26l6 3.2-6 3.2M44.5 26l-6 3.2 6 3.2') + TEETH,
    angry: brow('angry') + openEyes(3.3, 3.9, 0.8) + FROWN + VEIN,
    scared: brow('soft') + white(23, 29.5, 5, 0.6) + white(41, 29.5, 5, 0.6) + WAVY + GLOOM,
    disgusted: line('M18.5 22l8 2M37.5 21.5l8 2.4') + line('M19.5 30l7-1.6M44.5 30l-7-1.6') + WAVY +
      '<path class="ez-tongue" d="M33 43.4h5v2.5a2.5 2.5 0 0 1-5 0z"/>',
    suspicious: brow('focus') + lids(2.2) + line('M29 43.6h7.5'),
    guilty: brow('sad') + openEyes(3.1, 3.9, 1.8, -1.6) + POUT + SWEAT,
    bittersweet: CLOSED + SMILE + TEAR,
    sneeze: brow('soft') + line('M19.5 26.6l6 2.8-6 2.8M44.5 26.6l-6 2.8 6 2.8') + ink('M27 41.4q5-2.6 10 0q.4 6.2-5 6.2t-5-6.2z') +
      '<circle class="ez-tear" cx="47.2" cy="43.6" r="1.4"/><circle class="ez-tear" cx="50.4" cy="40" r="1"/><circle class="ez-tear" cx="49.6" cy="47.6" r="1.1"/>',
    yawn: brow('soft') + line('M19.5 30q3.5 2.4 7 0M37.5 30q3.5 2.4 7 0') + O(3.8, 5.4, 32, 44.6) +
      '<path class="ez-tear" d="M47 30.6c-1 1.6-1.6 2.5-1.6 3.2a1.6 1.6 0 0 0 3.2 0c0-.7-.6-1.6-1.6-3.2z"/>',
    starry: star(23, 29, 6.6, 2.8) + star(41, 29, 6.6, 2.8) + O(2.8, 3.4, 32, 44.2) + twinkle(9.5, 15, 3) + twinkle(55, 18.5, 2.4) + twinkle(51.5, 7.5, 1.7),
    whistle: brow('up') + openEyes(3.2, 4.2, -1.8, 1.8) + O(1.9, 2.1, 35.5, 43.5) +
      '<ellipse class="ez-ink" cx="48.6" cy="45.4" rx="2" ry="1.5" transform="rotate(-20 48.6 45.4)"/>' + line('M50.4 44.8V38q2.6.6 3.4 3', 'thin'),
    kiss: CLOSED + line('M30 40.2q3.8.2 1.8 2.5q3.2 1.3-.4 3.3') + CHEEKS + heart(50.5, 37),
    pout: brow('angry') + openEyes(3.1, 3.9, 0.6, -2) + line('M28.6 44q3.4-2.6 6.8 0') + CHEEKS_BIG,
    focused: brow('focus') + openEyes(3.1, 3.1, 0.4) + line('M27 42.4h8.6') + '<path class="ez-tongue" d="M33.6 42.6h4.4v2.2a2.2 2.2 0 0 1-4.4 0z"/>',
    bored: brow('flat') + lids(-1.8, 0.4) + line('M27.5 43.4q4.5-1.2 9 .2') +
      '<circle class="ez-ink" cx="47.5" cy="45.6" r="1"/><circle class="ez-ink" cx="51" cy="45.6" r="1"/><circle class="ez-ink" cx="54.5" cy="45.6" r="1"/>',
    yum: line('M19.5 30.5q3.5-5 7 0M37.5 30.5q3.5-5 7 0') + line('M25.5 40.5q6.5 5 13 0') + '<path class="ez-tongue" d="M35.2 42.6q3.6-.6 4.4 2.4q-.6 2.6-3.2 1.6z"/>' + CHEEKS
  };
  const MOODS = Object.keys(FACES);
  // A wash of colour over his whole body for the strongest feelings
  const TINT = { angry: 'hot', frustrated: 'hot', scared: 'cold', shocked: 'cold', disgusted: 'sick', embarrassed: 'blush' };
  const FACE_EMOJI = { neutral: '🙂', happy: '😄', laugh: '😆', love: '😍', wink: '😉', excited: '🤩', surprised: '😮', thinking: '🤔',
    confused: '😕', sad: '😢', sleepy: '😴', cool: '😎', dizzy: '😵‍💫', proud: '😌', relieved: '😮‍💨', curious: '👀', awe: '😲', silly: '😜',
    smirk: '😏', serious: '🧐', shocked: '😱', nervous: '😬', warm: '🥰', caring: '🤗', worried: '😟', calm: '😌', hopeful: '🤞',
    determined: '💪', disappointed: '😞', wistful: '💭', cry: '😭', skeptical: '🤨', awkward: '😅', embarrassed: '😳', pleading: '🥺',
    annoyed: '😑', frustrated: '😤', angry: '😠', scared: '😨', disgusted: '🤢', suspicious: '😒', guilty: '😓', bittersweet: '🥲',
    sneeze: '🤧', yawn: '🥱', starry: '🌟', whistle: '😗', kiss: '😘', pout: '😾', focused: '🎯', bored: '😶', yum: '😋' };
  // How each face reads in the chat header ("feeling …") and the little move it comes with
  const FACE_FEEL = { neutral: '', happy: 'happy', laugh: 'giggly', love: 'in love', wink: 'playful', excited: 'excited', surprised: 'surprised',
    thinking: 'thoughtful', confused: 'confused', sad: 'a bit sad', sleepy: 'sleepy', cool: 'cool', dizzy: 'dizzy', proud: 'proud',
    relieved: 'relieved', curious: 'curious', awe: 'amazed', silly: 'silly', smirk: 'smug', serious: 'very serious', shocked: 'shocked',
    nervous: 'nervous', warm: 'warm and fuzzy', caring: 'caring', worried: 'worried', calm: 'calm', hopeful: 'hopeful', determined: 'determined',
    disappointed: 'disappointed', wistful: 'wistful', cry: 'teary', skeptical: 'skeptical', awkward: 'awkward', embarrassed: 'embarrassed',
    pleading: 'pleading', annoyed: 'annoyed', frustrated: 'frustrated', angry: 'grumpy', scared: 'scared', disgusted: 'grossed out',
    suspicious: 'suspicious', guilty: 'guilty', bittersweet: 'bittersweet', sneeze: 'sneezy', yawn: 'drowsy', starry: 'starstruck',
    whistle: 'innocent', kiss: 'sweet', pout: 'sulky', focused: 'focused', bored: 'bored', yum: 'hungry' };
  const FACE_MOTION = { happy: 'pop', laugh: 'wobble', love: 'nuzzle', wink: 'tilt', excited: 'hop', surprised: 'pop', confused: 'tilt',
    sad: 'droop', cool: 'nod', dizzy: 'dizzy', proud: 'puff', relieved: 'sigh', curious: 'tilt', awe: 'float', silly: 'wobble', smirk: 'lean',
    serious: 'nod', shocked: 'pop', nervous: 'shiver', warm: 'nuzzle', caring: 'sway', worried: 'shrink', calm: 'breathe', hopeful: 'float',
    determined: 'nod', disappointed: 'droop', wistful: 'sway', cry: 'droop', skeptical: 'tilt', awkward: 'shrink', embarrassed: 'shrink',
    pleading: 'droop', annoyed: 'huff', frustrated: 'shake', angry: 'shake', scared: 'shiver', disgusted: 'recoil', suspicious: 'lean',
    guilty: 'shrink', bittersweet: 'sway', sneeze: 'recoil', yawn: 'sigh', starry: 'pop', whistle: 'sway', kiss: 'nuzzle', pout: 'huff',
    focused: 'nod', bored: 'sigh', yum: 'bounce' };
  // His whole body takes on a colour for each face (palettes in HUES below)…
  const FACE_HUE = { neutral: 'mint', happy: 'sun', laugh: 'sun', love: 'pink', wink: 'orange', excited: 'orange', surprised: 'ice', thinking: 'violet',
    confused: 'lavender', sad: 'blue', sleepy: 'lavender', cool: 'ocean', dizzy: 'lavender', proud: 'gold', relieved: 'sky', curious: 'ocean', awe: 'ice',
    silly: 'orange', smirk: 'violet', serious: 'indigo', shocked: 'ice', nervous: 'indigo', warm: 'pink', caring: 'peach', worried: 'indigo', calm: 'mint',
    hopeful: 'sun', determined: 'orange', disappointed: 'gray', wistful: 'blue', cry: 'blue', skeptical: 'violet', awkward: 'peach', embarrassed: 'pink',
    pleading: 'peach', annoyed: 'gray', frustrated: 'red', angry: 'red', scared: 'indigo', disgusted: 'lime', suspicious: 'violet', guilty: 'gray',
    bittersweet: 'peach', sneeze: 'ice', yawn: 'lavender', starry: 'gold', whistle: 'mint', kiss: 'pink', pout: 'peach', focused: 'indigo', bored: 'gray',
    yum: 'orange' };
  // …and holds his arms a certain way (ride = both hands on the broomstick; the poses are in chatbot.css)
  const FACE_POSE = { happy: 'cheer', laugh: 'cheer', excited: 'cheer', proud: 'cheer', starry: 'cheer', love: 'hug', warm: 'hug', kiss: 'hug',
    caring: 'hug', pleading: 'hug', embarrassed: 'hug', nervous: 'hug', worried: 'hug', bittersweet: 'hug', yum: 'hug', hopeful: 'hug', sad: 'droop',
    cry: 'droop', disappointed: 'droop', wistful: 'droop', sleepy: 'droop', bored: 'droop', yawn: 'droop', guilty: 'droop', thinking: 'chin',
    curious: 'chin', skeptical: 'chin', suspicious: 'chin', serious: 'chin', focused: 'chin', surprised: 'shock', shocked: 'shock', awe: 'shock',
    sneeze: 'shock', confused: 'shrug', awkward: 'shrug', angry: 'fists', frustrated: 'fists', determined: 'fists', annoyed: 'fists', pout: 'fists',
    scared: 'flail', dizzy: 'flail', silly: 'flail', disgusted: 'push', wink: 'point', smirk: 'point' };

  /* Emotions → [face, body move, particles, how it reads]. The families follow a practical vocabulary for
     chatbots: show what the bot feels, and match the size of the reaction to the moment. */
  const EMOTIONS = {
    // joy and celebration
    happiness: ['happy', 'pop', [], 'happy'], delight: ['happy', 'hop', ['✨'], 'delighted'],
    excitement: ['excited', 'bounce', ['🎉'], 'excited'], enthusiasm: ['excited', 'hop', ['✨'], 'enthusiastic'],
    elation: ['excited', 'jump', ['🎉', '🎊'], 'elated'], triumph: ['proud', 'jump', ['🏆', '🎉'], 'triumphant'],
    relief: ['relieved', 'sigh', [], 'relieved'], pride: ['proud', 'puff', ['✨'], 'proud'],
    // curiosity and discovery
    interest: ['curious', 'lean', [], 'interested'], curiosity: ['curious', 'tilt', ['❓'], 'curious'],
    intrigue: ['curious', 'lean', ['🔍'], 'intrigued'], fascination: ['awe', 'lean', ['✨'], 'fascinated'],
    wonder: ['awe', 'float', ['✨', '🌟'], 'full of wonder'], awe: ['awe', 'float', ['🌟'], 'in awe'],
    // humor and play
    amusement: ['laugh', 'wobble', ['😆'], 'amused'], silliness: ['silly', 'wobble', ['🤪'], 'silly'],
    whimsy: ['silly', 'spin', ['🎈'], 'whimsical'], mischief: ['smirk', 'lean', ['😈'], 'mischievous'],
    cheekiness: ['smirk', 'tilt', [], 'cheeky'], 'playful disbelief': ['skeptical', 'tilt', [], 'playfully doubtful'],
    'mock seriousness': ['serious', 'nod', ['🧐'], 'very serious'],
    // surprise and suspense
    surprise: ['surprised', 'pop', ['❗'], 'surprised'], astonishment: ['shocked', 'pop', ['❗'], 'astonished'],
    amazement: ['awe', 'pop', ['🤯'], 'amazed'], anticipation: ['hopeful', 'bounce', [], 'expectant'],
    eagerness: ['excited', 'bounce', [], 'eager'], 'nervous excitement': ['nervous', 'shiver', ['✨'], 'nervously excited'],
    apprehension: ['worried', 'shrink', [], 'apprehensive'],
    // warmth and connection
    fondness: ['warm', 'nuzzle', ['💚'], 'fond'], affection: ['love', 'nuzzle', ['💕', '💚'], 'affectionate'],
    appreciation: ['warm', 'nod', ['🙏'], 'appreciative'], gratitude: ['warm', 'bow', ['🙏', '💚'], 'grateful'],
    tenderness: ['warm', 'sway', ['💚'], 'tender'], admiration: ['love', 'pop', ['🌟'], 'admiring'], trust: ['warm', 'nod', ['🤝'], 'trusting'],
    // care and support
    empathy: ['caring', 'sway', [], 'empathetic'], sympathy: ['caring', 'sway', [], 'sympathetic'],
    compassion: ['caring', 'nuzzle', ['💚'], 'compassionate'], concern: ['worried', 'tilt', [], 'concerned'],
    patience: ['calm', 'breathe', [], 'patient'], reassurance: ['caring', 'nod', ['🤗'], 'reassuring'],
    encouragement: ['determined', 'hop', ['💪'], 'encouraging'],
    // calm and comfort
    calmness: ['calm', 'breathe', [], 'calm'], contentment: ['calm', 'sway', [], 'content'], serenity: ['calm', 'float', ['🍃'], 'serene'],
    peacefulness: ['calm', 'breathe', ['🕊️'], 'peaceful'], ease: ['calm', 'sway', [], 'at ease'], satisfaction: ['proud', 'nod', [], 'satisfied'],
    // hope and motivation
    hope: ['hopeful', 'float', ['✨'], 'hopeful'], optimism: ['hopeful', 'hop', ['🌈'], 'optimistic'], confidence: ['cool', 'nod', [], 'confident'],
    determination: ['determined', 'nod', ['🔥'], 'determined'], resolve: ['determined', 'nod', [], 'resolute'], courage: ['determined', 'puff', ['💪'], 'brave'],
    // sadness and reflection
    sadness: ['sad', 'droop', [], 'sad'], disappointment: ['disappointed', 'droop', [], 'disappointed'], regret: ['disappointed', 'droop', [], 'regretful'],
    melancholy: ['wistful', 'droop', ['🌧️'], 'melancholy'], nostalgia: ['wistful', 'sway', ['📼'], 'nostalgic'], longing: ['wistful', 'sway', [], 'longing'],
    wistfulness: ['wistful', 'sway', [], 'wistful'], heartbreak: ['cry', 'droop', ['💔'], 'heartbroken'],
    // uncertainty and vulnerability
    confusion: ['confused', 'tilt', ['❓'], 'confused'], doubt: ['skeptical', 'tilt', [], 'doubtful'], hesitation: ['awkward', 'shrink', [], 'hesitant'],
    nervousness: ['nervous', 'shiver', [], 'nervous'], worry: ['worried', 'shrink', [], 'worried'],
    embarrassment: ['embarrassed', 'shrink', [], 'embarrassed'], awkwardness: ['awkward', 'shrink', ['💦'], 'awkward'], remorse: ['pleading', 'droop', [], 'sorry'],
    // frustration and disagreement (playful only)
    annoyance: ['annoyed', 'huff', [], 'annoyed'], frustration: ['frustrated', 'shake', ['💢'], 'frustrated'], impatience: ['annoyed', 'tap', ['⏳'], 'impatient'],
    indignation: ['angry', 'puff', ['💢'], 'indignant'], anger: ['angry', 'shake', ['💢'], 'angry'], exasperation: ['annoyed', 'sigh', ['💨'], 'exasperated'],
    disapproval: ['skeptical', 'shake', [], 'disapproving'],
    // fear and aversion (spooky stories and games)
    unease: ['nervous', 'shrink', [], 'uneasy'], alarm: ['shocked', 'pop', ['❗'], 'alarmed'], dread: ['scared', 'shiver', [], 'full of dread'],
    fear: ['scared', 'shiver', [], 'scared'], fright: ['scared', 'recoil', ['❗'], 'frightened'], horror: ['shocked', 'shiver', ['😱'], 'horrified'],
    disgust: ['disgusted', 'recoil', [], 'disgusted'], revulsion: ['disgusted', 'recoil', ['🤢'], 'revolted'],
    // social tension (inside stories, never aimed at the visitor)
    envy: ['suspicious', 'lean', ['💚'], 'envious'], jealousy: ['suspicious', 'huff', [], 'jealous'], resentment: ['annoyed', 'huff', [], 'resentful'],
    guilt: ['guilty', 'shrink', ['💦'], 'guilty'], shame: ['guilty', 'shrink', [], 'ashamed'], suspicion: ['suspicious', 'lean', ['👀'], 'suspicious'],
    contempt: ['annoyed', 'turn', [], 'unimpressed'],
    // mixed
    'bittersweet joy': ['bittersweet', 'sway', [], 'bittersweet'], 'proud relief': ['relieved', 'sigh', ['✨'], 'proud and relieved'],
    'amused disbelief': ['skeptical', 'wobble', ['😆'], 'amused'], 'cautious optimism': ['hopeful', 'tilt', [], 'cautiously optimistic'],
    'happy nostalgia': ['wistful', 'sway', ['💚'], 'nostalgic'],
    // play and energy
    playfulness: ['wink', 'hop', ['✨'], 'playful'], glee: ['laugh', 'bounce', ['😆'], 'gleeful'], giddiness: ['silly', 'spin', ['✨'], 'giddy'],
    goofiness: ['silly', 'wobble', ['🤪'], 'goofy'], cheerfulness: ['happy', 'hop', ['🌼'], 'cheerful'], friendliness: ['happy', 'wave', ['👋'], 'friendly'],
    energy: ['excited', 'jump', ['⚡'], 'full of energy'], thrill: ['excited', 'bounce', ['🎢'], 'thrilled'], ticklishness: ['laugh', 'shiver', ['😆'], 'ticklish'],
    // love and admiration
    bliss: ['warm', 'float', ['🌸'], 'blissful'], adoration: ['love', 'nuzzle', ['💖'], 'adoring'], infatuation: ['kiss', 'float', ['💕'], 'smitten'],
    sweetness: ['kiss', 'nuzzle', ['💕'], 'sweet'], starstruck: ['starry', 'pop', ['🌟', '✨'], 'starstruck'], kindness: ['caring', 'nod', ['💚'], 'kind'],
    // cool and focused
    coolness: ['cool', 'lean', ['😎'], 'cool'], smugness: ['smirk', 'puff', [], 'smug'], bravado: ['cool', 'puff', ['💪'], 'fearless'],
    focus: ['focused', 'nod', [], 'focused'], concentration: ['focused', 'lean', ['💡'], 'concentrating'],
    // sleepy, bored and peaceful
    sleepiness: ['sleepy', 'droop', ['💤'], 'sleepy'], drowsiness: ['yawn', 'sway', [], 'drowsy'], boredom: ['bored', 'sigh', ['💤'], 'bored'],
    tranquility: ['calm', 'float', ['🍃'], 'tranquil'],
    // snacks
    hunger: ['yum', 'bounce', ['🍪'], 'hungry'], craving: ['yum', 'lean', ['🍪', '🍩'], 'craving snacks'],
    // innocent, shy and sulky
    innocence: ['whistle', 'sway', ['🎵'], 'innocent'], shyness: ['embarrassed', 'shrink', ['💗'], 'shy'], flattery: ['embarrassed', 'nuzzle', ['💗'], 'flattered'],
    sulkiness: ['pout', 'huff', [], 'sulky'], grumpiness: ['pout', 'huff', ['💢'], 'grumpy'], irritation: ['annoyed', 'tap', ['💢'], 'irritated'],
    // lonely, startled and in a spin
    loneliness: ['wistful', 'droop', [], 'lonely'], disbelief: ['shocked', 'recoil', ['❓'], 'in disbelief'], panic: ['scared', 'shake', ['❗', '💦'], 'panicking'],
    dizziness: ['dizzy', 'dizzy', ['💫'], 'dizzy']
  };
  /** An emotion word or a face name → { face, motion, fx, label }. */
  function feelOf(w) {
    const e = EMOTIONS[w];
    if (e) return { face: e[0], motion: e[1], fx: e[2], label: e[3] };
    const f = FACES[w] ? w : 'neutral';
    return { face: f, motion: FACE_MOTION[f] || '', fx: f === 'love' ? ['💚', '💕'] : [], label: FACE_FEEL[f] || '' };
  }
  const faceOf = (w) => feelOf(w).face;
  const feelLabel = (w) => feelOf(w).label || 'calm';
  /* The big Ezeekiel also has a body: a little robe and scarf, arms and legs, riding a broom. It hangs below his
     head on the same 64-unit grid (the drawing spills out of the box), drawn facing right: CSS mirrors it when he
     flies left. All of it sits behind his head except his arms, which can reach up in front of it (chin, cheer…).
     His colours come from CSS variables, so the whole body can change colour with his mood. */
  const RIG_BACK = '<g class="ez-rig ez-rig-back">' +
    '<g class="ez-scarf-tail"><path class="ez-scarf" d="M22 60.4C16 60.6 11.4 63 7.6 67.4l2.6 2.2c2.8-3.4 6.4-5.4 11.6-5.8z"/>' +
    '<path class="ez-scarf" d="M21 63.6c-4.6.8-8.2 3-10.6 6.6l2.8 1.6c2-3 4.8-4.8 8.4-5.4z"/></g>' +
    '<path class="ez-robe" d="M25.4 55.5h13.2q3.6 0 4.6 5.2l2.6 13.6q.6 3.4-2.9 3.4H20.1q-3.5 0-2.9-3.4l2.6-13.6q1-5.2 4.6-5.2z"/>' +
    '<path class="ez-scarf" d="M19.6 58.2q12.4 6.4 24.8 0l.8 4.6q-13.2 6.6-26.4 0z"/>' +
    '<g class="ez-leg l"><path class="ez-limb leg" d="M26.5 76v8.6"/><path class="ez-shoe" d="M23.6 84.2h5.6q3.4 0 3.4 2.6t-3.4 2.4h-5.6q-1.6 0-1.6-2.5t1.6-2.5z"/></g>' +
    '<g class="ez-leg r"><path class="ez-limb leg" d="M37.5 76v8.6"/><path class="ez-shoe" d="M34.6 84.2h5.6q3.4 0 3.4 2.6t-3.4 2.4h-5.6q-1.6 0-1.6-2.5t1.6-2.5z"/></g>' +
    '<g class="ez-broom"><path class="ez-straw" d="M1.6 76.6L-5.4 75.2Q-12.6 73.6-19 71.4Q-17 79.6-19.4 87.6Q-12.4 85.4-5.4 83.6L1.6 82.2Z"/>' +
    '<path class="ez-straw-line" d="M-3.6 77.4L-16.4 74.6M-3.6 79.4L-17.4 79.6M-3.6 81.4L-16.6 84.6"/>' +
    '<path class="ez-stick" d="M-1 79.4L70 73.4"/><path class="ez-stick-hi" d="M4 78.4L66 73.2"/><path class="ez-band" d="M-.6 75.6l3.8-.4.6 7.2-3.8.4z"/></g></g>';
  // What he can hold: a palette and a paintbrush, or a mini laptop on his broomstick (CSS shows them when JS says so: data-tool)
  const TOOLS = {
    palette: '<g class="ez-tool palette"><g transform="rotate(-62 22 76.2)"><path d="M9.6 77.6C7 71.6 13 66.8 21 67.3S35.4 72 33.8 77.4S27 79.6 24.6 81.4S12.6 84 9.6 77.6Z" fill="#e7bd86" stroke="#8a5a2b"/>' +
      '<circle cx="13.6" cy="75.6" r="2" fill="#ef4444"/><circle cx="17" cy="71.3" r="2" fill="#facc15"/><circle cx="22.6" cy="70.2" r="2" fill="#22c55e"/><circle cx="28.2" cy="72" r="2" fill="#3b82f6"/>' +
      '<circle cx="16.8" cy="79.4" r="1.9" fill="#a855f7"/></g></g>',
    brush: '<g class="ez-tool brush"><path d="M42 69V97" fill="none" stroke="#8a5a2b" stroke-width="3.6" stroke-linecap="round"/><path d="M41.3 70V96" fill="none" stroke="#d9a066" stroke-width="1.1" stroke-linecap="round"/>' +
      '<rect x="39.7" y="95.2" width="4.6" height="6.2" rx=".8" fill="#cbd5e1" stroke="#64748b" stroke-width=".7"/><path class="ez-bristle" d="M39.2 101.2h5.6q1.2 4.8-2.8 9.2q-4-4.4-2.8-9.2z"/></g>',
    laptop: '<g class="ez-tool laptop"><path class="ez-beam" d="M68.4 56.6L62.6 69.8L47 58L52 42Z" fill="#a7f3d0"/>' +
      '<path d="M43 72.6L62 70.9L65 73.5L45.4 75.5Z" fill="#94a3b8" stroke="#334155" stroke-width=".8" stroke-linejoin="round"/>' +
      '<path d="M62 70.9L68.8 55L72.2 56.7L65 73.5Z" fill="#cbd5e1" stroke="#334155" stroke-width=".8" stroke-linejoin="round"/><path d="M62.4 70L68.5 55.8" stroke="#6ee7b7" stroke-width="1.2" stroke-linecap="round"/></g>'
  };
  const RIG_FRONT = '<g class="ez-rig ez-rig-front">' + TOOLS.laptop +
    '<g class="ez-arm l"><path class="ez-limb" d="M22 63v12.4"/>' + TOOLS.palette + '<circle class="ez-hand" cx="22" cy="76.2" r="2.7"/></g>' +
    '<g class="ez-arm r"><path class="ez-limb" d="M42 63v12.4"/>' + TOOLS.brush + '<circle class="ez-hand" cx="42" cy="76.2" r="2.7"/></g></g>';
  // His own gradients, coloured by his mood (the shared #ez-grad stays mint for the little faces in the chat)
  const MAIN_DEFS = '<defs><radialGradient id="ez-grad-main" cx="38%" cy="30%" r="75%"><stop offset="0" class="ez-s1"/><stop offset=".45" class="ez-s2"/>' +
    '<stop offset="1" class="ez-s3"/></radialGradient><linearGradient id="ez-robe" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="ez-s3"/>' +
    '<stop offset="1" class="ez-s4"/></linearGradient></defs>';
  const face = (mood, cls) => {
    const f = faceOf(mood), main = cls === 'ez-main';
    return `<svg class="ez-svg${cls ? ' ' + cls : ''}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${main ? MAIN_DEFS + RIG_BACK : ''}` +
      `<circle class="ez-body" cx="32" cy="32" r="29"/><g class="ez-tint">${tintOf(f)}</g>` +
      '<ellipse class="ez-shine" cx="21" cy="16.5" rx="8.5" ry="5" transform="rotate(-28 21 16.5)"/>' +
      `<g class="ez-look"><g class="ez-mood">${FACES[f]}</g></g>${main ? RIG_FRONT : ''}</svg>`;
  };
  function tintOf(f) { return TINT[f] ? `<circle cx="32" cy="32" r="29" fill="url(#ez-${TINT[f]})"/>` : ''; }
  // His big face can talk: it is drawn twice, once without the mouth area and once with only the mouth area,
  // which JS squashes for each word he says (every one of the 52 mouths fits inside that little box).
  // The clip sits inside the squashed group, so only what is in the box gets squashed (not his eyes too)
  function talkFace(inner) {
    return `<g clip-path="url(#ez-clip-face)">${inner}</g><g class="ez-mouth"><g clip-path="url(#ez-clip-mouth)">${inner}</g></g>`;
  }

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
      <linearGradient id="ez-hot" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ff2d2d" stop-opacity=".72"/><stop offset=".6" stop-color="#ff4d3d" stop-opacity=".2"/><stop offset="1" stop-color="#ff4d3d" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="ez-cold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#4f46e5" stop-opacity=".66"/><stop offset=".55" stop-color="#60a5fa" stop-opacity=".2"/><stop offset="1" stop-color="#60a5fa" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="ez-sick" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stop-color="#4d7c0f" stop-opacity=".62"/><stop offset=".55" stop-color="#a3a30d" stop-opacity=".2"/><stop offset="1" stop-color="#a3a30d" stop-opacity="0"/>
      </linearGradient>
      <radialGradient id="ez-blush" cx="50%" cy="64%" r="55%">
        <stop offset="0" stop-color="#ff5c8a" stop-opacity=".55"/><stop offset="1" stop-color="#ff5c8a" stop-opacity="0"/>
      </radialGradient>
      <clipPath id="ez-clip-face"><path clip-rule="evenodd" d="M-20 -20H84V84H-20ZM20 36.5V52H44V36.5Z"/></clipPath>
      <clipPath id="ez-clip-mouth"><rect x="20" y="36.5" width="24" height="15.5"/></clipPath>
    </defs></svg>
    <span class="ez-home" aria-hidden="true"></span>
    <div class="ez-trail" aria-hidden="true"></div>
    <div class="ez to-left" data-pose="ride">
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
        <button type="button" class="chat-icon-btn" data-chat="talk" aria-label="Listen: ${name} reads out loud" aria-pressed="false" title="Listen: he reads it out loud">${ICON.listen}</button>
        <button type="button" class="chat-icon-btn" data-chat="voice" aria-label="${name}'s voice" aria-pressed="true" title="Sound on (click to mute)">${ICON.sound}</button>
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
      <p class="chat-foot mono">${AI_ON ? 'typed questions are answered by Claude · please don\'t share private info' : 'runs in your browser · nothing is sent anywhere'}</p>
    </section>
    <section class="chat-stage" data-mode="show" data-tail="left" tabindex="-1" aria-label="${name} is talking">
      <div class="stage-card">
        <div class="stage-top">
          <span class="stage-step mono"></span>
          <button type="button" class="chat-icon-btn" data-stage="talk" aria-label="Listen: ${name} reads out loud" aria-pressed="false" title="Listen: he reads it out loud">${ICON.listen}</button>
          <button type="button" class="chat-icon-btn" data-stage="voice" aria-label="${name}'s voice" aria-pressed="true" title="Sound on (click to mute)">${ICON.sound}</button>
          <button type="button" class="chat-icon-btn" data-stage="chat" aria-label="Open the chat" title="Chat">${ICON.chat}</button>
          <button type="button" class="chat-icon-btn" data-stage="close" aria-label="Close" title="Close">${ICON.close}</button>
        </div>
        <div class="stage-body" aria-live="polite">
          <h3 class="stage-title"></h3>
          <div class="stage-text chat-rich"></div>
          <div class="stage-ask chat-rich"></div>
        </div>
        <div class="stage-chips"></div>
        <div class="stage-foot">
          <button type="button" class="chat-icon-btn" data-stage="prev" aria-label="Previous stop" title="Back">${ICON.prev}</button>
          <button type="button" class="chat-icon-btn stage-play" data-stage="toggle"></button>
          <button type="button" class="chat-icon-btn" data-stage="next" aria-label="Next stop" title="Next">${ICON.next}</button>
          <div class="stage-bar" aria-hidden="true"><span></span></div>
        </div>
      </div>
    </section>`;
  document.body.appendChild(root);

  const ez = $('.ez', root);
  const ezBtn = $('.ez-btn', ez);
  const ezSquash = $('.ez-squash', ez);
  const ezMood = $('.ez-main .ez-mood', ez);
  const ezTint = $('.ez-main .ez-tint', ez);
  const ezLook = $('.ez-main .ez-look', ez);
  const fx = $('.ez-fx', ez);
  const trailLayer = $('.ez-trail', root);           // sparkles, dust and fireflies from his broom tricks
  const bubbleText = $('.ez-bubble-text', ez);
  const homeEl = $('.ez-home', root);
  const panel = $('.chat-panel', root);
  const log = $('.chat-log', root);
  const form = $('.chat-form', root);
  const input = $('.chat-input', root);
  const sendBtn = $('.chat-send', root);
  const feel = $('.chat-feel', panel);
  const headSlot = $('.chat-head .ez-slot', panel);
  // His speech bubble: he explains things in it while the chat is folded away, during the tour, and as you scroll
  const stage = $('.chat-stage', root);
  const stageCard = $('.stage-card', stage);
  const stageStep = $('.stage-step', stage);
  const stageBody = $('.stage-body', stage);
  const stageTitle = $('.stage-title', stage);
  const stageText = $('.stage-text', stage);
  const stageAsk = $('.stage-ask', stage);
  const stageChips = $('.stage-chips', stage);
  const stageBar = $('.stage-bar span', stage);
  const stagePlay = $('[data-stage="toggle"]', stage);
  const stagePrev = $('[data-stage="prev"]', stage);
  panel.inert = true;
  stage.inert = true;
  ezMood.innerHTML = talkFace(FACES.neutral);   // his big face can move its mouth

  // State shared by the parts below
  let touring = false, tour = null;            // the self-playing guided tour
  let staging = false;                         // he has something to say in his speech bubble…
  let sayOn = false;                           // …and the bubble is out right now (it waits while he flies)
  let sayHeld = false, sayFar = false;         // held back until he gets there / he's on a long flight
  let sayW = 0, sayH = 0, saySide = '';        // the bubble's size and which side of him it hangs on
  let saySec = '';                             // the section he's explaining as you scroll
  let sayLang = '';                            // the language of what's in it (a Claude answer in Spanish: a Spanish voice)
  let sayAuto = false, sayAutoTimer = 0;       // short notes go away by themselves once read
  let typeQ = [], typeI = 0, typeTimer = 0, typeMs = 0, sayWords = 0;   // the words still to come out
  let song = null;                             // the song he's singing right now (singing: near the end)
  let quiet = false;                           // "be quiet": no explaining as you scroll
  try { quiet = localStorage.getItem('portfolio-chat-quiet') === '1'; } catch (e) { /* private mode */ }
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
  let mode = 'home';                           // home | docked | perched | peek | drag | fling | play (a broom trick)
  let napProp = null;                          // the bed or tree he summoned for a nap (see sleep)
  let homeAt = null;                           // a spot the visitor dropped him on (else the corner)
  let hang = null;                             // where he's hanging out while he wanders around (else his corner)
  let stand = null;                            // { el, dx }: he's standing on top of something on the page
  let wTok = 0;                                // a wandering step in progress stops when this changes
  let dockSlot = null;                         // the chat-header seat he sits in
  let autoScrollUntil = 0;                     // we're scrolling the page ourselves: don't get dizzy
  let facing = 'left';                         // which way his broom points (in his corner: into the page)
  function setMode(m) {
    if (mode === 'peek' && m !== 'peek') gazeHold = 0;       // stop staring at the page once he's out
    if (mode === 'play' && m !== 'play') anticStop();        // anything else he's asked to do ends a trick
    if (m !== 'home') { offFloor(); napOff(); }              // …and a wander, and a nap in his bed
    mode = m;
    root.dataset.ez = m;
  }
  function offFloor() {                        // he isn't hanging out anywhere (on his feet or in the air) any more
    hang = null;
    stand = null;
    wTok++;
    ez.classList.remove('standing', 'walking', 'running');
    if (ez.dataset.tool) { delete ez.dataset.tool; if (poseHold) setPose(''); }      // (and puts away what he had in his hands)
  }
  function setFacing(dir) {
    if (dir === facing) return;
    facing = dir;
    ez.classList.toggle('to-left', dir === 'left');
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
    if (sayOn) sayPlace(false);                // his speech bubble comes along
  }
  const navBottom = () => { const n = $('.nav'); return n ? Math.max(0, n.getBoundingClientRect().bottom) : 0; };   // keep off the menu bar
  const below = () => S * 0.42;                // his body and broom hang this far below his head (CSS --ez-below)
  const clampX = (x) => Math.min(Math.max(x, 8), innerWidth - S - 8);
  const clampY = (y) => Math.min(Math.max(y, 8), innerHeight - S - below() - 8);
  const homeBase = () => (homeAt ? { x: clampX(homeAt.x), y: clampY(homeAt.y) } : { x: base.x, y: base.y });
  const homeSpot = () => (hang ? { x: clampX(hang.x), y: hang.floor ? floorY() : clampY(hang.y) } : homeBase());   // (wandering: where he's hanging out)
  const FEET = 89.4 / 64;                      // the soles of his shoes, below the top of his head (in head sizes)
  const floorY = () => base.y;                 // "the floor": along the bottom of the screen, level with his corner
  const onFloor = () => Math.abs(me.y - floorY()) < 3;

  // Little body animations run on the graphics card (Web Animations on an HTML element)
  const moveFx = (frames, opts) => (!reduceMotion && ezSquash.animate ? ezSquash.animate(frames, Object.assign({ easing: 'ease-out' }, opts)) : null);
  const land = () => moveFx([{ transform: 'scale(1.12, .86)' }, { transform: 'scale(.95, 1.06)' }, { transform: 'none' }], { duration: 380 });

  let anim = 0, flightDone = null;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function stopMoving() {
    cancelAnimationFrame(anim);
    anim = 0;
    ez.classList.remove('flying', 'walking', 'running');
    if (flightDone) { const done = flightDone; flightDone = null; done(); }
  }
  /** Fly to a spot ({x, y, s}, or a function returning one for targets that move) with a little hop and lean. */
  function flyTo(to, o = {}) {
    stopMoving();
    hideBubble();
    ez.classList.remove('standing');           // (back on his broom)
    const target = typeof to === 'function' ? to : () => to;
    const from = { x: me.x, y: me.y, s: me.s };
    const first = target();
    const dist = Math.hypot(first.x - from.x, first.y - from.y);
    const ms = reduceMotion ? 0 : o.ms || Math.min(1000, 360 + dist * 0.8);
    const arc = o.arc != null ? o.arc : Math.min(80, dist * 0.16);
    sayFar = ms > 0 && dist > 30;              // a real trip: his speech bubble waits until he lands
    if (sayFar) sayCheck();
    if (Math.abs(first.x - from.x) > 24) setFacing(first.x < from.x ? 'left' : 'right');   // broom first
    if (ms && dist > 30) ez.classList.add('flying');                                      // legs kick, scarf flutters
    if (ms && dist > 70 && !o.quiet) moveFx([T('none'), T('translateY(3px) scale(1.1, .86)', 0.16), T('translateY(-2px) scale(.93, 1.09)', 0.4), T('none')], { duration: Math.min(620, ms * 0.8) });
    return new Promise((resolve) => {
      const finish = () => {
        anim = 0; flightDone = null; me.r = 0; place();
        ez.classList.remove('flying');
        if (!o.quiet && dist > 4) land();
        if (sayFar) { sayFar = false; sayCheck(); }
        resolve();
      };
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
        if (dist > 260 && t > 0.12 && t < 0.9) trail(now);                                   // (a long one: sparkles off his broom)
        if (t < 1) anim = requestAnimationFrame(step); else finish();
      })(t0);
    });
  }
  // Once he's at rest he turns to face into the page
  const faceIn = () => setFacing(me.x + S / 2 > innerWidth / 2 ? 'left' : 'right');
  function goHome(o) {
    dockSlot = null;
    offFloor();                                // (from wherever he was wandering: back to his corner)
    setMode('home');
    return flyTo(homeSpot, o).then(() => { if (mode === 'home' && !anim) faceIn(); });
  }

  /** Walk (or run, o.run; o.speed: px a second) along what he's standing on, to x; o.y(): the height to keep (it may scroll), or null
      when it's gone. o.back: moonwalk (he keeps facing the other way). Like flyTo, stopMoving() cuts it short. */
  function walkTo(x, o = {}) {
    stopMoving();
    hideBubble();
    const x0 = me.x, dist = Math.abs(x - x0), dir = x < x0 ? -1 : 1;
    const ms = reduceMotion ? 0 : (dist / (o.speed || (o.run ? 270 : o.back ? 70 : 95))) * 1000;
    if (dist > 2) setFacing((o.back ? -dir : dir) < 0 ? 'left' : 'right');
    return new Promise((resolve) => {
      const finish = () => {
        anim = 0; flightDone = null; me.r = 0; place();
        ez.classList.remove('walking', 'running');
        ez.classList.add('standing');
        resolve();
      };
      if (!ms || dist < 2) { me.x = x; if (o.y) { const y = o.y(); if (y != null) me.y = y; } finish(); return; }
      flightDone = resolve;
      ez.classList.remove('flying');
      ez.classList.add('standing', o.run ? 'running' : 'walking');
      const t0 = performance.now(), lean = o.run ? dir * 9 : 0;
      (function step(now) {
        const t = Math.min(1, (now - t0) / ms), e = t * t * (3 - 2 * t);
        me.x = x0 + (x - x0) * (t < 1 ? (e + t) / 2 : 1);      // (a gentle start and stop, a steady pace between)
        if (o.y) {
          const y = o.y();
          if (y == null) { finish(); return; }                  // what he was walking on has scrolled away
          me.y = y;
        }
        me.r = lean * Math.min(1, t * 5, (1 - t) * 5);
        place();
        if (o.run) trail(now, 'feet');
        if (t < 1) anim = requestAnimationFrame(step); else finish();
      })(t0);
    });
  }
  // Standing on top of something (a heading, a card): his feet on its top edge, wherever it has scrolled to
  function standSpot() {
    if (!stand || !stand.el.isConnected) return null;
    const r = anchorRect(stand.el), y = r.top - FEET * S + 2, A = area();
    if (y < A.t - S * 0.3 || y > innerHeight - S * FEET - 4 || r.width < S * 0.8) return null;
    return { x: clamp(r.left + stand.dx, r.left - S * 0.15, r.right - S * 0.85), y };
  }
  function followStand() {                     // the page scrolled under him: ride along on it, or hop off once it's gone
    const p = standSpot();
    if (!p) { goHome(); return; }
    me.x = p.x;
    me.y = p.y;
    hang = p;
    place();
  }

  // Sitting in the chat header: follow the seat while the panel slides in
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
  // Where he goes when he isn't showing anything: his seat in the open chat, or his corner
  function rest() {
    if (isOpen()) dock(headSlot);
    else { cancelAnimationFrame(glue); goHome(); }
  }

  // Perching next to something he is showing you (when the chat is folded away)
  let perchEl = null, perchTimer = 0;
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
    const r = anchorRect(el), top = navBottom() + 8;        // stay below the nav bar…
    const right = isOpen() && !sheet() ? panel.getBoundingClientRect().left - 8 : innerWidth - 8;   // …and off the open chat
    // While he talks about it, he sits on whichever side leaves room for his speech bubble, so it doesn't cover the thing
    const need = (sayW || 340) + SAY_GAP + S * 1.32 + 20;     // (his broom sticks out too)
    let x, y;
    if (staging && right - r.right < need && r.left - 8 >= need) {
      x = r.left - 12 - S; y = r.top + r.height / 2 - S / 2;                        // beside it on the left…
      if (r.height > S * 2) { x = r.left - S * 0.4; y = r.top - S * 0.5; }          // …or on its top-left corner
    } else {
      x = r.right + 12; y = r.top + r.height / 2 - S / 2;                           // beside it…
      if (x + S > right || r.height > S * 2) { x = r.right - S * 0.6; y = r.top - S * 0.5; }   // …or on its top-right corner
    }
    if (y < top) y = r.bottom - S * 0.5;
    return { x: Math.min(clampX(x), Math.max(8, right - S)), y: Math.max(top, clampY(y)) };
  }
  function clearPerch() { clearTimeout(perchTimer); perchEl = null; }
  const perched = () => mode === 'perched' && !!perchEl;
  function perch(el, ms = 9000) {
    if (!el || mode === 'drag' || mode === 'fling') return Promise.resolve();
    const r = el.getBoundingClientRect();
    if (staging && sheet()) {                       // phones: he talks from his corner, so his bubble never covers the thing
      clearPerch();
      lookAt(r.left + r.width / 2, r.top + r.height / 2, 4000);
      return mode === 'home' ? Promise.resolve() : goHome();
    }
    clearPerch();
    setMode('perched');
    perchEl = el;
    perchTimer = setTimeout(leavePerch, ms);
    lookAt(r.left + r.width / 2, r.top + r.height / 2, 3000);
    // aim at where it is on every frame, then hold on while its reveal animation finishes; he turns to it and points
    return flyTo(() => perchSpot(el)).then(() => {
      if (!perched()) return;
      glueTo(() => perchSpot(el), 900, perched);
      const b = el.getBoundingClientRect();
      setFacing(b.left + b.width / 2 < me.x + S / 2 ? 'left' : 'right');
      setPose('point', 2400);
    });
  }
  function leavePerch() {
    if (mode !== 'perched') return;
    clearPerch();
    hideBubble();
    rest();
  }

  // Hiding: he peeks in from the right edge until clicked
  function peek() {
    clearPerch();
    setMode('peek');
    const y = clampY(innerHeight * 0.55);
    return flyTo({ x: innerWidth - S * 0.42, y }).then(() => {
      if (mode !== 'peek') return;
      me.r = -18;
      setFacing('left');
      place();
      lookAt(0, y + S / 2, 1e9);
    });
  }
  function comeOut() {
    homeAt = null;
    gazeHold = 0;
    goHome().then(() => { setMood('happy', 2500); if (showBubble('Peekaboo! 👋', 3500)) utter('Peekaboo!'); });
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
    const dx = e.clientX - (press.lx == null ? press.sx : press.lx);
    press.lx = e.clientX;
    if (Math.abs(dx) > 3) setFacing(dx < 0 ? 'left' : 'right');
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
    const caught = mode === 'play';                   // grabbed in the middle of a trick
    stopMoving();
    clearPerch();
    hideBubble();
    wake(true);
    setMode('drag');
    sayCheck();                                       // the speech bubble waits until he's put down
    me.r = 0;
    if (me.s !== 1) { me.s = 1; if (press) press.ox = press.oy = S / 2; }      // (grabbed while he was big: his own size again, right under the pointer)
    setMood(caught ? 'laugh' : 'excited');
    setPose('flail');                                 // arms and legs going
    if (caught) { shout(pick(['You caught me! 😆', 'Hey, I was flying! 😆', 'Caught! 😳'])); found('caught'); }
  }
  const bonk = () => moveFx([{ transform: 'scale(.86, 1.1)' }, { transform: 'none' }], { duration: 220 });
  function fling(vx, vy) {
    setMode('fling');
    if (reduceMotion || Math.hypot(vx, vy) < 150) { drop(false); return; }
    if (Math.hypot(vx, vy) > 900) found('fling');   // thrown hard
    let last = performance.now(), hard = false;
    (function step(now) {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      const k = Math.exp(-2.6 * dt);                  // air friction
      vx *= k; vy *= k;
      me.x += vx * dt; me.y += vy * dt;
      const maxX = innerWidth - S - 6, maxY = innerHeight - S - below() - 6;
      if (me.x < 6 || me.x > maxX) { hard = hard || Math.abs(vx) > 1400; me.x = Math.min(Math.max(me.x, 6), maxX); vx *= -0.55; bonk(); }
      if (me.y < 6 || me.y > maxY) { hard = hard || Math.abs(vy) > 1400; me.y = Math.min(Math.max(me.y, 6), maxY); vy *= -0.55; bonk(); }
      if (Math.abs(vx) > 120) setFacing(vx < 0 ? 'left' : 'right');
      me.r = Math.max(-22, Math.min(22, vx * 0.012));
      place();
      if (Math.hypot(vx, vy) > 50) anim = requestAnimationFrame(step);
      else { anim = 0; drop(hard); }
    })(last);
  }
  function drop(dizzy) {
    me.r = 0;
    setPose('');
    // dropped near his corner: back into it; anywhere else becomes his new spot (but never on the menu bar)
    const floor = navBottom() + 6;
    homeAt = Math.hypot(me.x - base.x, me.y - base.y) < 90 ? null : { x: me.x, y: Math.max(me.y, floor) };
    wanderPauseUntil = Date.now() + (homeAt ? 120000 : 20000);   // put somewhere on purpose: he stays there a while
    setMode('home');
    const spot = homeSpot();                          // (let go past an edge: back onto the screen)
    if (homeAt && spot.x === me.x && spot.y === me.y) { place(); land(); sayFar = false; faceIn(); }
    else flyTo(homeSpot, { ms: 300, arc: 0 }).then(() => { if (mode === 'home' && !anim) faceIn(); });
    sayCheck();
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
    if (e.pointerType === 'mouse') onPointer(e);       // waves when you linger near him, dizzy when you shake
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

  /* ---------- Moods: each emotion is a face, a little body move and sometimes particles ---------- */
  let moodNow = 'neutral', moodTimer = 0, reel = 0;
  const T = (transform, offset) => (offset == null ? { transform } : { transform, offset });
  // Brief Web Animations on his body (the graphics card does the work; nothing keeps running afterwards)
  const MOTIONS = {
    pop: [[T('none'), T('scale(1.12)'), T('none')], 320],
    hop: [[T('none'), T('translateY(-12px) scale(.96, 1.05)', 0.4), T('scale(1.06, .95)', 0.75), T('none')], 460],
    bounce: [[T('none'), T('translateY(-10px)', 0.25), T('scale(1.06, .94)', 0.45), T('translateY(-5px)', 0.7), T('none')], 760],
    jump: [[T('none'), T('translateY(-34px) scale(.94, 1.07)', 0.4), T('translateY(0) scale(1.14, .86)', 0.78), T('none')], 720],
    tilt: [[T('none'), T('rotate(-12deg)', 0.3), T('rotate(-12deg)', 0.7), T('none')], 950],
    lean: [[T('none'), T('translateX(5px) rotate(8deg)', 0.3), T('translateX(5px) rotate(8deg)', 0.72), T('none')], 1000],
    float: [[T('none'), T('translateY(-9px) scale(1.04)', 0.5), T('none')], 1400],
    wobble: [[T('none'), T('rotate(-8deg)'), T('rotate(8deg)'), T('rotate(-6deg)'), T('rotate(5deg)'), T('none')], 650],
    spin: [[T('rotate(0deg)'), T('rotate(360deg)')], 700],
    shiver: [[T('none')].concat(Array.from({ length: 8 }, (_, i) => T(`translateX(${i % 2 ? 1.8 : -1.8}px) scale(.97)`)), [T('none')]), 640],
    shrink: [[T('none'), T('translateY(3px) scale(.86)', 0.3), T('translateY(3px) scale(.88)', 0.75), T('none')], 1100],
    nuzzle: [[T('none'), T('rotate(-7deg) scale(1.05)'), T('rotate(6deg) scale(1.05)'), T('rotate(-4deg)'), T('none')], 1000],
    bow: [[T('none'), T('translateY(5px) rotate(-16deg) scale(.96)', 0.4), T('translateY(5px) rotate(-16deg) scale(.96)', 0.65), T('none')], 1000],
    sway: [[T('none'), T('rotate(-6deg)'), T('rotate(6deg)'), T('none')], 1600],
    nod: [[T('none'), T('translateY(4px) scale(1.03, .97)'), T('none'), T('translateY(4px) scale(1.03, .97)'), T('none')], 700],
    shake: [[T('none'), T('translateX(-5px) rotate(-4deg)'), T('translateX(5px) rotate(4deg)'), T('translateX(-4px) rotate(-3deg)'), T('translateX(4px) rotate(3deg)'), T('none')], 520],
    breathe: [[T('none'), T('scale(1.05)', 0.45), T('none')], 1800],
    huff: [[T('none'), T('scale(1.1, .92)', 0.25), T('scale(.97, 1.03)', 0.55), T('none')], 650],
    droop: [[T('none'), T('translateY(5px) scale(1.03, .94)', 0.4), T('translateY(5px) scale(1.03, .94)', 0.8), T('none')], 1300],
    puff: [[T('none'), T('scale(1.16)', 0.35), T('scale(1.16)', 0.7), T('none')], 950],
    recoil: [[T('none'), T('translateX(9px) rotate(10deg) scale(.95)', 0.25), T('translateX(9px) rotate(10deg) scale(.95)', 0.7), T('none')], 900],
    tap: [[T('none'), T('translateY(-4px)'), T('none'), T('translateY(-4px)'), T('none'), T('translateY(-4px)'), T('none')], 900],
    turn: [[T('none'), T('translateX(4px) rotate(18deg)', 0.3), T('translateX(4px) rotate(18deg)', 0.75), T('none')], 1100],
    sigh: [[T('none'), T('translateY(-3px) scale(1.07)', 0.3), T('translateY(3px) scale(.97)', 0.7), T('none')], 1300],
    dizzy: [[T('none'), T('rotate(-14deg)'), T('rotate(12deg)'), T('rotate(-8deg)'), T('none')], 1000],
    wave: [[T('none'), T('rotate(-7deg)'), T('rotate(5deg)'), T('rotate(-4deg)'), T('none')], 900]
  };
  function showFace(m) {                           // m: an emotion word ("pride") or a face ("proud")
    const f = feelOf(m);
    if (f.face !== moodNow) {
      moodNow = f.face;
      ezMood.innerHTML = talkFace(FACES[f.face]);
      ezTint.innerHTML = tintOf(f.face);
    }
    paint(f.face);                                   // his colour…
    posture();                                       // …and how he holds his arms
    if (f.motion === 'wave') setPose('wave', 1600);
    feel.textContent = f.label ? 'feeling ' + f.label : 'portfolio guide';
    const mv = MOTIONS[f.motion];                    // replays even when the face stays the same
    if (mv) moveFx(mv[0], { duration: mv[1], easing: 'ease-in-out' });
    if (f.fx.length) puff(f.fx, f.fx.length + 1);
  }
  /** Show an emotion; after `ms` drift back to his resting face. */
  function setMood(m, ms) {
    if (asleep && m !== 'sleepy') return;
    clearTimeout(moodTimer);
    stopReel();
    showFace(m || 'neutral');
    if (ms) moodTimer = setTimeout(() => showFace(asleep ? 'sleepy' : 'neutral'), ms);
  }
  const emote = (w, ms) => setMood(w, ms == null ? 5000 : ms);
  // "Show me your emotions": a quick highlight reel, one feeling from most families
  const REEL = ['delight', 'amusement', 'affection', 'awe', 'silliness', 'astonishment', 'pride', 'heartbreak', 'anger', 'fear',
    'embarrassment', 'mischief', 'confidence'];
  function stopReel() { if (reel) { clearInterval(reel); reel = 0; } }
  function playReel() {
    clearTimeout(moodTimer);
    stopReel();
    let i = 0;
    const tick = () => {
      if (i >= REEL.length) { stopReel(); setMood('happiness', 2500); return; }
      showFace(REEL[i++]);
    };
    tick();
    reel = setInterval(tick, 900);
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
  function wave() {
    setPose('wave', 1500);
    moveFx([{ transform: 'none' }, { transform: 'rotate(-9deg)' }, { transform: 'rotate(7deg)' }, { transform: 'rotate(-5deg)' },
      { transform: 'rotate(4deg)' }, { transform: 'none' }], { duration: 950 });
  }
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
  let giggles = [];
  function giggle() {
    const now = performance.now();
    giggles = giggles.filter((t) => now - t < 4000).concat(now);
    if (giggles.length >= 6) { giggles = []; overheat(); return; }       // six tickles in four seconds: too much!
    setMood('laugh', 1800); puff(['😆', '✨'], 2); voiceGiggle(); found('tickle');
  }
  function overheat() {
    holdHue('red', 3500);
    ez.classList.add('glitch');
    setTimeout(() => ez.classList.remove('glitch'), 900);
    setMood('dizzy', 2800);
    puff(['🔥', '💨', '♨️'], 5);
    sfx('error');
    shout('⚠️ Overheating! Too many tickles! 🔥', 2200);
    found('overheat');
  }

  /* ---------- His colours: his whole body follows his mood ----------
     Each palette: highlight, middle, base, shade, glow, accent (scarf and shoes). They're CSS variables on
     .ez-btn, registered in chatbot.css so that one colour fades into the next. */
  const HUES = {
    mint: ['#e6fdf1', '#7ee8bf', '#14b8a6', '#0f766e', 'rgba(45, 212, 191, .85)', '#fb7185'],
    sun: ['#fffbe6', '#fde68a', '#f59e0b', '#b45309', 'rgba(251, 191, 36, .85)', '#8b5cf6'],
    orange: ['#fff4e6', '#fdba74', '#f97316', '#c2410c', 'rgba(249, 115, 22, .8)', '#38bdf8'],
    gold: ['#fffbeb', '#fcd34d', '#d97706', '#92400e', 'rgba(245, 158, 11, .85)', '#e11d48'],
    pink: ['#fff0f7', '#f9a8d4', '#ec4899', '#9d174d', 'rgba(236, 72, 153, .85)', '#a78bfa'],
    peach: ['#fff7ed', '#fed7aa', '#fb923c', '#c2410c', 'rgba(251, 146, 60, .75)', '#2dd4bf'],
    red: ['#fff1f2', '#fca5a5', '#ef4444', '#991b1b', 'rgba(239, 68, 68, .9)', '#facc15'],
    sky: ['#f0f9ff', '#7dd3fc', '#0ea5e9', '#0369a1', 'rgba(14, 165, 233, .8)', '#fb923c'],
    blue: ['#eff6ff', '#93c5fd', '#3b82f6', '#1e40af', 'rgba(59, 130, 246, .85)', '#fde047'],
    indigo: ['#eef2ff', '#a5b4fc', '#6366f1', '#3730a3', 'rgba(99, 102, 241, .85)', '#f472b6'],
    violet: ['#f5f3ff', '#c4b5fd', '#8b5cf6', '#5b21b6', 'rgba(139, 92, 246, .85)', '#fbbf24'],
    lavender: ['#faf5ff', '#e9d5ff', '#c084fc', '#7e22ce', 'rgba(192, 132, 252, .8)', '#34d399'],
    ice: ['#ecfeff', '#a5f3fc', '#22d3ee', '#0e7490', 'rgba(34, 211, 238, .85)', '#f43f5e'],
    ocean: ['#e0f2fe', '#5eead4', '#0d9488', '#134e4a', 'rgba(13, 148, 136, .85)', '#fbbf24'],
    lime: ['#f7fee7', '#d9f99d', '#84cc16', '#3f6212', 'rgba(132, 204, 22, .8)', '#a855f7'],
    gray: ['#f8fafc', '#cbd5e1', '#94a3b8', '#475569', 'rgba(148, 163, 184, .7)', '#60a5fa']
  };
  const HUE_VARS = ['--ez-c1', '--ez-c2', '--ez-c3', '--ez-c4', '--ez-glow', '--ez-acc'];
  const PARTY = ['mint', 'sun', 'orange', 'red', 'pink', 'violet', 'indigo', 'blue', 'sky', 'ice', 'ocean', 'lime'];
  let hueNow = '', hueHold = '', hueTimer = 0, party = 0;
  function applyHue(h) {
    if (!HUES[h] || h === hueNow) return;
    hueNow = h;
    HUE_VARS.forEach((k, i) => ezBtn.style.setProperty(k, HUES[h][i]));
    ez.dataset.hue = h;
  }
  /** The colour that goes with a face, unless the visitor picked one ("turn blue") or it's party time. */
  function paint(f) { if (!party && !hueHold) applyHue(FACE_HUE[f] || 'mint'); }
  function holdHue(h, ms = 60000) {
    stopParty();
    clearTimeout(hueTimer);
    hueHold = HUES[h] ? h : '';
    applyHue(hueHold || FACE_HUE[moodNow] || 'mint');
    if (hueHold) hueTimer = setTimeout(releaseHue, ms);
  }
  function releaseHue() { clearTimeout(hueTimer); stopParty(); hueHold = ''; paint(moodNow); }
  function stopParty() { if (party) { clearInterval(party); party = 0; } }
  function partyTime(ms = 9000) {                    // "party mode": every colour, one after another
    releaseHue();
    let i = PARTY.indexOf(hueNow) + 1;
    const next = () => applyHue(PARTY[i++ % PARTY.length]);
    next();
    party = setInterval(next, reduceMotion ? 900 : 420);
    puff(['🎉', '🎊', '🌈', '✨'], 6);
    hueTimer = setTimeout(releaseHue, ms);
  }
  applyHue('mint');

  /* ---------- His arms: a pose for each face (the shapes are in chatbot.css); a trick can hold one for a while ---------- */
  let poseHold = '', poseTimer = 0;
  function posture() {
    const p = poseHold || (asleep ? 'droop' : FACE_POSE[moodNow]) || 'ride';
    if (ez.dataset.pose !== p) ez.dataset.pose = p;
  }
  function setPose(p, ms) {
    clearTimeout(poseTimer);
    poseHold = p || '';
    posture();
    if (p && ms) poseTimer = setTimeout(() => { poseHold = ''; posture(); }, ms);
  }

  // A word that pops up over his head ("Wheee!"). It floats along with him, a little behind, like a balloon (so it never
  // spins with him), stays clear of whatever he's carrying, and always fits on the screen.
  let bubble = null, bubbleRaf = 0, bubbleAt = '';   // (bubbleAt: 'under' him or 'beside' him, when there's something over his head that mustn't be covered)
  function bubbleSpot(b) {                           // its bottom edge: over his head, or over what he's carrying. No room up there: under him
    const held = loot.find((q) => q.mode === 'held'), top = navBottom() + b.h + 8;
    const mid = me.y + S / 2, half = (S / 2) * me.s;            // (he may be far away, or right up against the screen)
    const over = mid - half - b.gap - (held ? held.h * held.k : 0), foot = mid + half + below() * me.s + b.h + 18;
    if (!b.where) b.where = bubbleAt === 'beside' ? 'beside' : (bubbleAt === 'under' || over < top) && foot < innerHeight - 6 ? 'under' : 'over';
    const x = me.x + S / 2 + (b.where === 'beside' ? towardMiddle() * (half + S * 0.2 + 6 + b.w / 2) : 0);
    return { x: Math.min(Math.max(x, b.w / 2 + 8), innerWidth - b.w / 2 - 8), y: Math.max(b.where === 'beside' ? mid + b.h / 2 + 8 : b.where === 'under' ? foot : over, top) };
  }
  function bubbleStep(now) {
    const b = bubble;
    bubbleRaf = b ? requestAnimationFrame(bubbleStep) : 0;
    if (!b) return;
    const p = bubbleSpot(b), f = 1 - Math.exp(-Math.max(0, now - b.at) / (b.where === 'under' ? 35 : 110));      // (under him: closer, so he doesn't land on it)
    b.at = now;
    b.x += (p.x - b.x) * f;
    b.y += (p.y - b.y) * f;
    b.s.style.translate = `${(b.x - b.x0).toFixed(1)}px ${(b.y - b.y0).toFixed(1)}px`;
  }
  function shout(text, ms = 1400, cls) {             // (cls 'mono': looks like code, for the hacker and 404 memes)
    if (document.hidden) return;
    $$('.ez-shout', root).forEach((s) => s.remove());
    const s = document.createElement('span');
    s.className = 'ez-shout' + (cls ? ' ' + cls : '');
    s.textContent = text;
    if (bubbleAt === 'beside') s.style.maxWidth = `${((towardMiddle() < 0 ? me.x : innerWidth - me.x - S) - S * 0.2 - 14).toFixed(0)}px`;
    root.appendChild(s);
    const b = { s, w: s.offsetWidth, h: s.offsetHeight, where: '', gap: cls === 'big' && sheet() ? -2 : 8, at: performance.now() }, p = bubbleSpot(b);      // (phones: closer to him, off the buttons)
    Object.assign(b, { x: p.x, y: p.y, x0: p.x, y0: p.y });
    s.style.left = p.x.toFixed(1) + 'px';
    s.style.top = p.y.toFixed(1) + 'px';
    const gone = () => { s.remove(); if (bubble === b) bubble = null; };
    if (reduceMotion || typeof s.animate !== 'function') { setTimeout(gone, ms); return; }
    bubble = b;
    if (!bubbleRaf) bubbleRaf = requestAnimationFrame(bubbleStep);
    const at = (y, sc) => `translate(-50%, -100%) translateY(${y}px) scale(${sc})`;
    const a = s.animate([
      { transform: at(8, 0.5), opacity: 0 },
      { transform: at(-4, 1.08), opacity: 1, offset: 0.16 },
      { transform: at(-8, 1), opacity: 1, offset: 0.8 },
      { transform: at(-20, 0.95), opacity: 0 }
    ], { duration: ms, easing: 'ease-out', fill: 'both' });
    a.onfinish = a.oncancel = gone;
  }

  // What he leaves in the air behind him: sparkles off the end of his broom, dust when he sweeps (or runs: 'feet'),
  // a heart he draws, smoke from a rocket ride
  let trailAt = 0, trailLive = 0;
  function trail(now, kind) {
    if (reduceMotion || document.hidden || typeof trailLayer.animate !== 'function') return;
    const feet = kind === 'feet';
    if (trailLive > (kind === 'heart' ? 90 : 40) || now - trailAt < (kind === 'heart' ? 26 : kind === 'dust' ? 110 : feet ? 130 : 50)) return;
    trailAt = now;
    const back = kind === 'heart' ? 0 : (facing === 'left' ? 1 : -1) * (feet ? 0.25 : 0.77);
    const a = (me.r * Math.PI) / 180, ox = back * S * me.s, oy = (kind === 'heart' ? 0.7 : feet ? 0.84 : 0.74) * S * me.s;
    const x = me.x + S / 2 + ox * Math.cos(a) - oy * Math.sin(a) + (Math.random() - 0.5) * (kind === 'heart' ? 2 : 7);
    const y = me.y + S / 2 + ox * Math.sin(a) + oy * Math.cos(a) + (Math.random() - 0.5) * (kind === 'heart' ? 2 : 7);
    const p = document.createElement('span');
    p.className = 'ez-spark' + (kind ? ' ' + (feet ? 'dust' : kind) : '');
    if (kind !== 'dust' && !feet && kind !== 'smoke') p.style.color = kind === 'heart' ? '#f472b6' : HUES[hueNow][1];
    trailLayer.appendChild(p);
    trailLive++;
    const dust = kind === 'dust' || feet || kind === 'smoke', drift = dust ? (back > 0 ? 1 : -1) * 16 : (Math.random() - 0.5) * 10;
    const at = (dx, dy, sc) => `translate(${(x + dx).toFixed(1)}px, ${(y + dy).toFixed(1)}px) scale(${sc})`;
    const an = p.animate([{ transform: at(0, 0, dust ? 0.5 : 1), opacity: 0.95 }, { transform: at(drift, dust ? -12 : 8, dust ? 1.6 : 0.2), opacity: 0 }],
      { duration: kind === 'heart' ? 1800 : dust ? 900 : 650, easing: kind === 'heart' ? 'cubic-bezier(.7, 0, .9, .4)' : 'ease-out', fill: 'both' });
    an.onfinish = an.oncancel = () => { p.remove(); trailLive--; };
  }

  /** Fly along a path: at(t) → { x, y, r } for t from 0 to 1. o: { keepFacing, trail: true | 'dust' | 'heart' }.
      Like flyTo, stopMoving() cuts it short (the promise still resolves). */
  function flyPath(at, ms, o = {}) {
    stopMoving();
    hideBubble();
    ez.classList.toggle('standing', !!o.onFoot);    // (o.onFoot: a hop or a bounce on his feet, broom away)
    return new Promise((resolve) => {
      if (reduceMotion || !ms) { const p = at(1); me.x = p.x; me.y = p.y; me.r = 0; me.s = 1; place(); resolve(); return; }
      flightDone = resolve;
      if (!o.onFoot) ez.classList.add('flying');
      const t0 = performance.now();
      let px = me.x, push = 0;
      (function step(now) {
        const t = Math.min(1, (now - t0) / ms), p = at(t), dx = p.x - px;
        px = p.x;
        if (!o.keepFacing) {                         // he turns round once he's really heading the other way
          if (dx && (dx < 0) !== (facing === 'left')) { push += Math.abs(dx); if (push > 14) { setFacing(dx < 0 ? 'left' : 'right'); push = 0; } } else push = 0;
        }
        me.x = p.x; me.y = p.y; me.r = p.r || 0; me.s = p.s || 1;
        place();
        // (spinning letters as he passes them, a DVD bounce's corners…; returning true ends the path there)
        if (o.each && o.each(t, now) === true) { anim = 0; flightDone = null; ez.classList.remove('flying'); resolve(); return; }
        if (o.trail) trail(now, o.trail === true ? '' : o.trail);
        if (t < 1) anim = requestAnimationFrame(step);
        else { anim = 0; flightDone = null; ez.classList.remove('flying'); resolve(); }
      })(t0);
    });
  }

  /* ---------- Broom tricks: now and then he takes off by himself (or when asked) ----------
     Each one is a little flight plan that ends back in his corner (or his seat in the open chat). Grabbing him,
     opening the chat, the tour or anything he has to show stops it on the spot (setMode → anticStop). */
  let flyOn = BOT.flyAround !== false && !/[?&]still(?:[=&]|$)/.test(location.search);    // ?still: no tricks (tests)
  try { if (localStorage.getItem(STILL_KEY) === '1') flyOn = false; } catch (e) { /* private mode */ }
  let anticTok = 0, anticTimer = 0, anticLast = '', lastScrollAt = 0, firefly = null, ptr = null;
  let ride = null;                                   // riding along while the visitor scrolls (below)
  const clamp = (v, a, b) => Math.min(Math.max(v, a), Math.max(a, b));
  const lerp = (a, b, t) => a + (b - a) * t;
  const towardMiddle = () => (me.x + S / 2 > innerWidth / 2 ? -1 : 1);
  // Where he can fly: on screen, below the menu bar and off the open chat, with room for his broom
  function area() {
    const right = isOpen() && !sheet() ? panel.getBoundingClientRect().left - 8 : innerWidth - 8;
    const l = 8 + S * 0.3, t = navBottom() + 12;
    return { l, t, r: Math.max(l, right - S * 1.3), b: Math.max(t, innerHeight - S - below() - 8) };
  }

  /* ---------- What his newer tricks are made of: props, a beat, the dance floor, and the page itself ---------- */
  const rnd = (a, b) => a + Math.random() * (b - a);
  // Wait up to ms, but stop waiting as soon as the trick is called off
  async function hold(ok, ms) {
    const end = performance.now() + ms;
    while (ok() && performance.now() < end) await wait(Math.min(200, end - performance.now()));
    return ok();
  }
  const onScreen = (el, pad = 0) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > navBottom() + pad && r.top < innerHeight - pad && r.right > 0 && r.left < innerWidth;
  };
  // Something a trick needs on screen: there already, or (only when the visitor asked for that trick) scrolled into view
  async function bringUp(el, asked, ok) {
    if (!el) return false;
    if (onScreen(el, 40)) return true;
    if (!asked) return false;
    await scrollIntoArea(el);
    return ok() && onScreen(el);
  }
  // What's under a spot on the page (not him, not the 3D background)
  const pageAt = (x, y) => (document.elementsFromPoint ? document.elementsFromPoint(x, y) : [])
    .find((el) => !root.contains(el) && el.id !== 'bg' && el !== document.documentElement && el !== document.body) || null;
  const BUSY = 'a, button, input, textarea, select, label, summary, [role="button"], .magnetic, .sphere, .cred-card, .nav';
  function spotFree(x, y) {                          // resting there, would he cover something the visitor might click?
    for (const [dx, dy] of [[0.5, 0.5], [0.15, 0.3], [0.85, 0.3], [0.5, 1.1], [0.5, 1.35]]) {
      const el = pageAt(x + S * dx, y + S * dy);
      if (el && el.closest(BUSY)) return false;
    }
    return true;
  }
  // Things he can stand on: headings and the tops of cards. topSpot: his feet on its top edge, dx from its left
  const SURFACES = '.section-head h2, #hero-first, #hero-last, .stat.glass, .skill-group.glass, .project-card.glass, .tl-card.glass, .profile-badge';
  function topSpot(el, dx) {
    const r = anchorRect(el);
    return { x: clamp(r.left + dx, r.left - S * 0.15, r.right - S * 0.85), y: r.top - FEET * S + 2 };
  }
  function pickSurface(avoid) {
    const A = area(), panelL = isOpen() && !sheet() ? panel.getBoundingClientRect().left : innerWidth;
    const ok = $$(SURFACES).filter((el) => {
      if (el === avoid || (stand && el === stand.el)) return false;
      const r = anchorRect(el), y = r.top - FEET * S + 2;
      if (r.width < S * 1.2 || y < A.t || y > A.b - S * 0.3 || r.left < 4 || r.right > Math.min(innerWidth - 4, panelL - S)) return false;
      const above = pageAt(r.left + Math.min(r.width / 2, S), r.top - S * 0.6);   // (nothing sitting on it there)
      return !above || !above.closest('a, button, input, .nav, .project-card, .stat, .skill-group, .tl-card');
    });
    return ok.length ? pick(ok) : null;
  }
  async function landOn(el, dx, ok) {
    await flyTo(() => topSpot(el, dx), { arc: 36 });
    if (!ok()) return false;
    ez.classList.add('standing');
    dust();
    return true;
  }
  function dust(n = 6) {                             // …with a puff of dust to both sides of his shoes
    if (reduceMotion || document.hidden || typeof trailLayer.animate !== 'function' || trailLive > 40) return;
    const x = me.x + S / 2, y = me.y + FEET * S - 5;
    for (let i = 0; i < n; i++) {
      const p = document.createElement('span'), dir = i % 2 ? 1 : -1, far = S * rnd(0.35, 0.75), up = rnd(2, 12);
      p.className = 'ez-spark dust';
      trailLayer.appendChild(p);
      trailLive++;
      const at = (f, u, sc) => `translate(${(x + dir * (S * 0.12 + f)).toFixed(1)}px, ${(y - u).toFixed(1)}px) scale(${sc})`;
      const an = p.animate([{ transform: at(0, 0, 0.35), opacity: 0.75 }, { transform: at(far, up, rnd(0.8, 1.25).toFixed(2)), opacity: 0 }],
        { duration: rnd(480, 760), easing: 'cubic-bezier(.1, .7, .3, 1)', fill: 'both' });
      an.onfinish = an.oncancel = () => { p.remove(); trailLive--; };
    }
  }
  // Somewhere in the open for a trick done on the spot (out of the chat header, off the floor, room around him)
  async function toStage(ok) {
    const A = area();
    const x = clamp(me.x + towardMiddle() * S * 1.2, A.l + S * 0.5, A.r - S * 0.5), y = clamp(me.y - S * 1.4, A.t + S * 1.2, A.b - S * 0.6);
    await flyTo({ x, y }, { arc: 20, quiet: true });
    return ok();
  }
  // The dance floor: the bottom of the screen (beside the open chat, if it's open)
  async function toFloor(ok, x) {
    const A = area(), y = floorY();
    let tx = clamp(x != null ? x : me.x, A.l, A.r);
    if (sheet()) tx = clamp(tx, innerWidth * 0.3, A.r);
    const drop = y - me.y;
    if (Math.abs(me.y - y) > 2 || Math.abs(me.x - tx) > 2) await flyTo({ x: tx, y }, { arc: 24 });
    if (!ok()) return false;
    ez.classList.add('standing');
    if (drop > S) dust();
    return true;
  }

  // Props for the memes (sunglasses, a loading bar, a flash, a spotlight…): all of them go when the trick ends
  let props = [], undo = [];
  const atEnd = (fn) => { undo.push(fn); };          // something else to put right then (however it ends)
  function prop(cls, html, where) {
    const el = document.createElement('span');
    el.className = cls;
    el.setAttribute('aria-hidden', 'true');
    if (html) el.innerHTML = html;
    (where || root).appendChild(el);
    props.push(el);
    return el;
  }
  function propsOff() {
    props.forEach((p) => p.remove());
    props = [];
    undo.splice(0).forEach((fn) => { try { fn(); } catch (err) { console.error('[chatbot]', err); } });
    lootOff();                                       // (whatever he was holding or had thrown is back in its place)
    ez.classList.remove('glitch', 'gone', 'npc', 'hot', 'near');
    delete ez.dataset.dance;
    delete ez.dataset.tool;
  }
  /* Things he conjures up for what he's doing: a bed or a tree for a nap, a microphone to sing, a book for a story, a
     thought bubble while he thinks… They pop in with a sparkle and go again by themselves (ms) or when it's over.
     at: hand (beside him), head (over his head), under (a bed he lies in), behind (a tree he leans on). In his seat in
     the open chat there's no room beside him, so they go over his head there. */
  const summoned = new Set();
  function summon(char, o = {}) {
    if (!char || document.hidden) return null;
    let at = o.at || 'hand';
    if (at === 'hand' && mode === 'docked') at = 'head';
    const el = document.createElement('span');
    el.className = 'ez-summon ' + at;
    el.setAttribute('aria-hidden', 'true');
    el.textContent = char;
    ez.appendChild(el);
    summoned.add(el);
    if (!reduceMotion && typeof el.animate === 'function') {
      el.animate([{ transform: 'scale(0) rotate(-25deg)', opacity: 0 }, { transform: 'scale(1.18) rotate(4deg)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }],
        { duration: 440, easing: 'cubic-bezier(.3, 1.4, .5, 1)' });
    }
    if (o.ms) el.ezTimer = setTimeout(() => unsummon(el), o.ms);
    return el;
  }
  function unsummon(el) {
    if (!el) return;
    clearTimeout(el.ezTimer);
    summoned.delete(el);
    if (!el.isConnected) return;
    if (reduceMotion || document.hidden || typeof el.animate !== 'function') { el.remove(); return; }
    const a = el.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(0) rotate(25deg)', opacity: 0 }], { duration: 260, easing: 'ease-in', fill: 'forwards' });
    a.onfinish = a.oncancel = () => el.remove();
  }
  // One at a time beside him: a new thing in his hand replaces the last (a bed or a tree stays until he wakes up)
  function summonFor(char, ms) {
    summoned.forEach((el) => { if (!el.classList.contains('under') && !el.classList.contains('behind')) unsummon(el); });
    return summon(char, { ms: ms || 3200 });
  }
  const fade = (el, to, ms = 300) => (el && el.animate ? el.animate([{ opacity: to ? 0 : 1 }, { opacity: to ? 1 : 0 }], { duration: ms, fill: 'forwards' }) : null);
  const SHADES = '<svg viewBox="0 0 16 5" shape-rendering="crispEdges"><path fill="#0b0f0e" d="M0 0h16v1H0zM1 1h6v2H1zM2 3h4v1H2zM9 1h6v2H9zM10 3h4v1h-4z"/>' +
    '<path fill="#fff" d="M2 1h1v1H2zM3 2h1v1H3zM10 1h1v1h-1zM11 2h1v1h-1z"/></svg>';
  function sprout(chars, n) {                        // little things popping up out of the ground at his feet
    if (reduceMotion || typeof trailLayer.animate !== 'function') return;
    const fy = me.y + FEET * S;
    for (let i = 0; i < n; i++) {
      const p = document.createElement('span');
      p.className = 'ez-sprout';
      p.textContent = chars[i % chars.length];
      trailLayer.appendChild(p);
      props.push(p);
      const x = me.x + S / 2 + (i - (n - 1) / 2) * 15 + rnd(-3, 3), at = (sc) => `translate(${x.toFixed(1)}px, ${fy.toFixed(1)}px) translate(-50%, -100%) scale(${sc})`;
      p.animate([{ transform: at(0) }, { transform: at(1) }], { duration: 420, delay: i * 90, easing: 'cubic-bezier(.3, 1.6, .5, 1)', fill: 'both' });
    }
  }
  function confetti(n) {                             // paper confetti raining down the screen
    if (reduceMotion || document.hidden || typeof trailLayer.animate !== 'function') return;
    const cols = ['#f472b6', '#fde047', '#4ade80', '#38bdf8', '#a78bfa', '#fb923c'];
    for (let i = 0; i < n; i++) {
      const p = document.createElement('span');
      p.className = 'ez-confetti';
      p.style.background = cols[i % cols.length];
      trailLayer.appendChild(p);
      const x = Math.random() * innerWidth, dx = rnd(-70, 70), rot = rnd(-600, 600);
      const a = p.animate([{ transform: `translate(${x.toFixed(0)}px, -20px) rotate(0deg)` },
        { transform: `translate(${(x + dx).toFixed(0)}px, ${innerHeight + 20}px) rotate(${rot.toFixed(0)}deg)` }],
      { duration: rnd(1700, 2700), delay: rnd(0, 600), easing: 'cubic-bezier(.3, .1, .7, 1)', fill: 'both' });
      a.onfinish = a.oncancel = () => p.remove();
    }
  }
  const boop = (i) => voiceGo((t) => beep(t, BEEPS[i % BEEPS.length], 0.08, 0.06));   // a little note (rising, one after another)

  // Moving the page itself: cards flip over in 3D, icons bounce… added on top of whatever they're already doing
  function play3D(el, kind) {
    if (!el || typeof el.animate !== 'function') return null;
    const K = {
      flip: [[{ transform: 'perspective(900px) rotateY(0deg)' }, { transform: 'perspective(900px) rotateY(360deg)' }], 950, 'cubic-bezier(.45, .05, .3, 1)'],
      tumble: [[{ transform: 'perspective(900px) rotateX(0deg)' }, { transform: 'perspective(900px) rotateX(360deg)' }], 950, 'cubic-bezier(.45, .05, .3, 1)'],
      bounce: [[{ transform: 'translateY(0)' }, { transform: 'translateY(-14px) scale(1.08)', offset: 0.35 }, { transform: 'translateY(0) scale(1.04, .96)', offset: 0.7 },
        { transform: 'translateY(0)' }], 620, 'ease-out'],
      wobble: [[{ transform: 'rotate(0deg)' }, { transform: 'rotate(-3deg)' }, { transform: 'rotate(3deg)' }, { transform: 'rotate(-2deg)' }, { transform: 'rotate(0deg)' }], 700, 'ease-in-out']
    }[kind];
    if (!K) return null;
    try { return el.animate(K[0], { duration: K[1], easing: K[2], composite: 'add' }); } catch (e) { return el.animate(K[0], { duration: K[1], easing: K[2] }); }
  }
  // The big name at the top (or a heading), one letter per box so each one can spin in 3D; put back afterwards
  function letterize(el) {
    if (!el) return null;
    if (el.ezSplit) return el.ezSplit;
    const text = el.dataset.text || el.textContent;
    if (!text.trim() || el.textContent !== text || el.dataset.decoding != null) return null;      // (still decoding its scramble: leave it be)
    const cs = getComputedStyle(el);
    const grad = /text/.test(cs.backgroundClip || '') || /text/.test(cs.webkitBackgroundClip || '');
    const spot = [], node = el.firstChild, range = document.createRange();      // where every letter is now, so that the word keeps its exact shape
    if (node && node.nodeType === 3) {
      for (let i = 0; i < text.length; i++) {
        if (/\s/.test(text[i]) || (i && /[\uD800-\uDBFF]/.test(text[i - 1]))) continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        spot.push(range.getBoundingClientRect());
      }
    }
    el.textContent = '';
    const spans = [];
    for (const ch of text) {
      if (/\s/.test(ch)) { el.appendChild(document.createTextNode(ch)); continue; }
      const s = document.createElement('span');
      s.className = 'ez-letter' + (grad ? ' grad' : '');
      s.textContent = ch;
      el.appendChild(s);
      spans.push(s);
    }
    if (spans.length && spot.length === spans.length) {                         // (letters on their own lose their kerning: put each one back where it was)
      const ls = getComputedStyle(spans[0]), pad = parseFloat(ls.paddingLeft) || 0, base = parseFloat(ls.marginLeft) || 0;
      const now = spans.map((s) => s.getBoundingClientRect()), off = spot.map((r, i) => r.left - now[i].left - pad);
      spans.forEach((s, i) => {
        const d = off[i] - (i && Math.abs(now[i].top - now[i - 1].top) < 4 ? off[i - 1] : 0);
        if (Math.abs(d) > 0.04 && Math.abs(d) < 14) s.style.marginLeft = `${(base + d).toFixed(2)}px`;
      });
      if (spans.some((s, i) => Math.abs(s.getBoundingClientRect().left + pad - spot[i].left) > 2)) spans.forEach((s) => { s.style.marginLeft = ''; });
    }
    if (grad) {                                      // each letter gets its own slice of the gradient, so the word still reads as one
      el.classList.add('ez-split');
      const b = el.getBoundingClientRect();
      spans.forEach((s) => {
        const r = s.getBoundingClientRect();
        s.style.backgroundSize = `${b.width.toFixed(1)}px ${b.height.toFixed(1)}px`;
        s.style.backgroundPosition = `${(b.left - r.left).toFixed(1)}px ${(b.top - r.top).toFixed(1)}px`;
      });
    }
    el.ezSplit = { el, text, spans };
    return el.ezSplit;
  }
  // The first time a heading is seen it decodes itself, letter by letter: wait until it can be read
  async function readable(els, ok) {
    const busy = (e) => e.dataset.decoding != null || (e.matches('[data-scramble]') && !e.dataset.text);
    for (let i = 0; i < 40 && ok() && els.some(busy); i++) await wait(60);
    return ok();
  }
  function unletterizeLater(el, ms) {
    clearTimeout(el.ezSplitTimer);
    const put = () => {
      if (!el.ezSplit) return;
      el.textContent = el.ezSplit.text;
      el.classList.remove('ez-split');
      el.ezSplit = null;
    };
    if (ms > 0) el.ezSplitTimer = setTimeout(put, ms);
    else put();                                      // (0: right now, so a trick that ends never leaves the name in pieces)
  }
  function spinLetter(s) {
    if (!s || typeof s.animate !== 'function') return;
    s.animate([{ transform: 'perspective(600px) rotateY(0deg)' },
      { transform: 'perspective(600px) rotateY(180deg) translateY(-14px) scale(1.15)', offset: 0.5 },
      { transform: 'perspective(600px) rotateY(360deg)' }], { duration: 720, easing: 'cubic-bezier(.35, .6, .35, 1)' });
  }
  function waveLetters(el) {                         // all the letters, one after another (clicking the name does this)
    const sp = letterize(el);
    if (!sp) return false;
    sp.spans.forEach((s, i) => setTimeout(() => spinLetter(s), i * 55));
    unletterizeLater(el, sp.spans.length * 55 + 900);
    return true;
  }
  // He flies along just above the words, and each letter spins as he passes over it
  async function spinWords(els, ok, asked) {
    els = els.filter(Boolean);
    if (!els.length || !(await bringUp(els[0], asked, ok))) return false;
    let any = false;
    for (const el of els) {
      if (!ok() || (onScreen(el) && !(await readable([el], ok)))) return any;
      const sp = onScreen(el) && letterize(el);
      if (!sp) continue;
      any = true;
      const A = area(), r = anchorRect(el), y = clamp(r.top - S * 1.25, A.t, A.b);
      const x0 = clamp(r.left - S * 0.9, A.l - S * 0.3, A.r), x1 = clamp(r.right - S * 0.2, A.l, A.r + S * 0.3);
      await flyTo({ x: x0, y }, { arc: 30, quiet: true });
      if (!ok()) { unletterizeLater(el, 0); return any; }
      setFacing('right');
      const xs = sp.spans.map((s) => { const b = s.getBoundingClientRect(); return b.left + b.width / 2; });
      let next = 0;
      await flyPath((t) => ({ x: lerp(x0, x1, t), y: y + Math.sin(t * Math.PI * 3) * 5, r: 6 }), clamp((x1 - x0) * 3.4, 900, 3200), {
        keepFacing: true, trail: true,
        each: () => { while (next < xs.length && me.x + S * 0.55 >= xs[next]) { spinLetter(sp.spans[next++]); if (next % 2) boop(next); } }
      });
      while (next < xs.length) spinLetter(sp.spans[next++]);   // (cut short: the rest spin anyway)
      unletterizeLater(el, 1100);
    }
    return any;
  }
  const visibleTitle = () => $$('.section-head h2').find((h) => onScreen(h, 60));
  const CARDS = '.stat.glass, .skill-group.glass, .project-card.glass, .tl-card.glass';

  // A little beat for a dance he was asked to do: a kick on every beat, a tick between, a robot bleep now and then
  let beat = null;
  function kick(s, at) {
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.setValueAtTime(140, at);
    o.frequency.exponentialRampToValueAtTime(48, at + 0.12);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.25, at + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
    o.connect(g);
    g.connect(s.out);
    o.start(at);
    o.stop(at + 0.18);
    s.nodes.push(o);
  }
  function beatOn(bpm, ms) {
    beatOff();
    if (!voiceOn || !actx || document.hidden || song) return;
    const go = () => {
      if (!voiceOn || song || beat || !actx || actx.state !== 'running') return;
      const s = { nodes: [], out: actx.createGain() }, spb = 60 / bpm, t0 = actx.currentTime + 0.05, n = Math.floor(ms / 1000 / spb);
      s.out.gain.value = 0.42;                       // (as loud as his songs)
      s.out.connect(actx.destination);
      beat = s;
      clearTimeout(audioRestTimer);
      for (let i = 0; i < n; i++) {
        const at = t0 + i * spb;
        kick(s, at);
        hat(s, at + spb / 2, s.out);
        if (i % 4 === 3) tone(s, at + spb / 2, BEEPS[(i * 2) % BEEPS.length], 0.09, 'square', 0.05, s.out);
      }
      s.end = setTimeout(() => { if (beat === s) beatOff(); }, ms + 300);
    };
    if (actx.state === 'running') go(); else actx.resume().then(go).catch(() => {});
  }
  function beatOff() {
    const s = beat;
    if (!s) return;
    beat = null;
    clearTimeout(s.end);
    if (actx) {
      const now = actx.currentTime;
      try { s.out.gain.setValueAtTime(s.out.gain.value, now); s.out.gain.linearRampToValueAtTime(0.0001, now + 0.1); } catch (e) { /* already gone */ }
      s.nodes.forEach((n) => { try { n.stop(now + 0.12); } catch (e) { /* already stopped */ } });
      setTimeout(() => { try { s.out.disconnect(); } catch (e) { /* already gone */ } }, 300);
    }
    audioRest();
  }

  /* His dances: how his arms and legs move is in chatbot.css ([data-dance]); here, his body, the beat and what he says.
     body: a loop of Web Animation keyframes (ms long); run: anything extra (a moonwalk glides, a dab switches sides) */
  const DANCES = {
    robot: { say: 'Beep boop — robot mode! 🤖', mood: 'focus', bpm: 110, ms: 1090, ease: 'steps(4, end)',
      body: [T('none'), T('translateX(-4px) rotate(-6deg)', 0.25), T('translateY(-3px)', 0.5), T('translateX(4px) rotate(6deg)', 0.75), T('none')], sfx: 'beepboop' },
    floss: { say: 'Flossin’! 🕺', mood: 'cheekiness', bpm: 124, ms: 480, dir: 'alternate', body: [T('translateX(-4px)'), T('translateX(4px)')] },
    dab: { say: 'Dab! 😎', mood: 'coolness', bpm: 100, ms: 1200, body: [T('rotate(-12deg)'), T('rotate(-12deg)')], run: dabRun },
    moonwalk: { say: 'Smooth moves… 🌙', mood: 'coolness', bpm: 108, ms: 560, body: [T('none'), T('translateY(-2px)'), T('none')], run: moonRun },
    shuffle: { say: 'Shuffle time! 👟', mood: 'energy', bpm: 128, ms: 470,
      body: [T('none'), T('translate(-3px, -5px)', 0.25), T('none', 0.5), T('translate(3px, -5px)', 0.75), T('none')] },
    disco: { say: 'Disco fever! 🪩', mood: 'elation', bpm: 118, ms: 1020, party: true, body: [T('rotate(-6deg)'), T('rotate(6deg) translateY(-3px)'), T('rotate(-6deg)')] },
    sprinkler: { say: 'The sprinkler! 💦', mood: 'silliness', bpm: 112, ms: 1600, ease: 'steps(6, end)', dir: 'alternate', body: [T('rotate(-10deg)'), T('rotate(12deg)')] },
    'running-man': { say: 'Running man! 🏃', mood: 'energy', bpm: 120, ms: 500, body: [T('none'), T('translateY(-4px)'), T('none')] },
    headspin: { say: 'Headspin! 🌀', mood: 'thrill', bpm: 126, ms: 380, ease: 'linear',
      body: [T('translateY(88%) rotate(180deg) scaleX(1)'), T('translateY(88%) rotate(180deg) scaleX(-1)'), T('translateY(88%) rotate(180deg) scaleX(1)')] },
    'wave-dance': { say: 'Riding the wave! 🌊', mood: 'playfulness', bpm: 104, ms: 1150,
      body: [T('none'), T('translateY(-4px) rotate(-5deg)'), T('translateY(2px) rotate(4deg)'), T('none')] },
    hype: { say: "LET'S GOOO! 🔥", mood: 'elation', bpm: 132, ms: 455,
      body: [T('none'), T('translateY(-16px) scale(.96, 1.05)', 0.4), T('translateY(0) scale(1.08, .92)', 0.75), T('none')] },
    vibe: { say: 'Just vibing… 🎧', mood: 'calmness', face: 'cool', bpm: 92, ms: 1300, body: [T('rotate(-5deg)'), T('rotate(5deg) translateY(-2px)'), T('rotate(-5deg)')] }
  };
  async function dabRun(ok, ms) {
    for (let i = 0; i < Math.max(2, Math.round(ms / 1200)) && ok(); i++) {
      setFacing(i % 2 ? 'left' : 'right');
      moveFx(MOTIONS.pop[0], { duration: 260 });
      if (i % 2 === 0) puff(['😎'], 1);
      await hold(ok, 1200);
    }
  }
  async function moonRun(ok) {                       // he glides backwards one way, then the other
    const A = area(), x0 = me.x, span = Math.min(S * 2.6, (A.r - A.l) / 3);
    await walkTo(clamp(x0 + (me.x + S / 2 > innerWidth / 2 ? -span : span), A.l, A.r), { back: true });
    if (ok()) await walkTo(x0, { back: true });
  }
  async function danceAs(style, ok, asked) {
    const D = DANCES[style] || DANCES.vibe, ms = asked ? 6000 : 4200;
    if (!(await toFloor(ok))) return;
    setFacing(towardMiddle() < 0 ? 'left' : 'right');
    ez.dataset.dance = style;
    emote(D.mood, ms + 800);
    if (D.face) setMood(D.face, ms);
    shout(D.say, 1600);
    if (D.party) partyTime(ms);
    if (asked) beatOn(D.bpm, ms); else if (D.sfx) sfx(D.sfx);
    const body = moveFx(D.body, { duration: D.ms, iterations: Infinity, direction: D.dir || 'normal', easing: D.ease || 'ease-in-out' });
    const notes = setInterval(() => puff(['🎵', '🎶', '♪'], 1), 900);
    try {
      if (D.run) await D.run(ok, ms); else await hold(ok, ms);
    } finally {
      clearInterval(notes);
      if (body) body.cancel();
    }
    if (!ok()) return;
    delete ez.dataset.dance;
    beatOff();
    setPose('');
    emote('pride', 2200);
    puff(['✨', '⭐'], 3);
    shout(pick(['Ta-da! ✨', 'Nailed it! 😎', '*bows* 🙇', 'Thank you, thank you! ✨']));
    await hold(ok, 1100);
  }
  const NPC_LINES = ['Hello, traveler.', 'Nice portfolio we have here.', `Have you seen ${FIRST}'s projects?`, 'I sell potions. Just kidding.',
    'Lovely weather on this page today.', 'I heard the Skills section is nice this time of year.'];
  let npcAt = 0;

  /* ---------- Mischief with the page: what the newer page tricks are made of ---------- */
  // Beside something, on whichever side of it has more room (worked out on every frame, as the page may move).
  // side: which side of it he's on (-1 left, 1 right), so he can turn to face it
  const besideSpot = (el) => () => {
    const r = el.getBoundingClientRect(), A = area(), right = r.left + r.width / 2 < innerWidth / 2;
    return { x: clamp(right ? r.right + S * 0.15 : r.left - S * 1.15, A.l, A.r), y: clamp(r.top + r.height * 0.3 - S / 2, A.t, A.b), side: right ? 1 : -1 };
  };
  function spinEl(el, deg, ms) {                     // a whole spin in 3D, on top of whatever it's already doing
    if (!el || typeof el.animate !== 'function') return null;
    const f = [{ transform: 'rotateY(0deg)' }, { transform: `rotateY(${deg}deg)` }], o = { duration: ms, easing: 'cubic-bezier(.2, .7, .3, 1)' };
    try { return el.animate(f, Object.assign({ composite: 'add' }, o)); } catch (e) { return el.animate(f, o); }
  }
  function swapFor(ch) {                             // a wrong letter of the same kind (a vowel for a vowel), in the same case
    const lo = ch.toLowerCase(), set = 'aeiou'.includes(lo) ? 'aeiou' : /[a-z]/.test(lo) ? 'bdfgkmpstvwxz' : '';
    if (!set) return '?';
    let c = lo;
    while (c === lo) c = set[Math.floor(Math.random() * set.length)];
    return ch === lo ? c : c.toUpperCase();
  }
  // His verdict on the photo: always a compliment or a gentle joke, never about looks beyond "sharp" and "handsome"
  const JUDGE_EN = ['Verdict: certified handsome! 😎✨', `Looking sharp, ${FIRST}! 10 out of 10, no notes. 💯`, 'Is this a portfolio photo or a movie poster? 🎬',
    'I zoomed in 400%… still handsome. My magnifier is speechless. 🔍', 'Error 404: flaws not found. 🤖', 'Handsome AND talented? Leave some for the rest of us! 😤',
    'My sensors say: 100% handsome, 0% bad angles. 📸'];
  const JUDGE_FIL = ['Hatol ko: certified gwapo! 😎✨', `Ang pogi ni ${FIRST}! 10 out of 10. 💯`, 'Pang-movie poster ang datingan! 🎬', 'Ni-zoom ko na nang 400%, gwapo pa rin. 🔍',
    'Error 404: walang makitang mali. 🤖', 'Gwapo na, magaling pa? Magtira ka naman para sa iba! 😤'];

  /* Poking anything on the page: "shake the buttons", "bounce the logo", "hide the name", "make the photo bigger".
     fx: what happens to it; thing: what it is. Names and headings go letter by letter; everything else moves as one.
     Each effect is a Web Animation on top of what's there, so the page always ends up exactly as it was. */
  const POKE_FX = ['spin', 'flip', 'bounce', 'shake', 'wobble', 'grow', 'shrink', 'hide', 'tilt', 'jump', 'throw', 'drag', 'take'];
  const POKE_THINGS = ['name', 'title', 'photo', 'laptop', 'globe', 'logo', 'menu', 'socials', 'buttons', 'cards', 'headings', 'badge', 'stats'];
  const POKE_MS = { spin: 900, flip: 900, bounce: 650, shake: 650, wobble: 850, grow: 1200, shrink: 1200, hide: 1800, tilt: 1200, jump: 750, settle: 340 };
  const POKE_SHOUT = { spin: 'Spin! 🌀', flip: 'Flip! 🔄', bounce: 'Boing! 🏀', shake: 'Shake shake! 📳', wobble: 'Wibble wobble! 🍮', grow: 'Bigger! 🔍',
    shrink: 'Tiny! 🤏', hide: 'Now you see it… 🙈', tilt: 'Whoops, tilted! 📐', jump: 'Jump! 🦘' };
  const deskNav = () => { const n = byId('nav-links'); return !!n && getComputedStyle(n).position !== 'fixed'; };   // (phones: it's a pop-up menu)
  const visibleEl = (el) => !!el && el.isConnected && !el.hidden && el.getBoundingClientRect().width > 0;
  const POKE_EL = {
    name: () => [byId('hero-first'), byId('hero-last')],
    title: () => [visibleTitle() || sectionTitle(current === 'home' ? (SECTIONS[1] || 'about') : current)],
    headings: () => $$('.section-head h2'),
    photo: () => [$('.profile-frame')],
    globe: () => [byId('skill-sphere')],
    logo: () => [$('#nav-logo .nav-mark') || byId('nav-logo')],
    menu: () => (deskNav() ? $$('#nav-links > li') : [byId('nav-toggle')]),
    socials: () => $$('#socials .social'),
    buttons: () => $$('.hero-cta .btn').filter(visibleEl),
    cards: () => $$(CARDS),
    badge: () => [$('.profile-badge')],
    stats: () => $$('#stats .stat'),
    laptop: () => []
  };
  const POKE_LETTERS = new Set(['name', 'title', 'headings']);
  const inNav = (thing) => thing === 'logo' || thing === 'menu';
  const pokeEls = (thing) => (POKE_EL[thing] ? POKE_EL[thing]() : []).filter(visibleEl);
  const pokeSeen = (thing) => pokeEls(thing).filter((e) => (inNav(thing) ? e.getBoundingClientRect().bottom > 0 : onScreen(e, 20)));
  let pokeWant = null;                               // what the visitor asked him to poke (else he picks something)
  function randomPoke() {
    const things = ['logo', 'buttons', 'socials', 'stats', 'cards', 'badge', 'photo', 'globe', 'name', 'title'].filter((t) => pokeSeen(t).length);
    return things.length ? { thing: pick(things), fx: pick(['bounce', 'shake', 'wobble', 'grow', 'tilt', 'jump', 'hide']) } : null;
  }
  function pokeFx(el, fx) {
    if (!el || typeof el.animate !== 'function') return null;
    const K = {
      spin: [['rotate(0deg)', 'rotate(360deg)'], 'cubic-bezier(.45, .05, .3, 1)'],
      flip: [['perspective(700px) rotateX(0deg)', 'perspective(700px) rotateX(360deg)'], 'cubic-bezier(.45, .05, .3, 1)'],
      bounce: [['translateY(0)', 'translateY(-16px) scale(1.06)', 'translateY(0) scale(1.05, .95)', 'translateY(0)'], 'ease-out'],
      shake: [['translateX(0)', 'translateX(-7px) rotate(-2deg)', 'translateX(7px) rotate(2deg)', 'translateX(-6px) rotate(-1deg)', 'translateX(6px) rotate(1deg)', 'translateX(0)'], 'linear'],
      wobble: [['rotate(0deg)', 'rotate(-7deg)', 'rotate(6deg)', 'rotate(-4deg)', 'rotate(2deg)', 'rotate(0deg)'], 'ease-in-out'],
      grow: [['scale(1)', 'scale(1.35)', 'scale(1.35)', 'scale(1)'], 'cubic-bezier(.3, 1.4, .5, 1)'],
      shrink: [['scale(1)', 'scale(.55)', 'scale(.55)', 'scale(1)'], 'ease-in-out'],
      tilt: [['rotate(0deg)', 'rotate(-12deg)', 'rotate(-12deg)', 'rotate(0deg)'], 'ease-in-out'],
      jump: [['translateY(0)', 'translateY(-30px) rotate(-6deg)', 'translateY(0)', 'translateY(-9px)', 'translateY(0)'], 'ease-out'],
      hide: [['scale(1)', 'scale(.6)', 'scale(.6)', 'scale(1)'], 'ease-in-out'],
      settle: [['scale(1.08)', 'scale(1.1, .86)', 'scale(.97, 1.05)', 'scale(1)'], 'ease-out'],     // (put back in its place)
      settleBig: [['scale(1.02)', 'scale(1.02, .98)', 'scale(.995, 1.01)', 'scale(1)'], 'ease-out']
    }[fx === 'settle' && el.offsetHeight > 180 ? 'settleBig' : fx];
    if (!K) return null;
    const o = { duration: POKE_MS[fx] || 900, easing: K[1] }, frames = K[0].map((t) => ({ transform: t }));
    if (fx === 'hide') el.animate([{ opacity: 1 }, { opacity: 0, offset: 0.2 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }], o);
    try { return el.animate(frames, Object.assign({ composite: 'add' }, o)); } catch (e) { return el.animate(frames, o); }
  }
  async function pokeLaptop(fx, ok) {                // the 3D laptop: a shake or a wobble is little spins back and forth
    const PS = window.PortfolioScene;
    if (!PS || !PS.where || !PS.where().visible) return;
    const beside = () => {
      const w = PS.where(), A = area(), side = w.x > innerWidth / 2 ? -1 : 1;
      return { x: clamp(w.x + side * (w.w * 0.45 + S * 0.1) - S / 2, A.l, A.r), y: clamp(w.y - S * 0.9, A.t, A.b), side };
    };
    await flyTo(beside, { arc: 30 });
    if (!ok()) return;
    setFacing(beside().side < 0 ? 'right' : 'left');
    setPose('push', 1200);
    shout(POKE_SHOUT[fx] || 'Hehe! 😜', 1300);
    for (const v of fx === 'shake' ? [7, -14, 14, -14, 7] : [4, -8, 8, -4]) {
      if (!ok()) return;
      PS.spin(v);
      await wait(fx === 'shake' ? 110 : 230);
    }
    emote('glee', 1800);
    await hold(ok, 1100);
  }
  async function pokeRun(p, ok, asked) {
    const { fx, thing } = p;
    if (HANDY.includes(fx)) return HAND_RUN[fx](thing, ok, asked);
    if (thing === 'laptop') return pokeLaptop(fx, ok);
    const all = pokeEls(thing);
    if (!all.length) return;
    if (!pokeSeen(thing).length && (!asked || inNav(thing) || !(await bringUp(all[0], true, ok)))) return;
    const els = pokeSeen(thing).slice(0, 8);
    if (!els.length || !ok() || (POKE_LETTERS.has(thing) && !(await readable(els, ok)))) return;
    const r = els[0].getBoundingClientRect(), A = area();
    emote('mischief', 5000);
    await flyTo({ x: clamp(r.left + Math.min(r.width, S * 3) / 2 - S / 2, A.l, A.r), y: inNav(thing) ? A.t : clamp(r.top - S * 1.25, A.t, A.b) }, { arc: 30 });
    if (!ok()) return;
    setPose(inNav(thing) ? 'cheer' : 'point', 1200);
    shout(POKE_SHOUT[fx] || 'Hehe! 😜', 1300);
    let last = 0;
    if (POKE_LETTERS.has(thing)) {                   // letter by letter, in a wave
      els.slice(0, thing === 'headings' ? 3 : 2).forEach((el, k) => {
        const sp = letterize(el);
        if (!sp) return;
        const gap = Math.min(70, 900 / sp.spans.length), start = k * 250;
        sp.spans.forEach((s, i) => setTimeout(() => { if (ok() && s.isConnected) pokeFx(s, fx); }, start + i * gap));
        last = Math.max(last, start + sp.spans.length * gap);
        unletterizeLater(el, start + sp.spans.length * gap + (POKE_MS[fx] || 900) + 200);
      });
    } else {
      els.forEach((el, i) => setTimeout(() => { if (ok()) { pokeFx(el, fx); if (i < 6) boop(i); } }, i * 110));
      last = (els.length - 1) * 110;
    }
    sfx(fx === 'hide' ? 'pop' : fx === 'grow' || fx === 'jump' || fx === 'bounce' ? 'boing' : 'beepboop');
    if (!(await hold(ok, last + (POKE_MS[fx] || 900) + 250))) return;
    emote('glee', 1800);
    shout(pick(['Hehe! 😜', 'Ta-da! ✨', 'Did you see that? 😄']), 1200);
    await hold(ok, 900);
  }

  /* Smart navigation: on the way to a section he flies up to the menu and presses its link, like a visitor would.
     Desktop only (on phones the menu is a pop-up), and not under the open chat. Resolves his trip's token (0: skipped). */
  async function pressNav(id, inTour) {
    const a = id === 'home' ? byId('nav-logo') : $(`#nav-links [data-nav="${id}"]`);
    if (!a || reduceMotion || (touring && !inTour) || !deskNav() || press || mode === 'drag' || mode === 'fling') return 0;
    const r = a.getBoundingClientRect();
    if (!r.width || r.bottom <= 0) return 0;
    if (isOpen() && !sheet()) { const p = panel.getBoundingClientRect(); if (r.right > p.left - 8 && r.bottom > p.top) return 0; }
    if (asleep) wake(true);
    clearPerch();
    hideBubble();
    if (mode === 'play') anticStop();
    rideOff();
    const tok = ++anticTok;
    setMode('play');
    const ok = () => tok === anticTok && mode === 'play';
    await flyTo(() => { const b = a.getBoundingClientRect(); return { x: clamp(b.left + b.width / 2 - S / 2, 8, innerWidth - S - 8), y: b.bottom + 2 }; },
      { ms: 460, arc: 16, quiet: true });
    if (!ok()) return 0;
    setPose('cheer', 600);                           // arms up: he presses it from underneath
    moveFx([T('none'), T('translateY(-7px) scale(1.04, .96)', 0.4), T('none')], { duration: 280 });
    a.classList.remove('ez-press');
    void a.offsetWidth;
    a.classList.add('ez-press');
    setTimeout(() => a.classList.remove('ez-press'), 520);
    sfx('pop');
    await wait(300);
    return ok() ? tok : 0;
  }

  /* ---------- His studio: he paints over the pictures, draws in the air and writes little programs ----------
     The paint and the code editor are in js/studio.js (without that file he just doesn't); here is how he moves and what
     happens around him. A picture is never changed: the paint is a layer over it, and it always comes off again. */
  const STUDIO = window.EzStudio || null;
  let artWant = null;                                // what the visitor asked for: { style, doodle, what }, { air } or { prog }
  const takeWant = () => { const w = artWant || {}; artWant = null; return w; };
  const PAINTS = ['#f472b6', '#fde047', '#4ade80', '#38bdf8', '#a78bfa', '#fb923c'], WATER = ['#7dd3fc', '#bae6fd', '#38bdf8'];
  const holdTool = (t) => { if (t) ez.dataset.tool = t; else delete ez.dataset.tool; };   // paint (brush and palette), brush, laptop
  const dip = (col) => ez.style.setProperty('--ez-paint', col);                           // the paint on his brush
  const PAIL = '<svg viewBox="0 0 48 46"><path d="M7 14h34l-4.4 28a3.4 3.4 0 0 1-3.4 3H14.8a3.4 3.4 0 0 1-3.4-3z" fill="#3b82f6" stroke="#1e3a8a" stroke-width="2"/>' +
    '<path d="M12 20h6l2 21h-5z" fill="#93c5fd" opacity=".75"/><ellipse cx="24" cy="14" rx="17" ry="5" fill="#bae6fd" stroke="#1e3a8a" stroke-width="2"/><path d="M7 14C7-4 41-4 41 14" fill="none" stroke="#cbd5e1" stroke-width="2.6"/></svg>';
  const BERET = '<svg viewBox="0 0 64 34"><path d="M6 25C-1 14 12 4 32 4s33 9 26 21c-2.2 4-12 3-26 3S8.4 29 6 25Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="1.6"/>' +
    '<path d="M11.5 26.6q20.5 4.6 41 0l-.8 4q-19.7 4.4-39.4 0z" fill="#991b1b"/><path d="M17 12q9-5 19-4.6" fill="none" stroke="#fca5a5" stroke-width="2.2" stroke-linecap="round" opacity=".7"/>' +
    '<path d="M33 4.4q.4-3 3-3.8" fill="none" stroke="#7f1d1d" stroke-width="2.6" stroke-linecap="round"/></svg>';
  // Where he is when the tip of his brush is at x, y (k: 1 facing right … -1 facing left; r: how much he leans)
  const TIP = { x: 1.389, y: 0.908 };                // the tip from his top-left, in head sizes, facing right
  function brushAt(x, y, k, r) {
    const ox = (lerp(1 - TIP.x, TIP.x, (k + 1) / 2) - 0.5) * S, oy = (TIP.y - 0.5) * S, a = (r * Math.PI) / 180;
    return { x: x - S / 2 - (ox * Math.cos(a) - oy * Math.sin(a)), y: y - S / 2 - (ox * Math.sin(a) + oy * Math.cos(a)), r };
  }
  // Drops of paint (or water) flying off: away to one side (dir) and down
  function drops(x, y, dir, n, cols) {
    if (reduceMotion || document.hidden || typeof trailLayer.animate !== 'function') return;
    for (let i = 0; i < n; i++) {
      const p = document.createElement('span'), vx = dir * rnd(40, 170) + rnd(-40, 40), vy = -rnd(30, 190), s = rnd(0.45, 1.1), T1 = rnd(0.55, 0.85);
      p.className = 'ez-drop';
      p.style.background = pick(cols || PAINTS);
      trailLayer.appendChild(p);
      const at = (u) => { const t = u * T1; return `translate(${(x + vx * t).toFixed(1)}px, ${(y + vy * t + 620 * t * t).toFixed(1)}px) scale(${s.toFixed(2)})`; };
      const a = p.animate([0, 0.25, 0.5, 0.75, 1].map((u) => ({ transform: at(u), opacity: u < 1 ? 1 : 0 })), { duration: T1 * 1000, easing: 'linear', fill: 'both' });
      a.onfinish = a.oncancel = () => p.remove();
    }
  }
  function splat() {                                 // …and some of it lands on him
    if ($$('.ez-splat', ezSquash).length > 3) return;
    const s = prop('ez-splat', '', ezSquash);
    Object.assign(s.style, { left: rnd(8, 78).toFixed(0) + '%', top: pick([rnd(14, 26), rnd(62, 80)]).toFixed(0) + '%', background: pick(PAINTS), rotate: rnd(0, 360).toFixed(0) + 'deg' });
    if (s.animate) s.animate([{ transform: 'scale(0)' }, { transform: 'scale(1.5)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
  }
  /** One pass of his brush over something on the page: at(u) → { x, y } in fractions of its box, which is measured on every
      frame (it may scroll, or tilt under the pointer); on(u) puts the paint on. Resolves false when it's time to stop. */
  async function brushPass(box, at, ms, ok, o = {}) {
    const spot = (u) => { const b = box.getBoundingClientRect(), p = at(u); return { x: b.left + p.x * b.width, y: b.top + p.y * b.height }; };
    const room = (x) => {                            // he only turns round when there's no room for him on that side
      if (facing === 'right' && x - TIP.x * S < 2) setFacing('left');
      else if (facing === 'left' && x + TIP.x * S > innerWidth - 2) setFacing('right');
    };
    const side = () => (facing === 'right' ? 1 : -1);
    const p0 = spot(0);
    if (Math.hypot(brushAt(p0.x, p0.y, side(), 0).x - me.x, brushAt(p0.x, p0.y, side(), 0).y - me.y) > 4) {
      await flyTo(() => { const p = spot(0); room(p.x); return brushAt(p.x, p.y, side(), 0); }, { ms: o.start || 380, arc: 16, quiet: true });
      if (!ok()) return false;
    }
    let k = side(), px = null, lean = 0, dir = 0, gone = false, splats = 0;
    await flyPath((u) => {
      const p = spot(u), v = px == null ? 0 : p.x - px;
      px = p.x;
      room(p.x);
      k += (side() - k) * 0.2;
      lean += (clamp(v * 0.8, -12, 12) - lean) * 0.18;
      if (!o.calm && Math.abs(v) > 2) {              // where a stroke turns: a swish, and drops flying off the brush
        const d = Math.sign(v);
        if (dir && d !== dir) { sfx('swish'); drops(p.x, p.y, dir, 3); if (++splats % 4 === 0) splat(); }
        dir = d;
      }
      lookAt(p.x, p.y, 300);
      return brushAt(p.x, p.y, k, lean);
    }, ms, { keepFacing: true, each: (u) => { gone = !onScreen(box, 10); if (!gone && o.on) o.on(u); return gone; } });
    gazeHold = 0;
    return ok() && !gone;
  }

  // The pictures he can paint: the photo, and whichever diploma or certificate is in front
  const PICTURES = {
    photo: () => { const box = $('.profile-frame'), img = box && $('img', box); return img ? { what: 'photo', box, img, frame: box.closest('.profile-card') || box } : null; },
    diploma: () => { const box = $('.cred-card.active .cred-media'), img = box && $('img', box); return img ? { what: 'diploma', box, img, frame: box } : null; }
  };
  const mostlySeen = (el) => {
    const r = el.getBoundingClientRect(), w = Math.min(r.right, innerWidth) - Math.max(r.left, 0), h = Math.min(r.bottom, innerHeight) - Math.max(r.top, navBottom());
    return r.width > 0 && w > r.width * 0.9 && h > r.height * 0.72;
  };
  const picturesOn = () => Object.keys(PICTURES).map((k) => PICTURES[k]()).filter((p) => p && mostlySeen(p.box));
  function pictureFor(what, asked) {                 // the one they asked for, else one that's on screen now, else (asked) the photo
    if (PICTURES[what]) return PICTURES[what]();
    const on = picturesOn();
    return on.length ? pick(on) : asked ? PICTURES.photo() || PICTURES.diploma() : null;
  }
  async function imageReady(img, ok) {
    for (let i = 0; i < 30 && ok(); i++) { if (img.complete && img.naturalWidth) return true; await wait(100); }
    return false;
  }
  const ART_TITLES = {
    photo: { oil: `${FIRST}, in Oil`, pop: `Four ${FIRST}s`, sketch: 'Portrait of a Developer', neon: 'Midnight Deploy', pixel: `8-Bit ${FIRST}`, poly: 'Low Poly, High Standards' },
    diploma: { oil: 'Still Life with Diploma', pop: 'Diploma ×4', sketch: 'Study of a Diploma', neon: 'Graduation Night', pixel: 'Level Completed', poly: 'Sharp Edges, Sharp Mind' }
  };

  /* His doodles in the air: how each one comes alive once it's drawn (its lines are in js/studio.js: AIR) */
  const playOut = (el, frames, o) => (el.animate ? el.animate(frames, Object.assign({ fill: 'forwards', easing: 'ease-in' }, o)).finished.catch(() => {}) : Promise.resolve());
  const AIR_LIFE = {
    async heart(el, ok) {
      shout(filAsked ? 'Gawa sa pagmamahal! 💚' : 'Made with love! 💚', 1600);
      emote('affection', 2600);
      for (let i = 0; i < 3 && ok(); i++) { el.animate([T('none'), T('scale(1.2)', 0.3), T('none')], { duration: 420, easing: 'ease-out' }); boop(i); await hold(ok, 440); }
      await playOut(el, [{ transform: 'none', opacity: 1 }, { transform: `translate(30px, ${-innerHeight * 0.4}px) rotate(12deg) scale(.8)`, opacity: 0.9, offset: 0.6 }, { transform: `translate(-20px, ${-innerHeight * 0.8}px) rotate(-8deg) scale(.5)`, opacity: 0 }], { duration: 1700 });
    },
    async star(el, ok, dir) {
      shout(filAsked ? 'Humiling ka na! 🌠' : 'Make a wish! 🌠', 1600);
      emote('wonder', 2600);
      await playOut(el, [T('none'), T('rotate(-40deg) scale(1.12)'), T('rotate(-40deg) scale(1.12)')], { duration: 700, easing: 'ease-out' });
      if (!ok()) return;
      sfx('whoosh');
      await playOut(el, [{ transform: 'rotate(-40deg) scale(1.12)', opacity: 1 }, { transform: `translate(${dir * innerWidth}px, ${-innerHeight * 0.55}px) rotate(680deg) scale(.25)`, opacity: 0.4 }], { duration: 900 });
    },
    async smiley(el, ok, dir) {
      emote('playfulness', 2600);
      const eye = $$('path', el)[2];
      if (eye && eye.animate) {                      // it winks at you
        eye.style.transformBox = 'fill-box';
        eye.style.transformOrigin = 'center';
        eye.animate([T('none'), T('scaleY(.1) scaleX(3)', 0.3), T('scaleY(.1) scaleX(3)', 0.6), T('none')], { duration: 620 });
      }
      shout(';)', 1200);
      boop(4);
      if (!(await hold(ok, 800))) return;
      sfx('boing');
      await playOut(el, [T('none'), T('translateY(-26px) scale(.96, 1.05)'), T('scale(1.08, .92)'), T(`translate(${dir * 90}px, -60px) rotate(${dir * 120}deg)`), T(`translate(${dir * 220}px, 0) rotate(${dir * 260}deg) scale(1.05, .95)`),
        T(`translate(${dir * (innerWidth * 0.5)}px, -50px) rotate(${dir * 520}deg)`), T(`translate(${dir * innerWidth}px, 30px) rotate(${dir * 900}deg)`)], { duration: 1900, easing: 'linear' });
    },
    async cat(el, ok, dir) {
      shout('Meow! 🐱', 1500);
      sfx('purr');
      emote('adoration', 2800);
      await playOut(el, [T('none'), T('rotate(-9deg)'), T('rotate(9deg)'), T('rotate(-5deg)'), T('none')], { duration: 1100, easing: 'ease-in-out' });
      if (!ok()) return;
      const hops = 5, far = dir * (innerWidth + 200), f = [];
      for (let i = 0; i <= hops; i++) { f.push(T(`translate(${((far * i) / hops).toFixed(0)}px, 0) scale(1.06, .92)`)); if (i < hops) f.push(T(`translate(${((far * (i + 0.5)) / hops).toFixed(0)}px, -54px) rotate(${dir * 8}deg) scale(.96, 1.06)`)); }
      await playOut(el, f, { duration: 1700, easing: 'linear' });
    },
    async rocket(el, ok) {
      for (const n of ['3…', '2…', '1…']) {
        if (!ok()) return;
        shout(n, 520);
        boop(1);
        el.animate([T('none'), T('translateX(-3px)'), T('translateX(3px)'), T('none')], { duration: 130, iterations: 3 });
        await hold(ok, 480);
      }
      if (!ok()) return;
      shout('Liftoff! 🚀', 1500);
      emote('thrill', 2400);
      sfx('boost');
      sfx('whoosh');
      const b = el.getBoundingClientRect();
      for (let i = 0; i < 4; i++) drops(b.left + b.width / 2, b.bottom, 0, 5, ['#fb923c', '#fde047', '#f87171', '#e2e8f0']);
      await playOut(el, [T('none'), T('translateY(-14px)'), T(`translateY(${-innerHeight - 260}px) scale(.7)`)], { duration: 1300, easing: 'cubic-bezier(.6, 0, .9, .5)' });
    },
    async butterfly(el, ok, dir) {
      shout(filAsked ? 'Lipad, munting paru-paro! 🦋' : 'Fly, little one! 🦋', 1700);
      emote('bliss', 3000);
      const wings = el.firstElementChild;
      if (wings && wings.animate) wings.animate([T('scaleX(1)'), T('scaleX(.32)')], { duration: 170, iterations: 22, direction: 'alternate', easing: 'ease-in-out' });
      const w = dir * innerWidth * 0.4;
      await playOut(el, [T('none'), T(`translate(${w * 0.2}px, -70px) rotate(${dir * 14}deg) scale(.9)`), T(`translate(${w * 0.1}px, -160px) rotate(${-dir * 10}deg) scale(.8)`), T(`translate(${w * 0.6}px, -230px) rotate(${dir * 16}deg) scale(.7)`),
        T(`translate(${w * 0.5}px, -360px) rotate(${-dir * 8}deg) scale(.6)`), { transform: `translate(${w}px, ${-innerHeight}px) rotate(${dir * 12}deg) scale(.4)`, opacity: 0.6 }], { duration: 3300, easing: 'linear' });
    }
  };

  /* The programs he writes. Each one has a silly mistake in it (a real one, with the real error message); he finds it, fixes
     it, and then the program really does something on this page. bad: [line, from, to] gets the red squiggle; fix: [line,
     from, to, text]: what he types there instead; does(ok): what happens when it finally runs */
  const floaters = () => $$('.section-head h2, .hero-title .line, .hero-cta .btn, .stat, .skill-group, .project-card, .tl-card, .social, .profile-card, .nav-logo, .hero-sub, .cred-tab, .contact-card')
    .filter((e) => onScreen(e, 10) && visibleEl(e)).slice(0, 18);
  const PROGRAMS = {
    hello: { file: 'hello.js', lines: ['const who = "world";', 'say("Hello, " + who;'], bad: [1, 16, 20], fix: [1, 19, 19, ')'],
      err: 'SyntaxError: missing ) after argument list', ok: 'Hello, world', does: runHello },
    gravity: { file: 'gravity.js', lines: ['const g = zero;', 'page.gravity = g;', 'page.float();'], bad: [0, 10, 14], fix: [0, 10, 14, '0'],
      err: 'ReferenceError: zero is not defined', ok: 'gravity: off', does: runGravity },
    dance: { file: 'dance.js', lines: ['while (musc) {', '  ez.dance();', '}'], bad: [0, 7, 11], fix: [0, 7, 11, 'music'],
      err: 'ReferenceError: musc is not defined', ok: 'dancing… dancing… dancing…', does: runDance },
    flip: { file: 'flip.js', lines: ['for (const card of cards) {', '  card.flipp();', '}'], bad: [1, 7, 12], fix: [1, 7, 12, 'flip'],
      err: 'TypeError: card.flipp is not a function', ok: 'everything flipped', does: runFlip },
    party: { file: 'party.js', lines: ['const happy = true;', 'if (happy = true) {', '  confetti();', '}'], bad: [1, 4, 16], fix: [1, 10, 11, '==='],
      err: 'TypeError: Assignment to constant variable.', ok: 'party: started', does: runParty },
    theme: { file: 'theme.js', lines: ['page.theme = "light;', 'page.render();'], bad: [0, 13, 20], fix: [0, 19, 19, '"'],
      err: 'SyntaxError: Invalid or unexpected token', ok: 'theme: light', does: runTheme }
  };
  async function runHello(ok) {                      // HELLO, WORLD! falls in, letter by letter
    const big = prop('ez-hello', ['HELLO,', 'WORLD!'].map((w, j) => Array.from(w).map((c, i) => `<i style="color:${PAINTS[(i + j * 2) % PAINTS.length]}">${c}</i>`).join('')).join('<br>')), all = $$('i', big);
    all.forEach((l, i) => {
      l.animate([{ transform: `translateY(${-innerHeight * 0.7}px) rotate(${rnd(-50, 50)}deg)`, opacity: 0 }, { transform: 'translateY(0) scale(1.15, .8)', opacity: 1, offset: 0.62 }, { transform: 'translateY(-22px)', offset: 0.8 }, { transform: 'none', opacity: 1 }],
        { duration: 760, delay: i * 70, easing: 'ease-in', fill: 'backwards' });
      setTimeout(() => { if (ok()) boop(i); }, i * 70 + 470);
    });
    if (!(await hold(ok, 1900))) return;
    all.forEach((l, i) => l.animate([T('none'), T('translateY(-26px)'), T('none')], { duration: 420, delay: i * 45, easing: 'ease-in-out' }));
    if (!(await hold(ok, 1300))) return;
    all.forEach((l, i) => l.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${rnd(-80, 80)}px, ${innerHeight * 0.8}px) rotate(${rnd(-260, 260)}deg)`, opacity: 0.2 }], { duration: 700, delay: i * 25, easing: 'cubic-bezier(.5, -.3, .9, .5)', fill: 'forwards' }));
    await hold(ok, 950);
    big.remove();
  }
  async function runGravity(ok) {                    // everything on the screen floats up, hangs there, and drops back into place
    const anims = floaters().map((e, i) => {
      const up = -rnd(34, 120), a = rnd(-9, 9), dx = rnd(-18, 18), f = (y, r, x, offset) => ({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${r.toFixed(1)}deg)`, offset });
      return e.animate([f(0, 0, 0, 0), f(up, a, dx, 0.34), f(up * 1.12, a * 0.4, dx * 1.5, 0.55), f(up * 0.94, a * 1.2, dx, 0.8), f(0, 0, 0, 0.9), f(up * 0.1, 0, 0, 0.95), f(0, 0, 0, 1)],
        { duration: 4600, delay: i * 40, easing: 'ease-in-out', composite: 'add' });
    });
    atEnd(() => anims.forEach((a) => a.cancel()));
    emote('wonder', 3600);
    sfx('whistle');
    const x0 = me.x, y0 = me.y, A = area();          // (him too: slowly, head over heels)
    await flyPath((t) => ({ x: clamp(x0 + Math.sin(t * Math.PI * 2) * S * 0.5, A.l, A.r), y: clamp(y0 - Math.sin(t * Math.PI) * S * 1.6, A.t, A.b + S), r: t < 0.85 ? 360 * ease(t / 0.85) : 0 }), 3900, { keepFacing: true });
    if (!ok()) return;
    sfx('thud');
    land();
    await hold(ok, 700);
  }
  async function runDance(ok, say) {                 // while (music): he can't stop any more… until Ctrl+C
    const A = area();
    if (me.y < A.b - S) await flyTo({ x: clamp(me.x, A.l, A.r), y: clamp(me.y, A.t, A.b) }, { quiet: true });
    if (!ok()) return;
    ez.dataset.dance = 'hype';
    emote('elation', 2000);
    beatOn(140, 5200);
    const body = moveFx(DANCES.hype.body, { duration: 420, iterations: Infinity, easing: 'ease-in-out' });
    atEnd(() => { if (body) body.cancel(); });
    for (const [line, mood, rate] of [['Woohoo! 🕺', 'excited', 1], ['Uh… how do I stop? 😅', 'nervous', 1.5], ["I CAN'T STOP! 😵", 'scared', 2.2]]) {
      if (body) body.playbackRate = rate;
      setMood(mood, 2500);
      shout(line, 1400);
      puff(['🎵', '🎶'], 3);
      if (!(await hold(ok, 1450))) return;
    }
    say('^C', 'err');
    sfx('glitch');
    beatOff();
    if (body) body.cancel();
    delete ez.dataset.dance;
    emote('relief', 1800);
    shout('Ctrl+C! Phew… infinite loop. 😮‍💨', 1700);
    await hold(ok, 1500);
  }
  async function runFlip(ok) {
    const els = $$(CARDS).filter((c) => onScreen(c, 20)).slice(0, 8), words = [byId('hero-first'), byId('hero-last')].filter((e) => onScreen(e, 20));
    (els.length ? els : $$('.hero-cta .btn, .social, .contact-card').filter((e) => onScreen(e, 10))).forEach((e, i) => setTimeout(() => { if (ok()) { play3D(e, i % 2 ? 'tumble' : 'flip'); boop(i); } }, i * 130));
    words.forEach((w, j) => setTimeout(() => { if (ok()) waveLetters(w); }, 250 + j * 350));
    await hold(ok, 2300);
  }
  async function runParty(ok) {
    confetti(80);
    sfx('tada');
    partyTime(3400);
    await hold(ok, 2600);
    releaseHue();
  }
  async function runTheme(ok) {                      // light mode: the whole page turns inside out for a moment (all but the pictures)
    const sheetOfLight = prop('ez-light'), glasses = () => prop('ez-shades', SHADES, ezSquash);
    const pics = $$('#profile-img, .project-img img, .cred-media img').filter((e) => e.animate && onScreen(e, 0));
    const turn = (a, b) => pics.map((e) => e.animate([{ filter: `invert(${a})` }, { filter: `invert(${b})` }], { duration: 900, fill: 'forwards' }));
    let turned = turn(0, 1);                         // (turned inside out twice = just as they were)
    atEnd(() => turned.forEach((a) => a.cancel()));
    fade(sheetOfLight, 1, 900);
    sfx('whistle');
    setMood('shocked', 1500);
    if (!(await hold(ok, 900))) return;
    shout('MY EYES! 😵', 1400);
    glasses().animate([T('translateY(-60px)'), T('none')], { duration: 420, easing: 'ease-out' });
    setMood('cool', 3600);
    if (!(await hold(ok, 1700))) return;
    shout('Ctrl+Z. Dark mode forever. 😎', 1900);
    sfx('glitch');
    fade(sheetOfLight, 0, 900);
    turned = turned.concat(turn(1, 0));
    await hold(ok, 1300);
  }
  const deskVisible = () => {                        // the 3D laptop, with room on it to write (and not under the open chat)
    const PS = window.PortfolioScene;
    if (!PS || !PS.code || current !== 'home') return false;
    const w = PS.where();
    return w.visible && w.w > 250 && w.x + w.w / 2 < area().r + S * 1.6;
  };
  /* He writes a program: on the keys of the 3D laptop on the first page, jumping from one to the next, or (everywhere else)
     on a mini laptop on his broom, in a window beside him */
  async function writeProgram(prog, ok) {
    const PS = window.PortfolioScene, big = deskVisible(), st = { file: prog.file, lines: [''], row: 0, col: 0, bad: null, out: '', kind: '' };
    let win = null, hopping = false;
    const show = () => { if (big) PS.code(Object.assign({}, st, { lines: st.lines.map(STUDIO.pieces) })); else win.innerHTML = STUDIO.code(st); };
    const say = (out, kind) => { st.out = out; st.kind = kind || ''; show(); };
    // where he watches from: beside the laptop, or beside his window
    let post = null;
    if (big) {
      atEnd(() => PS.code(null));
      show();
      post = () => { const w = PS.where(), A = area(); return { x: clamp(w.x - w.w * 0.62 - S, A.l, A.r), y: clamp(w.y - S * 0.6, A.t, A.b) }; };
    } else {
      win = prop('ez-code');
      show();
      win.style.visibility = 'hidden';
      st.lines = prog.lines.slice();                 // (measured with the whole program in it)
      show();
      const w = win.offsetWidth, h = win.offsetHeight, A = area(), right = A.r + S * 1.3, wide = right - A.l > w + S * 2.2;
      st.lines = [''];
      show();
      const x = wide ? A.l + (right - A.l - w - S * 1.9) / 2 : (innerWidth - w) / 2, y = wide ? clamp((A.t + A.b) / 2 - h * 0.5, A.t, innerHeight - h - 16) : A.t;
      win.style.left = (wide ? x + S * 1.9 : x).toFixed(0) + 'px';
      win.style.top = y.toFixed(0) + 'px';
      win.style.minHeight = h + 'px';
      win.style.visibility = '';
      win.animate([{ opacity: 0, transform: 'translateY(26px) scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2, 1.2, .4, 1)', fill: 'backwards' });
      post = () => (wide ? { x, y: clamp(y + h * 0.5 - S * 0.6, A.t, A.b) } : { x: innerWidth / 2 - S * 0.6, y: clamp(y + h + S * 0.35, A.t, A.b) });
      if (!wide) { bubbleAt = 'under'; atEnd(() => { bubbleAt = ''; }); }                                         // (the window is right over his head)
    }
    const look = () => { const r = big ? PS.where() : (() => { const b = win.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })(); setFacing(r.x < me.x + S / 2 ? 'left' : 'right'); lookAt(r.x, r.y, 4000); };
    const onKey = (u, v) => { const k = PS.key(u, v); return { x: k.x - S / 2, y: k.y - FEET * S + 2 }; };
    async function hops() {                          // from key to key, for as long as he's typing
      hopping = true;
      while (hopping && ok()) {
        const u = rnd(0.08, 0.92), v = rnd(0.5, 0.95), x0 = me.x, y0 = me.y;
        await flyPath((t) => { const k = onKey(u, v); return { x: lerp(x0, k.x, t), y: lerp(y0, k.y, t) - Math.sin(Math.PI * t) * S * 0.24, r: (k.x - x0) * 0.04 * Math.sin(Math.PI * t) }; }, rnd(140, 210), { onFoot: true });
        if (hopping && ok()) moveFx([T('scale(1.08, .88)'), T('none')], { duration: 120 });
      }
    }
    async function sitDown() {                       // ready to type
      if (big) { await flyTo(() => onKey(0.5, 0.75), { arc: 46 }); ez.classList.add('standing'); if (ok()) sfx('key'); } else {
        await flyTo(post, { arc: 24 });
        look();
        holdTool('laptop');
        setPose('type');
      }
      return ok();
    }
    async function typing(line, at, text) {          // text goes in at that spot, a key at a time
      for (const ch of text) {
        st.lines[line] = st.lines[line].slice(0, at) + ch + st.lines[line].slice(at++);
        st.row = line;
        st.col = at;
        show();
        if (Math.random() < 0.8) sfx('key');
        await wait(rnd(26, 64) + (ch === ' ' ? 20 : 0));
        if (!ok()) return false;
      }
      return true;
    }
    async function runIt() {                         // ▶ Run… and?
      hopping = false;
      if (big) { await flyTo(() => onKey(0.93, 0.62), { ms: 260, arc: S * 0.9, quiet: true }); if (!ok()) return false; ez.classList.add('standing'); land(); }
      say('running…', 'run');
      sfx('pop');
      return hold(ok, 650);
    }
    const start = (fn) => { if (big) fn(); };

    setMood('focused', 9000);
    if (!(await sitDown())) return false;
    shout(filAsked ? 'Mag-code tayo! 💻' : pick(['Time to code! 💻', 'Watch this! 💻', 'Coding mode: ON 💻']), 1500);
    if (!(await hold(ok, 500))) return false;
    start(hops);
    for (let r = 0; r < prog.lines.length; r++) {
      if (r) { st.lines.push(''); st.row = r; st.col = 0; show(); if (!(await hold(ok, 150))) return false; }
      if (!(await typing(r, 0, prog.lines[r]))) return false;
    }
    if (!(await hold(ok, 250)) || !(await runIt())) return false;
    // …an error, of course
    st.bad = prog.bad;
    say('✖ ' + prog.err, 'err');
    sfx('error');
    holdTool(big ? '' : 'laptop');
    setMood('shocked', 1600);
    setPose('shock', 1300);
    if (big) { await flyTo(post, { arc: 40, ms: 420 }); if (!ok()) return false; look(); } else moveFx(MOTIONS.recoil[0], { duration: 700 });
    shout(filAsked ? pick(['Ha?! 😱', 'Bakit ayaw?! 😱']) : pick(['What?! 😱', 'Huh?! It worked in my head! 😱', 'Impossible! 😱', 'Who wrote this?! …Oh. 😳']), 1500);
    if (!(await hold(ok, 1500))) return false;
    holdTool('');
    const help = pick([['🦆', filAsked ? 'Tanungin natin ang rubber duck… 🦆' : 'Let me ask my rubber duck… 🦆'], ['☕', filAsked ? 'Kape muna… ☕' : 'Coffee first… ☕'], ['🔍', filAsked ? 'Nasaan ang bug… 🔍' : 'Where are you, little bug… 🔍']]);
    const thing = summon(help[0], { at: 'hand' });
    atEnd(() => unsummon(thing));
    setMood('thinking', 2200);
    setPose('chin', 1900);
    shout(help[1], 1800);
    if (!(await hold(ok, 1750))) return false;
    unsummon(thing);
    emote('eagerness', 1500);
    sfx('pop');
    shout('AHA! 💡', 1000);
    if (!(await hold(ok, 650)) || !(await sitDown())) return false;
    const [line, from, to, text] = prog.fix;         // the wrong bit goes, the right one comes
    st.row = line;
    st.col = to;
    st.out = '';
    st.kind = '';
    show();
    start(hops);
    if (!(await hold(ok, 320))) return false;
    for (let i = to; i > from; i--) {
      st.lines[line] = st.lines[line].slice(0, i - 1) + st.lines[line].slice(i);
      st.col = i - 1;
      st.bad = null;
      show();
      sfx('key');
      await wait(70);
      if (!ok()) return false;
    }
    st.bad = null;
    if (!(await typing(line, from, text)) || !(await hold(ok, 350)) || !(await runIt())) return false;
    say('✔ ' + prog.ok, 'ok');
    sfx('tada');
    emote('triumph', 2200);
    if (!big) { holdTool(''); setPose('cheer', 1200); }
    shout(filAsked ? 'Gumana! 🎉' : pick(['IT WORKS! 🎉', 'It works! I\'m a genius! 🎉', 'Compiled! First try! (Almost.) 🎉']), 1500);
    if (!(await hold(ok, 900))) return false;
    await prog.does(ok, say);
    return ok();
  }

  /* ---------- His hands: he throws things, drags them about and takes them with him ----------
     What he holds is a copy, in a layer over the page. The real thing stays right where it is and only turns see-through for
     a moment (an animation: none of its styles are touched), so nothing on the page moves, and everything can still be
     clicked and read. However a trick ends, lootOff() puts the page back exactly as it was. */
  const HANDY = ['throw', 'drag', 'take'];
  // Everything about how a thing looks, so a copy looks the same anywhere on the page
  const LOOK = ('display position top right bottom left float box-sizing width height min-width min-height max-width max-height margin-top margin-right margin-bottom margin-left ' +
    'padding-top padding-right padding-bottom padding-left border-top-width border-right-width border-bottom-width border-left-width border-top-style border-right-style ' +
    'border-bottom-style border-left-style border-top-color border-right-color border-bottom-color border-left-color border-top-left-radius border-top-right-radius ' +
    'border-bottom-right-radius border-bottom-left-radius background-color background-image background-size background-position background-repeat background-origin background-clip ' +
    '-webkit-background-clip color -webkit-text-fill-color -webkit-text-stroke font-family font-size font-weight font-style font-stretch line-height letter-spacing word-spacing text-align ' +
    'text-transform text-decoration-line text-decoration-color text-shadow text-indent white-space word-break overflow-wrap vertical-align list-style-type flex-direction flex-wrap flex-grow ' +
    'flex-shrink flex-basis justify-content align-items align-content align-self justify-items justify-self order row-gap column-gap grid-template-columns grid-template-rows grid-auto-flow ' +
    'grid-column-start grid-column-end grid-row-start grid-row-end overflow-x overflow-y visibility box-shadow filter object-fit object-position aspect-ratio z-index transform transform-origin ' +
    'transform-style perspective clip-path -webkit-mask-image -webkit-line-clamp -webkit-box-orient fill fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-opacity paint-order').split(' ');
  function lookAlike(el, w, h, words) {              // (words: a heading, copied no wider than its text)
    const c = el.cloneNode(true), from = [el].concat($$('*', el)), to = [c].concat($$('*', c));
    from.forEach((f, i) => {
      const t = to[i], cs = getComputedStyle(f);
      ['id', 'name', 'for', 'tabindex', 'data-cursor', 'data-nav'].forEach((a) => t.removeAttribute(a));
      if (t.tagName === 'A') t.removeAttribute('href');
      t.classList.remove('reveal', 'in', 'tilt', 'tilting', 'magnetic');
      LOOK.forEach((p) => { const v = cs.getPropertyValue(p); if (v) t.style.setProperty(p, v); });
      t.style.opacity = i ? cs.opacity : 1;
      t.style.animation = 'none';
      t.style.transition = 'none';
      if (words && i && /^(block|inline-block|flex|grid)$/.test(cs.display)) Object.assign(t.style, { width: 'auto', height: 'auto', minWidth: '0' });
    });
    if (words) Object.assign(c.style, { padding: '0', whiteSpace: h < parseFloat(getComputedStyle(el).fontSize) * 1.7 ? 'nowrap' : 'normal' });
    c.classList.add('ez-copy');
    c.setAttribute('aria-hidden', 'true');
    Object.assign(c.style, { width: w + 'px', height: h + 'px', maxWidth: 'none', maxHeight: 'none', transform: 'none' });
    return c;
  }
  /* What he has in his hands or in the air. mode: 'held' (over his head), 'free' (flying, falling, bouncing), 'towed' (on his
     rope), 'snap' (back like a rubber band) or 'home' (back to its place in an arc). x, y: its middle; a: how far it's
     turned (degrees); k: its size. One loop moves them all. */
  let loot = [], lootRaf = 0, lootAt = 0, thudAt = 0;
  function lootTake(el) {
    const words = /^H[1-6]$/.test(el.tagName), r = anchorRect(el), w = words ? Math.ceil(r.width) + 1 : el.offsetWidth || r.width, h = words ? r.height : el.offsetHeight || r.height;
    const c = lookAlike(el, w, h, words);
    root.appendChild(c);
    const k = clamp(r.width / w, 0.5, 1.4);          // (closer to you in 3D: a little bigger)
    const q = { el, c, w, h, k, to: k, x: r.left + r.width / 2, y: r.top + r.height / 2, a: 0, vx: 0, vy: 0, va: 0, mode: 'held', grip: 0 };
    q.hide = el.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: 'forwards' });
    return lootAdd(q);
  }
  function lootLaptop() {                            // the 3D laptop: no copy, js/scene.js carries the real one
    const w = window.PortfolioScene.where();
    return lootAdd({ desk: true, w: w.w, h: w.w * 0.72, k: 1, to: 1, x: w.x, y: w.y, a: 0, vx: 0, vy: 0, va: 0, mode: 'held', grip: 0, at: { x: w.x, y: w.y } });
  }
  function lootAdd(q) {
    loot.push(q);
    lootDraw(q);
    if (!lootRaf) { lootAt = performance.now(); lootRaf = requestAnimationFrame(lootStep); }
    return q;
  }
  function lootDraw(q) {
    if (q.desk) { window.PortfolioScene.carry({ x: q.x, y: q.y, k: q.k, roll: (-q.a * Math.PI) / 180 }); return; }
    q.c.style.transform = `translate3d(${(q.x - q.w / 2).toFixed(1)}px, ${(q.y - q.h / 2).toFixed(1)}px, 0) rotate(${q.a.toFixed(1)}deg) scale(${q.k.toFixed(3)})`;
  }
  function lootDrop(q) {                             // the copy goes, and the real one is there again
    const i = loot.indexOf(q);
    if (i < 0) return;
    loot.splice(i, 1);
    if (q.desk) window.PortfolioScene.carry(null);
    else { q.c.remove(); if (q.hide) q.hide.cancel(); }
    if (q.done) q.done();
  }
  const lootOff = () => { loot.slice().forEach(lootDrop); };
  const placeOf = (q) => {                           // where it belongs (the page may have scrolled under him)
    if (q.desk) return { x: q.at.x, y: q.at.y, k: 1 };
    const b = anchorRect(q.el);
    return { x: b.left + b.width / 2, y: b.top + b.height / 2, k: clamp(b.width / q.w, 0.5, 1.4) };
  };
  const overHead = (q) => {                          // on his raised hands, and it turns with him
    const a = (me.r * Math.PI) / 180, up = (S * 0.52 + (q.h * q.k) / 2) * (me.s || 1);
    return { x: me.x + S / 2 + up * Math.sin(a), y: me.y + S / 2 - up * Math.cos(a) };
  };
  const ropeHand = (q) => (q.down ? { x: me.x + S / 2, y: me.y - S * 0.06 } : { x: me.x + (facing === 'right' ? 0.14 : 0.86) * S, y: me.y + S });
  function thud(q, v) {                              // it hits a wall or the floor
    const now = performance.now();
    if (now - thudAt > 70) { thudAt = now; sfx(q.w * q.k > 90 ? 'thud' : 'tock'); }
    if (q.hits != null) q.hits++;
    q.va += rnd(-1, 1) * Math.min(260, v * 0.22);
  }
  function lootStep(now) {
    const dt = clamp((now - lootAt) / 1000, 0.001, 0.032), near = (rate) => 1 - Math.exp(-rate * dt);
    lootAt = now;
    loot.slice().forEach((q) => {
      if (q.mode === 'held') {
        q.grip = Math.min(1, q.grip + dt * 2.6);     // (a soft grab first, then it stays with him)
        q.k += (q.to - q.k) * near(9);
        const p = overHead(q), f = near(7 + 60 * q.grip * q.grip), x0 = q.x;
        q.x += (p.x - q.x) * f;
        q.y += (p.y - q.y) * f;
        const sway = clamp(((q.x - x0) / dt) * -0.016, -13, 13);
        q.a += (me.r + sway - q.a) * near(q.grip < 1 ? 10 : 24);
      } else if (q.mode === 'free') {
        q.vy += (q.g == null ? 2100 : q.g) * dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.a += q.va * dt;
        q.k += (q.to - q.k) * near(6);
        const a = (q.a * Math.PI) / 180, hw = (q.w * q.k) / 2, hh = (q.h * q.k) / 2, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
        const ex = Math.min(hw * c + hh * s, innerWidth * 0.48), ey = hw * s + hh * c, lo = innerHeight - 5;
        if (q.x - ex < 4 && q.vx < 0) { q.x = 4 + ex; thud(q, -q.vx); q.vx *= -0.66; }
        if (q.x + ex > innerWidth - 4 && q.vx > 0) { q.x = innerWidth - 4 - ex; thud(q, q.vx); q.vx *= -0.66; }
        if (q.walls && q.y - ey < 4 && q.vy < 0) { q.y = 4 + ey; thud(q, -q.vy); q.vy *= -0.66; }
        if (q.y + ey > lo) {
          q.y = lo - ey;
          if (q.vy > 170) { thud(q, q.vy); q.vy *= -0.5; q.vx *= 0.82; q.va *= 0.7; } else {
            const flat = Math.max(q.w, q.h) > Math.min(q.w, q.h) * 1.5 ? 180 : 90, down = Math.round(q.a / flat) * flat;   // (it comes to rest on one of its sides)
            q.vy = 0;
            q.vx *= Math.exp(-4 * dt);
            q.va = 0;
            q.a += (down - q.a) * near(13);
            q.rest = Math.abs(q.vx) < 14 && Math.abs(down - q.a) < 1.5;
          }
        }
      } else if (q.mode === 'towed') {               // at the end of his rope: it only moves once the rope is tight
        const h = ropeHand(q), hook = () => (q.down ? { x: q.x, y: q.y + (q.h * q.k) / 2 } : { x: q.x + q.dir * ((q.w * q.k) / 2), y: q.y });
        const p = hook(), d = Math.hypot(h.x - p.x, h.y - p.y) || 1, x0 = q.x;
        if (d > q.rope) { const f = ((d - q.rope) / d) * near(14); q.x += (h.x - p.x) * f * (q.down ? 0.35 : 1); q.y += (h.y - p.y) * f * (q.down ? 1 : 0.35); }
        q.k += (q.to - q.k) * near(8);
        q.a += (clamp(((q.x - x0) / dt) * 0.012, -5, 5) - q.a) * near(9);
        if (q.line) {
          const e = hook(), a = Math.atan2(e.y - h.y, e.x - h.x);
          q.line.style.transform = `translate(${h.x.toFixed(1)}px, ${h.y.toFixed(1)}px) rotate(${a.toFixed(3)}rad) scaleX(${(Math.hypot(e.x - h.x, e.y - h.y) / 100).toFixed(3)})`;
        }
      } else if (q.mode === 'snap') {
        const p = placeOf(q);
        q.vx += ((p.x - q.x) * 210 - q.vx * 13) * dt;
        q.vy += ((p.y - q.y) * 210 - q.vy * 13) * dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.k += (p.k - q.k) * near(12);
        q.a = clamp(q.vx * 0.006, -9, 9);
        if ((q.t = (q.t || 0) + dt) > 1.15) { lootDrop(q); return; }
      } else if (q.mode === 'home') {
        const p = placeOf(q), f = q.from;
        q.t = Math.min(1, q.t + (dt * 1000) / q.ms);
        const e = ease(q.t), turns = Math.round(f.a / 360) * 360;
        q.x = lerp(f.x, p.x, e);
        q.y = lerp(f.y, p.y, e) - Math.sin(Math.PI * q.t) * f.arc;
        q.a = lerp(f.a, turns, e);
        q.k = lerp(f.k, p.k, e);
        if (q.t >= 1) {
          lootDrop(q);
          if (!q.desk) pokeFx(q.el, 'settle');
          return;
        }
      }
      lootDraw(q);
    });
    lootRaf = loot.length ? requestAnimationFrame(lootStep) : 0;
  }
  function lootHome(q, ms = 640) {                   // back to where it belongs. Resolves once the real one is there again
    if (!loot.includes(q)) return Promise.resolve();
    if (q.desk) { lootDrop(q); return wait(900); }   // (the 3D laptop springs back by itself)
    const p = placeOf(q);
    return new Promise((done) => Object.assign(q, { mode: 'home', t: 0, ms, done, from: { x: q.x, y: q.y, a: q.a, k: q.k, arc: Math.min(130, Math.hypot(p.x - q.x, p.y - q.y) * 0.22) } }));
  }
  const lootThrow = (q, vx, vy, va, o) => Object.assign(q, { mode: 'free', vx, vy, va, rest: false }, o);
  const lootStill = async (ok, ms) => {              // until everything he threw has come to rest
    const end = performance.now() + ms;
    while (ok() && performance.now() < end && loot.some((q) => q.mode === 'free' && !q.rest)) await wait(80);
    return ok();
  };

  // What he can get his hands on: the letters of a word one by one, one button of a row, or the whole thing
  async function grabbable(thing, ok, asked) {
    if (thing === 'laptop') {                        // (asked for it further down the page: back up to it first)
      if (asked && window.PortfolioScene && !deskOnPage()) {
        autoScrollUntil = performance.now() + 1500;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        await new Promise((resolve) => settle(resolve, 0));
      }
      return ok() && deskOnPage() ? [{ desk: true }] : [];
    }
    const all = pokeEls(thing);
    if (!all.length) return [];
    if (!pokeSeen(thing).length && (!asked || inNav(thing) || !(await bringUp(all[0], true, ok)))) return [];
    if (POKE_LETTERS.has(thing) && !(await readable(pokeSeen(thing), ok))) return [];
    return pokeSeen(thing);
  }
  const deskOnPage = () => { const PS = window.PortfolioScene; return !!(PS && PS.carry && current === 'home' && PS.where().visible); };
  function lettersOf(words) {
    const sp = words.slice(0, 2).map((w) => { clearTimeout(w.ezSplitTimer); return letterize(w); }).filter(Boolean);
    sp.forEach((s) => atEnd(() => unletterizeLater(s.el, 0)));
    return sp.reduce((l, s) => l.concat(s.spans), []);
  }
  const few = (list, n) => list.map((e, i) => [Math.random(), i, e]).sort((a, b) => a[0] - b[0]).slice(0, n).sort((a, b) => a[1] - b[1]).map((x) => x[2]);   // (a few of them, still in order)
  const overIt = (el) => () => {                     // above it, or under it when it's right at the top of the window
    const b = el.getBoundingClientRect(), up = b.top - S * 1.5;
    return { x: clamp(b.left + b.width / 2 - S / 2, 6, innerWidth - S - 6), y: up > 2 ? up : b.bottom + S * 0.1 };
  };
  const handSize = (q, n = 2.5) => Math.min(q.k, (S * n) / Math.max(q.w, q.h));   // (too big to carry: he makes it smaller)

  async function throwRun(thing, ok, asked) {        // plucks things off the page and throws them… then everything goes back home
    let els = await grabbable(thing, ok, asked);
    if (!els.length || !ok()) return false;
    const letters = POKE_LETTERS.has(thing);
    if (letters) els = lettersOf(els);
    if (!els.length) return false;
    emote('mischief', 6000);
    if (!letters && (els.length === 1 || thing === 'cards')) { await throwBig(els[0].desk ? null : pick(els), ok); return true; }
    const list = few(els, letters ? 5 : 4), got = [];
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      await flyTo(overIt(el), { ms: i ? 250 : 0, arc: i ? 12 : 30, quiet: true });
      if (!ok()) return true;
      const q = lootTake(el), b = el.getBoundingClientRect();
      got.push(q);
      setPose('carry');
      sfx('pop');
      if (!i) shout(filAsked ? 'Saluhin mo! 😜' : pick(['Catch! 😜', 'Think fast! 😜', 'Incoming! 😜']), 1200);
      if (!(await hold(ok, i ? 170 : 420))) return true;
      const dir = b.left + b.width / 2 < innerWidth * 0.35 ? 1 : b.left + b.width / 2 > innerWidth * 0.65 ? -1 : i % 2 ? -1 : 1;
      setFacing(dir < 0 ? 'left' : 'right');
      setPose('point', 260);
      moveFx([T('none'), T(`translateX(${dir * 7}px) rotate(${dir * 12}deg)`, 0.4), T('none')], { duration: 260 });
      lootThrow(q, dir * rnd(260, 760), -rnd(420, 860), dir * rnd(180, 620), { hits: 0 });
      sfx('whoosh');
      if (!(await hold(ok, 190))) return true;
    }
    const A = area();
    await flyTo({ x: clamp(me.x, A.l, A.r), y: clamp(me.y + S * 0.6, A.t, A.b) }, { ms: 420, arc: 10, quiet: true });
    if (!ok()) return true;
    emote('embarrassment', 2200);
    shout(filAsked ? 'Ay… sorry! 😅' : pick(['Oops… 😅', 'Butterfingers! 😅', 'It was the wind! 😅']), 1500);
    if (!(await lootStill(ok, 2300)) || !(await hold(ok, 350))) return true;
    // a whistle, and they all hop back to their places, one after another
    setPose('cheer', 1300);
    sfx('whistle');
    emote('confidence', 2600);
    shout(filAsked ? 'Balik sa pwesto, lahat! 📣' : pick(['Everybody back to your places! 📣', 'Okay, okay: back you go! 📣']), 1700);
    if (!(await hold(ok, 620))) return true;
    const homes = [];
    for (let i = 0; i < got.length; i++) { homes.push(lootHome(got[i], 620).then(() => { if (ok()) boop(i); })); if (!(await hold(ok, 130))) return true; }
    await Promise.all(homes);
    if (!ok()) return true;
    puff(['✨', '⭐'], 3);
    shout(filAsked ? 'Parang walang nangyari! ✨' : pick(['Good as new! ✨', 'Nobody saw that, right? 👀', 'Like nothing happened! ✨']), 1500);
    await hold(ok, 1200);
    return true;
  }
  async function throwBig(el, ok) {                  // one big thing: round and round like a hammer thrower, and off it goes… and back it comes
    const A = area(), near = el ? overIt(el) : () => { const w = window.PortfolioScene.where(); return { x: w.x - S / 2, y: clamp(w.y - S * 0.2, A.t, A.b) }; };
    await flyTo(near, { arc: 30 });
    if (!ok()) return;
    const q = el ? lootTake(el) : lootLaptop(), dir = q.x < innerWidth / 2 ? 1 : -1;
    q.to = handSize(q, el ? 2.5 : 3.2);
    setPose('carry');
    sfx('pop');
    emote('determination', 2600);
    moveFx(MOTIONS.shiver[0], { duration: 640 });
    shout(filAsked ? 'Ang… bigat… 😤' : pick(['Heavy… 😤', 'Got it… 😤', 'Hnnngh… 😤']), 1200);
    if (!(await hold(ok, 650))) return;
    const cx = clamp(innerWidth / 2 - S / 2 - dir * innerWidth * 0.12, A.l + S, A.r - S), cy = clamp((A.t + A.b) / 2, A.t + S * 2, A.b - S);
    await flyTo({ x: cx, y: cy }, { arc: 20 });
    if (!ok()) return;
    shout(filAsked ? 'Isa… dalawa… 🌀' : 'One… two… 🌀', 1300);
    await flyPath((t) => ({ x: cx, y: cy, r: dir * 1080 * t * t }), 1500, { keepFacing: true });
    if (!ok()) return;
    me.r = 0;
    lootThrow(q, dir * rnd(1150, 1400), -rnd(420, 640), dir * 620, { g: 240, walls: true, hits: 0 });
    setFacing(dir < 0 ? 'left' : 'right');
    setPose('point', 900);
    sfx('whoosh');
    shout(filAsked ? 'LIPAD! 🚀' : pick(['THREE! 🚀', 'Fly! 🚀', 'YEEET! 🚀']), 1300);
    const until = performance.now() + 1900;          // he watches it go from wall to wall
    while (ok() && performance.now() < until) { lookAt(q.x, q.y, 200); if (Math.abs(q.x - me.x) > S) setFacing(q.x < me.x ? 'left' : 'right'); await wait(50); }
    if (!ok()) return;
    gazeHold = 0;
    setMood('scared', 900);
    shout(filAsked ? 'Teka… pabalik?! 😳' : pick(["Wait… it's coming back! 😳", 'Uh oh… boomerang! 😳']), 1100);
    const from = { x: q.x, y: q.y, a: q.a }, t0 = performance.now();      // …like a boomerang
    q.mode = 'guided';
    while (ok()) {
      const t = Math.min(1, (performance.now() - t0) / 720), e = t * t, p = overHead(q);
      q.x = lerp(from.x, p.x, e) + Math.sin(Math.PI * t) * -dir * 120;
      q.y = lerp(from.y, p.y, e);
      q.a = lerp(from.a, Math.round(from.a / 360) * 360 + dir * 360, t);
      if (t >= 1) break;
      await new Promise((r) => requestAnimationFrame(r));
    }
    if (!ok()) return;
    q.mode = 'held';
    q.a = 0;
    setPose('carry');
    sfx('thud');
    if (Math.random() < 0.5) {
      moveFx([T('none'), T('translateY(16px) scale(1.22, .68)', 0.25), T('translateY(16px) scale(1.18, .74)', 0.5), T('scale(.94, 1.08)', 0.8), T('none')], { duration: 620 });
      setMood('dizzy', 2300);
      puff(['💫', '⭐', '💫'], 4);
      shout(filAsked ? 'Aray! 🤕' : pick(['Ow! 🤕', 'Bonk! 🤕']), 1300);
    } else {
      setMood('cool', 2300);
      puff(['✨'], 2);
      shout(filAsked ? 'Nasalo ko! 😎' : pick(['Caught it! 😎', 'All part of the plan! 😎']), 1300);
    }
    if (!(await hold(ok, 1300))) return;
    await bringBack(q, ok);
  }
  async function bringBack(q, ok, line) {            // carries it over to where it belongs, and puts it back
    await flyTo(() => { const p = placeOf(q), A = area(); return { x: clamp(p.x - S / 2, 6, innerWidth - S - 6), y: clamp(p.y + (q.h * p.k) / 2 + S * 0.1, 6, A.b) }; }, { arc: 30, quiet: true });   // (from underneath: he never stands in front of it)
    if (!ok()) return;
    setPose('');
    await lootHome(q, 420);
    if (!ok()) return;
    boop(4);
    puff(['✨', '⭐'], 3);
    emote('pride', 2000);
    shout(line || (filAsked ? 'Ayan, balik na! 😇' : pick(['There you go! 😇', 'Right back where it was! ✨', 'Good as new! ✨'])), 1500);
    await hold(ok, 1200);
  }

  async function dragRun(thing, ok, asked) {         // ties a rope to something and pulls… until he lets go, and it snaps back
    const els = await grabbable(thing, ok, asked);
    if (!els.length || !ok()) return false;
    const whole = thing === 'name' && els[0].closest('h1'), el = els[0].desk ? null : whole || pick(els);
    const box = () => (el ? anchorRect(el) : (() => { const w = window.PortfolioScene.where(); return { left: w.x - w.w / 2, right: w.x + w.w / 2, top: w.y - w.w * 0.36, width: w.w, height: w.w * 0.72 }; })());
    const b = box(), dir = b.left + b.width / 2 < innerWidth / 2 ? 1 : -1, rope = S * 1.15, down = sheet();     // (phones: there's more room downwards)
    const A = area(), k = Math.min(1, (innerWidth * 0.62) / b.width, down ? (innerHeight * 0.34) / b.height : 1);   // (bigger than that, it shrinks a bit, so there's room to pull)
    const spot = () => {
      const r = box(), mx = r.left + r.width / 2, my = r.top + r.height / 2;
      return down ? { x: clamp(mx - S / 2, 6, innerWidth - S - 6), y: clamp(my + (r.height * k) / 2 + rope * 0.8, 6, A.b) }
        : { x: clamp(mx + dir * ((r.width * k) / 2 + rope * 0.8) - (dir > 0 ? 0 : S), 6, innerWidth - S - 6), y: clamp(my - S, 6, A.b) };
    };
    emote('determination', 5200);
    await flyTo(spot, { arc: 30 });
    if (!ok()) return true;
    setFacing(dir > 0 ? 'right' : 'left');
    const q = el ? lootTake(el) : lootLaptop();
    if (q.c) q.c.classList.add('behind');
    Object.assign(q, { mode: 'towed', dir, rope, down, to: q.k * k, line: prop('ez-rope') });
    setPose(down ? 'carry' : 'pull');
    sfx('pop');
    shout(filAsked ? 'Hilahin natin… 😤' : pick(['This goes… over there! 😤', "Let's move this… 😤"]), 1300);
    if (!(await hold(ok, 900))) return true;
    const total = clamp(down ? A.b - me.y : dir > 0 ? A.r - me.x : me.x - A.l, S * 0.6, down ? innerHeight * 0.24 : Math.max(S * 2.4, innerWidth * 0.26)), says = filAsked ? ['Hilaaa… 😤', '…hila! 😤', '…hila pa! 🥵'] : ['Heave… 😤', '…HO! 😤', '…one more! 🥵'];
    for (let i = 0; i < 3; i++) {
      const x0 = me.x, y0 = me.y;
      shout(says[i], 900);
      sfx('creak');
      await flyPath((t) => {                         // (he strains first, then it gives)
        const strain = Math.sin(Math.min(1, t * 3) * Math.PI) * 5, go = (total * ease(clamp((t - 0.3) / 0.7, 0, 1))) / 3;
        return down ? { x: x0 + Math.sin(t * 30) * 1.5, y: y0 - strain + go, r: Math.sin(t * Math.PI * 4) * 6 } : { x: x0 + dir * (go - strain), y: y0 + Math.sin(t * Math.PI * 2) * 2, r: dir * 15 * Math.sin(t * Math.PI) };
      }, 860, { keepFacing: true, trail: 'dust' });
      if (!ok()) return true;
      if (!(await hold(ok, 170))) return true;
    }
    setMood('relieved', 1500);
    shout(filAsked ? 'Hay… kapagod. 😮‍💨' : 'Phew… 😮‍💨', 1100);
    if (!(await hold(ok, 850))) return true;
    q.line.remove();                                 // …and the rope slips out of his hands
    q.line = null;
    q.mode = 'snap';
    setPose('flail');
    setMood('shocked', 1400);
    sfx('boing');
    shout(filAsked ? 'Uy! 😱' : pick(['Whoa! 😱', 'Nooo! 😱', 'Oops, let go! 😱']), 1200);
    const x0 = me.x, y0 = me.y, far = clamp(x0 + (down ? towardMiddle() : dir) * S * 2, A.l, A.r);
    await flyPath((t) => ({ x: lerp(x0, far, 1 - (1 - t) * (1 - t)), y: clamp(y0 - Math.sin(Math.PI * t) * S * 0.5, 6, A.b), r: dir * 720 * (1 - (1 - t) * (1 - t)) }), 1000, { keepFacing: true });
    if (!ok()) return true;
    me.r = 0;
    place();
    setPose('');
    setMood('dizzy', 1900);
    puff(['💫', '⭐'], 4);
    if (!(await hold(ok, 900))) return true;
    emote('amusement', 2000);
    shout(filAsked ? 'Ayaw sumama! 😂' : pick(['It likes it better there. 😂', 'Okay, you win! 😂', 'Like a rubber band! 😂']), 1600);
    await hold(ok, 1400);
    return true;
  }

  async function takeRun(thing, ok, asked) {         // puts something on his head and goes off with it: to the car wash, for a walk, or home
    let els = await grabbable(thing, ok, asked);
    if (!els.length || !ok()) return false;
    if (POKE_LETTERS.has(thing)) els = lettersOf(els);
    if (!els.length) return false;
    const el = els[0].desk ? null : pick(els), A = area();
    emote('mischief', 6000);
    await flyTo(el ? overIt(el) : () => { const w = window.PortfolioScene.where(); return { x: w.x - S / 2, y: clamp(w.y - S * 0.2, A.t, A.b) }; }, { arc: 30 });
    if (!ok()) return true;
    const q = el ? lootTake(el) : lootLaptop();
    q.to = handSize(q, el ? 2.6 : 3.4);
    setPose('carry');
    sfx('pop');
    shout(filAsked ? 'Akin na ito! 😏' : pick(['Mine now! 😏', 'Finders keepers! 😜', "I'm taking this with me! 😏", 'Yoink! 😜']), 1400);
    if (!(await hold(ok, 900))) return true;
    const way = pick(sheet() ? ['keep', 'wash', 'walk'] : ['walk', 'wash', 'wash', 'keep']);
    if (way === 'wash') {                            // off the screen with it, scrub scrub… and back, shiny and clean
      const out = me.x + S / 2 > innerWidth / 2 ? 1 : -1, y = clamp(me.y, A.t + S, A.b - S);
      await flyTo({ x: out > 0 ? innerWidth + S + (q.w * q.to) / 2 : -S * 2 - (q.w * q.to) / 2, y }, { ms: 900, arc: 40, quiet: true });
      if (!ok()) return true;
      for (const l of filAsked ? ['*kuskos kuskos* 🧽', '*banlaw* 🚿'] : ['*scrub scrub* 🧽', '*splash* 🚿']) { shout(l, 900); sfx('swish'); if (l.includes('🚿')) sfx('splash'); if (!(await hold(ok, 850))) return true; }
      if (q.c) q.c.style.filter = 'brightness(1.22) saturate(1.25) drop-shadow(0 0 14px rgba(255, 255, 255, .55))';
      emote('cheerfulness', 3000);
      await flyTo({ x: clamp(innerWidth / 2 - S / 2 + out * innerWidth * 0.18, A.l, A.r), y }, { ms: 900, arc: 40, quiet: true });
      if (!ok()) return true;
      puff(['✨'], 3);
      puff(['', '', '', ''], 4, 'soap');
      sfx('tada');
      shout(filAsked ? 'Nilabhan ko para sa iyo! 🧼✨' : 'Washed it for you! 🧼✨', 1700);
      if (!(await hold(ok, 1300))) return true;
    } else if (way === 'walk') {                     // down to the floor, for a walk with his new hat
      if (!(await toFloor(ok, clamp(me.x, A.l + S, A.r - S)))) return true;
      emote('confidence', 4200);
      setPose('carry');
      shout(filAsked ? 'Bagong sumbrero! 🎩' : pick(['Like my new hat? 🎩', 'Fancy hat, right? 🎩']), 1600);
      const x0 = me.x, span = Math.min(S * 4.5, (A.r - A.l) * 0.4), x1 = clamp(x0 + (x0 + S / 2 > innerWidth / 2 ? -span : span), A.l, A.r);
      await walkTo(x1);
      if (!ok() || !(await hold(ok, 350))) return true;
      shout(filAsked ? 'Bagay ba? 😎' : pick(['Suits me. 😎', 'La la la… 🎵']), 1400);
      await walkTo(lerp(x1, x0, 0.55));
      if (!ok() || !(await hold(ok, 300))) return true;
    } else {                                         // home with it, to his corner
      const h = homeBase();
      await flyTo({ x: clamp(h.x, A.l, A.r), y: clamp(h.y, A.t, A.b) }, { arc: 46 });
      if (!ok()) return true;
      faceIn();
      setPose('carry');
      emote('satisfaction', 3600);
      shout(filAsked ? 'Mas bagay dito. 😌' : pick(['It looks better over here. 😌', 'Welcome to your new home! 🏠', 'My precious decoration! 😌']), 1900);
      if (!(await hold(ok, 2900))) return true;
      setMood('guilty', 1700);
      shout(filAsked ? 'Sige na nga, ibabalik ko na… 😔' : pick(['Fine, fine… I’ll put it back. 😔', `${FIRST} will notice… 😬`]), 1600);
      if (!(await hold(ok, 1300))) return true;
    }
    setPose('carry');
    await bringBack(q, ok);
    return true;
  }
  const HAND_RUN = { throw: throwRun, drag: dragRun, take: takeRun };
  // What's on the screen right now that he could get his hands on (a surprise: nothing gets scrolled for it)
  const handyThings = (fx) => ['name', 'title', 'logo', 'buttons', 'socials', 'stats', 'badge', 'photo', 'cards', 'laptop']
    .filter((t) => (t === 'laptop' ? deskOnPage() && PSfits() : pokeSeen(t).length > 0) && !(fx === 'drag' && (t === 'logo' || t === 'socials')));
  const PSfits = () => { const w = window.PortfolioScene.where(); return w.w > 160; };
  async function handsOn(fx, ok, asked) {            // one of the three, with whatever is there (asked for "throw something", or a surprise)
    const list = handyThings(fx), thing = list.length ? pick(list) : asked ? 'logo' : '';
    if (thing) await HAND_RUN[fx](thing, ok, asked);
  }
  let codeLast = '';                                 // (a different program every time)

  /* ---------- Hello! What his entrances are made of (the shows: ANTICS 'hello-…'; who gets which one: arrive(), at the end) ---------- */
  let greeted = false, met = false;                  // he has said hello on this visit / and told them who he is
  // Where there's room for a show: round the 3D laptop on the first page, else the middle of what's free (right: where that ends)
  function sky() {
    const A = area(), right = isOpen() && !sheet() ? panel.getBoundingClientRect().left - 8 : innerWidth - 8;
    const PS = window.PortfolioScene, at = current === 'home' && PS && PS.where ? PS.where() : null;
    const there = at && at.visible && at.x > 0 && at.x < right && at.y > navBottom() && at.y < innerHeight * 0.75;
    return { x: there ? at.x : current === 'home' && innerWidth > 900 ? right * 0.74 : right / 2, y: there ? at.y : lerp(A.t, A.b, 0.38), right };      // (no laptop: beside the name, not over it)
  }
  // Where the big name ends at that height (0: it isn't there): a show goes beside it, not over it
  function nameEnd(y, h) {
    return Math.max(0, ...['hero-first', 'hero-last'].map((id) => {
      const el = byId(id), q = document.createRange();
      if (!el) return 0;
      q.selectNodeContents(el);
      const r = q.getBoundingClientRect();
      return r.width && y < r.bottom && y + h > r.top ? r.right + 22 : 0;
    }));
  }
  function begin(x, y) {                             // put straight there, without a flight (his very first entrance, or inside a box)
    stopMoving();
    ez.classList.remove('standing');
    Object.assign(me, { x, y, s: 1, r: 0 });
    place();
    root.classList.add('ready');
  }
  // Behind one edge of the screen, ready to come in (asked for in the chat: he flies out there first)
  async function offStage(dir, y, ok) {
    const x = dir < 0 ? -S * 2.6 : innerWidth + S * 1.6;
    if (root.classList.contains('ready')) await flyTo({ x, y }, { ms: 700, arc: 30, quiet: true });
    else begin(x, y);
    return ok();
  }
  function hover(x, y, s = 1) {                      // hangs there in the air, bobbing a little, until his next move
    stopMoving();
    const tok = anticTok, t0 = performance.now();
    anim = requestAnimationFrame(function bob(now) {
      if (tok !== anticTok) { anim = 0; return; }
      const t = Math.max(0, now - t0) / 1000, k = Math.min(1, t * 2);
      Object.assign(me, { x, y: y + Math.sin(t * 2.6) * 4 * k, r: Math.sin(t * 1.7) * 2.5 * k, s });
      place();
      anim = requestAnimationFrame(bob);
    });
  }
  function popper(x, y, n, far = 330) {              // confetti out of one spot: up and out, then down
    if (reduceMotion || document.hidden || typeof trailLayer.animate !== 'function') return;
    for (let i = 0; i < n; i++) {
      const p = document.createElement('span'), a = rnd(-1.35, 1.35), v = far * rnd(0.4, 1), dx = Math.sin(a) * v, up = -Math.cos(a) * v, turn = rnd(-900, 900);
      p.className = 'ez-confetti';
      p.style.background = PAINTS[i % PAINTS.length];
      trailLayer.appendChild(p);
      const at = (u, dy, r, sc) => `translate(${(x + dx * u).toFixed(1)}px, ${(y + dy).toFixed(1)}px) rotate(${r.toFixed(0)}deg) scale(${sc})`;
      const an = p.animate([{ transform: at(0, 0, 0, 0.3), opacity: 1, easing: 'cubic-bezier(.1, .7, .4, 1)' }, { transform: at(0.72, up, turn * 0.5, 1), opacity: 1, offset: 0.4, easing: 'cubic-bezier(.5, 0, .9, .7)' },
        { transform: at(1, up + far * rnd(0.7, 1.3), turn, 0.9), opacity: 0 }], { duration: rnd(900, 1600), fill: 'both' });
      an.onfinish = an.oncancel = () => p.remove();
    }
  }
  /** The lines of a drawing (an <svg> of paths, w × h units), as one go of his brush or his finger, with a little hop from line to line:
      { total, at(u): where the tip is (as a part of the drawing's box), show(u): everything up to there }, u from 0 to 1. */
  function strokesOf(art, w = 100, h = w) {
    const HOP = 9, lines = [];
    let total = 0;
    $$('path', art).forEach((el) => {
      const n = el.getTotalLength();
      el.style.strokeDasharray = `${n} ${n + 20}`;
      el.style.visibility = 'hidden';
      if (lines.length) total += HOP;
      lines.push({ el, n, from: total, to: total + n });
      total += n;
    });
    return {
      total,
      at(u) {
        const d = clamp(u, 0, 1) * total, i = Math.max(0, lines.findIndex((l) => d <= l.to)), l = lines[i];
        if (d >= l.from || !i) { const q = l.el.getPointAtLength(Math.max(0, d - l.from)); return { x: q.x / w, y: q.y / h }; }
        const a = lines[i - 1].el.getPointAtLength(lines[i - 1].n), b = l.el.getPointAtLength(0), k = 1 - (l.from - d) / HOP;
        return { x: lerp(a.x, b.x, k) / w, y: lerp(a.y, b.y, k) / h };
      },
      show(u) {
        const d = u >= 1 ? total + 1 : u * total;
        lines.forEach((l) => { if (d > l.from) { l.el.style.visibility = ''; l.el.style.strokeDashoffset = Math.max(0, l.n - (d - l.from)).toFixed(1); } });
      }
    };
  }
  /** The hello every show ends with: a big wave, his chirp, and the words (its own, or by the time of day). Phones: then who he is as well,
      because there his little corner bubble would cover the buttons of the first page. Resolves true if he got to finish. */
  async function sayHello(ok, text, ms = 1900) {
    const p = dayPart(), hi = text || pick(VISIT.back ? ['Hi again! 👋', 'Hello again! 👋', 'Hey, welcome back! 👋'] : ['Hello! 👋', 'Hello there! 👋', `${p.hello}! 👋`]);
    greeted = true;
    emote('friendliness', ms + 900);
    setPose('wave', ms + 500);
    shout(hi, ms, 'big');
    utter(hi, true);
    if (!(await hold(ok, ms))) return false;
    if (greeting && sheet()) {
      met = true;
      const more = VISIT.back ? backLine() : `I'm ${BOT_NAME}! Tap me to chat 💬`;
      setPose('wave', 2300);
      shout(more, 2500, 'big');
      if (!(await hold(ok, 2300))) return false;
    }
    return ok();
  }

  const ANTICS = {
    async loop(ok) {                                 // a loop-de-loop
      const A = area(), dir = towardMiddle(), R = Math.min(S * 1.5, (A.b - A.t) / 2.6, 96);
      const cx = clamp(me.x + dir * S * 1.8, A.l + R, A.r - R), cy = clamp(me.y - R * 1.6, A.t + R, A.b - R);
      emote('excitement', 4500);
      shout('Wheee!');
      await flyTo({ x: cx, y: cy + R }, { arc: 30, quiet: true });
      if (!ok()) return;
      setFacing(dir > 0 ? 'right' : 'left');
      setPose('cheer');
      await flyPath((t) => { const a = ease(t) * Math.PI * 2; return { x: cx + dir * R * Math.sin(a), y: cy + R * Math.cos(a), r: (-dir * a * 180) / Math.PI }; },
        1500, { keepFacing: true, trail: true });
      if (!ok()) return;
      setPose('');
      emote('pride', 2600);
      puff(['✨', '⭐'], 3);
      shout('Ta-da!');
      await wait(1100);
    },
    async zoom(ok) {                                 // zooms across the screen and back, leaving sparkles
      const A = area(), x0 = me.x, y0 = clamp(me.y, A.t, A.b), dir = towardMiddle(), far = dir < 0 ? A.l : A.r;
      const y1 = clamp(y0 - S * 2.2, A.t + S * 0.5, A.b);
      emote('energy', 5000);
      shout('Zoooom!');
      await flyPath((t) => ({ x: lerp(x0, far, ease(t)), y: lerp(y0, y1, Math.min(1, t * 2)) + Math.sin(t * Math.PI * 3) * S * 0.3,
        r: dir * 12 * Math.sin(Math.PI * t) }), 1500, { trail: true });
      if (!ok()) return;
      emote('coolness', 2200);
      shout('Too fast? 😎');
      await wait(900);
      if (!ok()) return;
      const x1 = me.x, y2 = me.y, back = clamp(x0, A.l, A.r);
      await flyPath((t) => ({ x: lerp(x1, back, ease(t)), y: y2 - Math.sin(t * Math.PI) * S * 0.9, r: -dir * 12 * Math.sin(Math.PI * t) }), 1300, { trail: true });
    },
    async sweep(ok) {                                // sweeps the floor with his broom, whistling
      const A = area(), x0 = clamp(me.x, A.l, A.r), dir = towardMiddle();
      const x1 = clamp(x0 + dir * Math.min(S * 6, (A.r - A.l) * 0.55), A.l, A.r);
      emote('innocence', 6500);
      shout('Tidy time! 🧹');
      await flyTo({ x: x0, y: A.b }, { arc: 0, quiet: true });
      if (!ok()) return;
      setFacing(dir > 0 ? 'right' : 'left');
      ez.classList.add('sweeping');
      setPose('sweep');
      await flyPath((t) => ({ x: lerp(x0, x1, t), y: A.b - Math.abs(Math.sin(t * Math.PI * 5)) * 5, r: 0 }), 2800, { keepFacing: true, trail: 'dust' });
      ez.classList.remove('sweeping');
      if (!ok()) return;
      setPose('');
      emote('satisfaction', 2600);
      puff(['✨'], 3);
      shout('Spotless! ✨');
      await wait(1100);
    },
    async heart(ok) {                                // draws a heart in the sky
      const A = area(), k = Math.min(S * 0.12, (A.r - A.l + S) / 36, (A.b - A.t) / 30);
      // the heart curve: x ±16k across, y from 12k above the centre (the bumps) to 17k below (the tip)
      const cx = clamp(me.x + towardMiddle() * S * 2, A.l + 16 * k, A.r - 16 * k), cy = clamp(me.y - S * 1.4, A.t + 12 * k, A.b - 17 * k);
      const at = (a) => ({ x: cx + 16 * k * Math.pow(Math.sin(a), 3), y: cy - k * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)), r: 0 });
      emote('affection', 7000);
      await flyTo(at(0), { arc: 24, quiet: true });
      if (!ok()) return;
      shout('Watch! 💚');
      await flyPath((t) => at(t * Math.PI * 2), 2600, { trail: 'heart' });
      if (!ok()) return;
      puff(['💚', '💕', '💖'], 5);
      emote('adoration', 3000);
      shout('For you! 💚');
      await wait(1400);
    },
    async spin(ok) {                                 // spins faster and faster until he's dizzy
      const A = area(), x0 = clamp(me.x + towardMiddle() * S * 0.8, A.l, A.r), y0 = clamp(me.y - S * 1.2, A.t, A.b);
      await flyTo({ x: x0, y: y0 }, { quiet: true });
      if (!ok()) return;
      emote('whimsy', 2500);
      shout('Spin!');
      await flyPath((t) => ({ x: x0, y: y0 - Math.sin(t * Math.PI) * S * 0.4, r: -t * t * 1440 }), 1900, { keepFacing: true });
      if (!ok()) return;
      emote('dizziness', 3400);
      shout('Whoa… 😵‍💫');
      await flyPath((t) => ({ x: x0 + Math.sin(t * Math.PI * 3) * S * 0.4 * (1 - t), y: y0 + Math.sin(t * Math.PI * 6) * 5 * (1 - t),
        r: Math.sin(t * Math.PI * 5) * 16 * (1 - t) }), 2000, { keepFacing: true });
      if (!ok()) return;
      await wait(400);
    },
    async peekaboo(ok) {                             // dashes off one edge and pops back in from the other
      const A = area(), y0 = clamp(me.y, A.t, A.b), right = towardMiddle() < 0;
      emote('mischief', 2500);
      shout('Bye! 🙈');
      await flyTo({ x: right ? innerWidth + S * 1.5 : -S * 2.5, y: y0 - S * 0.4 }, { ms: 650, arc: 24, quiet: true });
      if (!ok()) return;
      await wait(1300);
      if (!ok()) return;
      const y = clamp(innerHeight * 0.45, A.t, A.b);
      me.x = right ? -S * 2.5 : innerWidth + S * 1.5;
      me.y = y;
      place();
      await flyTo({ x: right ? A.l : A.r, y }, { ms: 520, arc: 0 });
      if (!ok()) return;
      emote('glee', 2500);
      setPose('wave', 1800);
      shout('Peekaboo! 👋');
      await wait(1700);
    },
    async firefly(ok) {                              // chases a firefly around the screen
      const A = area(), w = A.r - A.l + S, h = A.b - A.t + S * 0.6;
      const f = document.createElement('span');
      f.className = 'ez-firefly';
      trailLayer.appendChild(f);
      firefly = f;
      const s = [0, 1, 2, 3].map(() => Math.random() * 6);
      const c = { x: A.l + w * 0.45, y: A.t + h * 0.45 };
      const start = { x: me.x + S / 2 + towardMiddle() * S * 1.3, y: me.y + S * 0.3 };
      const bug = (t) => {                           // it wanders on its own little path
        const k = Math.min(1, t * 5);
        return { x: lerp(start.x, c.x + w * 0.32 * Math.sin(t * 5.3 + s[0]) + w * 0.1 * Math.sin(t * 11.7 + s[1]), k),
          y: lerp(start.y, c.y + h * 0.3 * Math.sin(t * 4.1 + s[2]) + h * 0.08 * Math.sin(t * 13.1 + s[3]), k) };
      };
      const put = (b) => { f.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px)`; };
      put(bug(0));
      emote('curiosity', 3000);
      shout('Ooh, a firefly! ✨');
      await wait(600);
      if (!ok()) return;
      let hx = me.x, hy = me.y, last = performance.now();
      await flyPath((t) => {
        const b = bug(t), now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        put(b);
        const side = b.x > hx + S / 2 ? 1 : -1;      // he reaches for it with his front hand
        const tx = b.x - side * S * 0.27 - S / 2, ty = b.y - S * 0.66 - S / 2, k = 1 - Math.exp(-dt * 3.2);
        hx += (tx - hx) * k;
        hy += (ty - hy) * k;
        return { x: clamp(hx, A.l, A.r), y: clamp(hy, A.t, A.b), r: clamp((tx - hx) * 0.06, -14, 14) };
      }, 4600, {});
      if (!ok()) return;
      if (Math.random() < 0.6) {                     // caught it!
        if (typeof f.animate === 'function') f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: 'forwards' });
        puff(['✨', '🌟'], 4);
        emote('starstruck', 2800);
        shout('Got it! ✨');
      } else {                                       // …or it got away
        const b = bug(1);
        if (typeof f.animate === 'function') {
          f.animate([{ transform: `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px)` }, { transform: `translate(${(b.x + 90).toFixed(1)}px, -40px)` }],
            { duration: 1300, easing: 'ease-in', fill: 'forwards' });
        }
        emote('sulkiness', 2800);
        shout('Aww, it got away!');
      }
      await wait(1400);
      f.remove();
      if (firefly === f) firefly = null;
    },
    async surf(ok) {                                 // a surfing stunt that almost goes wrong
      const A = area(), dir = towardMiddle(), x0 = clamp(me.x, A.l, A.r), y0 = clamp(me.y - S * 1.3, A.t + S * 0.6, A.b - S * 0.9);
      const x1 = clamp(x0 + dir * Math.min(S * 5, (A.r - A.l) * 0.5), A.l, A.r);
      await flyTo({ x: x0, y: y0 }, { quiet: true });
      if (!ok()) return;
      emote('coolness', 5000);
      setPose('surf');
      shout("Surf's up! 🏄");
      await flyPath((t) => ({ x: lerp(x0, x1, t), y: y0 + Math.sin(t * Math.PI * 2) * S * 0.45, r: dir * Math.sin(t * Math.PI * 2) * 14 }), 2000, {});
      if (!ok()) return;
      emote('panic', 1600);                         // whoa — he wobbles and nearly falls off…
      setPose('flail');
      shout('Whoa whoa whoa!');
      const xw = me.x, yw = me.y;
      await flyPath((t) => ({ x: xw + Math.sin(t * Math.PI * 6) * 7, y: yw + t * t * S * 0.8, r: Math.sin(t * Math.PI * 7) * 30 }), 950, { keepFacing: true });
      if (!ok()) return;
      emote('bravado', 2600);                       // …and saves it
      setPose('cheer');
      shout('Nailed it! 😎');
      await flyPath((t) => ({ x: xw, y: yw + S * 0.8 * (1 - ease(t)), r: 0 }), 600, { keepFacing: true });
      if (!ok()) return;
      await wait(900);
    },
    async sneeze(ok) {                               // a big sneeze blows him backwards
      const A = area(), back = towardMiddle();
      await flyTo({ x: clamp(me.x + back * S * 0.4, A.l, A.r), y: clamp(me.y - S, A.t, A.b) }, { quiet: true });
      if (!ok()) return;
      setFacing(back > 0 ? 'left' : 'right');        // he sneezes away from where he's blown
      emote('drowsiness', 3000);
      shout('Ah…', 900);
      await wait(850);
      if (!ok()) return;
      shout('Ahh…', 900);
      await wait(850);
      if (!ok()) return;
      setMood('sneeze', 2200);
      shout('ACHOO!', 1300);
      puff(['💦', '✨'], 4);
      const x0 = me.x, y0 = me.y, x1 = clamp(x0 + back * S * 2.4, A.l, A.r);
      await flyPath((t) => ({ x: lerp(x0, x1, 1 - Math.pow(1 - t, 3)), y: y0 - Math.sin(t * Math.PI) * S * 0.35, r: -back * Math.sin(t * Math.PI) * 24 }),
        700, { keepFacing: true });
      if (!ok()) return;
      emote('embarrassment', 2600);
      shout('Excuse me! 😳');
      await wait(1500);
    },
    async hello(ok) {                                // flies over to say hi
      const A = area(), p = ptr && performance.now() - ptr.t < 8000 ? ptr : { x: innerWidth * 0.5, y: innerHeight * 0.45 };
      const side = p.x > innerWidth / 2 ? -1 : 1;    // beside the pointer, not on it
      await flyTo({ x: clamp(p.x - S / 2 + side * S * 1.6, A.l, A.r), y: clamp(p.y - S * 0.9, A.t, A.b) }, { arc: 40 });
      if (!ok()) return;
      setFacing(me.x + S / 2 < p.x ? 'right' : 'left');
      emote('friendliness', 3000);
      setPose('wave', 2300);
      shout(pick(['Hi there! 👋', 'Hello! 👋', 'Hey, you! 👋']));
      await wait(2300);
    },

    // ---- more broom stunts ----
    async 'barrel-roll'(ok) {                        // a real roll, sideways through the air
      const A = area(), dir = towardMiddle(), y0 = clamp(me.y - S, A.t + S * 0.5, A.b);
      const x0 = clamp(me.x, A.l, A.r), x1 = clamp(x0 + dir * Math.min(S * 6, (A.r - A.l) * 0.6), A.l, A.r);
      await flyTo({ x: x0, y: y0 }, { quiet: true });
      if (!ok()) return;
      setFacing(dir > 0 ? 'right' : 'left');
      emote('thrill', 3500);
      shout('Barrel roll! 🌀', 1300);
      sfx('boost');
      moveFx([T('perspective(400px) rotateX(0deg)'), T('perspective(400px) rotateX(720deg)')], { duration: 1500, easing: 'ease-in-out' });
      await flyPath((t) => ({ x: lerp(x0, x1, ease(t)), y: y0 - Math.sin(t * Math.PI) * S * 0.5, r: 0 }), 1500, { keepFacing: true, trail: true });
      if (!ok()) return;
      emote('pride', 2200);
      shout('Smooth! 😎', 1200);
      await hold(ok, 1000);
    },
    async 'figure-eight'(ok) {                       // draws an ∞ in the sky
      const A = area(), R = Math.min(S * 1.3, (A.b - A.t) / 3.2, (A.r - A.l) / 5);
      const cx = clamp(me.x + towardMiddle() * R * 2, A.l + R * 2, A.r - R * 2), cy = clamp(me.y - R * 1.6, A.t + R, A.b - R);
      const at = (a) => ({ x: cx + 2 * R * Math.sin(a), y: cy + R * Math.sin(2 * a), r: 10 * Math.cos(a) });
      await flyTo(at(0), { arc: 20, quiet: true });
      if (!ok()) return;
      emote('delight', 4200);
      shout('Infinity! ♾️', 1400);
      await flyPath((t) => at(t * Math.PI * 2), 3000, { trail: true });
      if (!ok()) return;
      puff(['✨'], 3);
      await hold(ok, 700);
    },
    async zigzag(ok) {                               // zig-zags across the screen
      const A = area(), dir = towardMiddle(), x0 = clamp(me.x, A.l, A.r), x1 = clamp(x0 + dir * (A.r - A.l) * 0.6, A.l, A.r);
      const h = Math.min(S * 1.6, (A.b - A.t) / 3), y0 = clamp(me.y, A.t + h, A.b);
      emote('energy', 3500);
      shout('Zig! Zag! ⚡', 1300);
      await flyPath((t) => { const k = (t * 5) % 1, up = Math.floor(t * 5) % 2; return { x: lerp(x0, x1, t), y: y0 - (up ? 1 - k : k) * h, r: (up ? 1 : -1) * 14 * dir }; },
        1800, { trail: true });
      if (!ok()) return;
      shout('Zap! ⚡', 1000);
      await hold(ok, 800);
    },
    async dvd(ok) {                                  // bounces round the screen like an old DVD screensaver: a new colour at every wall
      const A = area(), snap = 36;
      let x = clamp(me.x, A.l, A.r), y = clamp(me.y, A.t, A.b), last = performance.now(), i = 0, corner = false;
      let vx = (Math.random() < 0.5 ? -1 : 1) * 240, vy = (Math.random() < 0.5 ? -1 : 1) * 170;
      emote('whimsy', 9500);
      shout('📀 Screensaver mode', 1400);
      await flyPath(() => {
        const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        x += vx * dt;
        y += vy * dt;
        let hx = x < A.l || x > A.r, hy = y < A.t || y > A.b;
        if (hx && (y - A.t < snap || A.b - y < snap)) hy = true;      // (a near miss counts: he snaps into the corner)
        if (hy && (x - A.l < snap || A.r - x < snap)) hx = true;
        if (hx) { x = x < (A.l + A.r) / 2 ? A.l : A.r; vx = x === A.l ? Math.abs(vx) : -Math.abs(vx); }
        if (hy) { y = y < (A.t + A.b) / 2 ? A.t : A.b; vy = y === A.t ? Math.abs(vy) : -Math.abs(vy); }
        if (hx || hy) { holdHue(PARTY[i++ % PARTY.length], 20000); boop(i); }
        if (hx && hy) corner = true;
        return { x, y, r: 0 };
      }, 9000, { keepFacing: true, each: () => corner });
      if (!ok()) return;
      if (corner) {
        emote('elation', 3000);
        shout('IT HIT THE CORNER! 🎉', 2200);
        confetti(40);
        sfx('tada');
        found('dvd');
      } else {
        emote('sulkiness', 2200);
        shout('So close to the corner… 😩', 1700);
      }
      await hold(ok, 1800);
      releaseHue();
    },
    async orbit(ok) {                                // circles round the pointer (or the middle of the screen), nearer and further like a moon
      const A = area(), p = ptr && performance.now() - ptr.t < 8000 ? ptr : { x: innerWidth / 2, y: innerHeight / 2 };
      const R = Math.min(S * 1.7, 120), cx = clamp(p.x - S / 2, A.l + R, A.r - R), cy = clamp(p.y - S * 0.7, A.t + R * 0.6, A.b - R * 0.6);
      const at = (a) => ({ x: cx + R * Math.cos(a), y: cy + R * 0.5 * Math.sin(a), r: -12 * Math.sin(a), s: 1 + 0.16 * Math.sin(a) });
      await flyTo(at(0), { arc: 20, quiet: true });
      if (!ok()) return;
      emote('playfulness', 4500);
      shout(p === ptr ? 'Orbiting you! 🪐' : 'In orbit! 🪐', 1400);
      await flyPath((t) => at(t * Math.PI * 4), 3400, { trail: true });
      if (!ok()) return;
      await hold(ok, 500);
    },
    async teleport(ok) {                             // glitches out… and pops up somewhere else
      const A = area();
      ez.classList.add('glitch');
      sfx('glitch');
      emote('mischief', 2500);
      shout('Teleporting… ⚡', 1000);
      if (!(await hold(ok, 750))) return;
      ez.classList.add('gone');
      if (!(await hold(ok, 300))) return;
      let x, y, tries = 0;
      do { x = rnd(A.l, A.r); y = rnd(A.t, A.b); } while (Math.hypot(x - me.x, y - me.y) < S * 4 && ++tries < 10);
      me.x = x; me.y = y; me.r = 0;
      place();
      ez.classList.remove('gone');
      sfx('pop');
      if (!(await hold(ok, 320))) return;
      ez.classList.remove('glitch');
      emote('glee', 2000);
      shout('Ta-da! ✨', 1200);
      puff(['✨', '⚡'], 3);
      await hold(ok, 1100);
    },
    async rocket(ok) {                               // a countdown, straight up off the screen, and back down
      const A = area(), x0 = clamp(me.x, A.l, A.r);
      await flyTo({ x: x0, y: A.b - S * 0.2 }, { quiet: true });
      if (!ok()) return;
      emote('determination', 1800);
      shout('3… 2… 1…', 1300);
      moveFx(MOTIONS.shiver[0], { duration: 640, iterations: 2 });
      if (!(await hold(ok, 1300))) return;
      setFacing('right');
      shout('Liftoff! 🚀', 1300);
      sfx('boost');
      emote('thrill', 3000);
      const y0 = me.y;
      await flyPath((t) => ({ x: x0 + Math.sin(t * 60) * 1.5, y: lerp(y0, -S * 3, t * t), r: -80 }), 1300, { keepFacing: true, trail: 'smoke' });
      if (!ok() || !(await hold(ok, 900))) return;
      me.x = x0; me.y = -S * 2.5; me.r = 0;
      place();
      await flyTo({ x: x0, y: clamp(innerHeight * 0.4, A.t, A.b) }, { ms: 900, arc: 0 });
      if (!ok()) return;
      emote('pride', 2200);
      shout('Back from orbit! 🌍', 1500);
      await hold(ok, 1200);
    },
    async yoyo(ok) {                                 // drops and climbs back up like a yo-yo on a string
      const A = area(), x0 = clamp(me.x + towardMiddle() * S, A.l, A.r), top = clamp(me.y - S * 2.4, A.t, Math.max(A.t, A.b - S * 2));
      const drop = Math.min(A.b, top + S * 3.2);
      await flyTo({ x: x0, y: top }, { quiet: true });
      if (!ok()) return;
      emote('playfulness', 4500);
      shout('Yo-yo! 🪀', 1300);
      const line = prop('ez-string', '', trailLayer);
      await flyPath((t) => {
        const k = Math.abs(Math.sin(t * Math.PI * 3)), y = lerp(top, drop, k * k);
        line.style.transform = `translate(${(x0 + S / 2).toFixed(1)}px, ${(top - S * 0.3).toFixed(1)}px) scaleY(${Math.max(1, y - top + S * 0.3).toFixed(1)})`;
        return { x: x0, y, r: Math.sin(t * Math.PI * 18) * 12 * k };
      }, 3200, { keepFacing: true });
      line.remove();
      if (!ok()) return;
      emote('dizziness', 2000);
      shout('Wheee… 😵‍💫', 1300);
      await hold(ok, 1000);
    },
    async tornado(ok) {                              // spirals up, faster and faster
      const A = area(), cx = clamp(me.x + towardMiddle() * S * 1.5, A.l + S * 1.6, A.r - S * 1.6), y0 = A.b, y1 = clamp(A.t + S * 0.4, A.t, A.b);
      await flyTo({ x: cx, y: y0 }, { quiet: true });
      if (!ok()) return;
      emote('thrill', 4000);
      shout('Tornado! 🌪️', 1400);
      sfx('boost');
      await flyPath((t) => {
        const a = t * t * Math.PI * 12, R = lerp(S * 0.3, S * 1.6, t);
        return { x: cx + R * Math.cos(a), y: lerp(y0, y1, t), r: -t * t * 1080, s: 1 + 0.15 * Math.sin(a) };
      }, 2800, { keepFacing: true, trail: true });
      if (!ok()) return;
      emote('dizziness', 2600);
      shout('Whoa… 😵‍💫', 1400);
      await hold(ok, 1200);
    },
    async bounce(ok) {                               // bounces along the floor like a ball, a little lower each time
      const A = area(), dir = towardMiddle(), fy = floorY(), x0 = clamp(me.x, A.l, A.r);
      const x1 = clamp(x0 + dir * (A.r - A.l) * 0.55, A.l, A.r), H = Math.min(S * 2.6, fy - A.t), n = 4.5;
      await flyTo({ x: x0, y: fy - H }, { quiet: true });
      if (!ok()) return;
      emote('glee', 4000);
      shout('Boing! 🏀', 1200);
      let hits = 0;
      await flyPath((t) => {
        const ph = t * n * Math.PI, k = Math.floor(t * n + 0.5);
        return { x: lerp(x0, x1, t), y: fy - Math.abs(Math.cos(ph)) * H * Math.pow(0.6, k), r: dir * t * 720 };
      }, 2800, { keepFacing: true, onFoot: true, each: (t) => { const k = Math.floor(t * n + 0.5); if (k > hits) { hits = k; sfx('boing'); } } });
      if (!ok()) return;
      emote('dizziness', 2200);
      shout('Boing… boing… 😵‍💫', 1300);
      await hold(ok, 1000);
    },

    // ---- on his own two feet ----
    async walk(ok) {                                 // a stroll along the bottom of the screen and back
      if (!(await toFloor(ok))) return;
      const A = area(), x0 = me.x, x1 = clamp(x0 + towardMiddle() * Math.min(S * 5, (A.r - A.l) * 0.5), A.l, A.r);
      emote('contentment', 7000);
      shout(pick(['Just walking… 🚶', 'Stretching my legs! 🦵', 'A little stroll 🚶']), 1500);
      await walkTo(x1);
      if (!ok()) return;
      await lookAround(ok);
      if (ok()) await walkTo(x0);
    },
    async run(ok) {                                  // runs across the screen and back, dust flying
      if (!(await toFloor(ok))) return;
      const A = area(), x0 = me.x, x1 = clamp(x0 + towardMiddle() * (A.r - A.l) * 0.7, A.l, A.r);
      emote('energy', 6000);
      shout(pick(['Zoom zoom! 🏃💨', 'Gotta go fast! 💨', 'Race you! 🏃']), 1400);
      sfx('boost');
      await walkTo(x1, { run: true });
      if (!ok()) return;
      moveFx(MOTIONS.huff[0], { duration: 650 });
      shout('Phew! 😮‍💨', 1000);
      if (!(await hold(ok, 700))) return;
      await walkTo(x0, { run: true });
      if (!ok()) return;
      emote('triumph', 2000);
      await hold(ok, 700);
    },

    // ---- memes ----
    async 'deal-with-it'(ok) {                       // pixel sunglasses drop down onto his face
      if (!(await toStage(ok))) return;
      setFacing(towardMiddle() < 0 ? 'left' : 'right');
      emote('smugness', 5000);
      const g = prop('ez-shades', SHADES, ezSquash);
      if (g.animate) {
        g.animate([{ transform: 'translateY(-150px)', opacity: 0 }, { transform: 'translateY(-150px)', opacity: 1, offset: 0.05 }, { transform: 'translateY(0)', opacity: 1 }],
          { duration: 1400, easing: 'cubic-bezier(.45, 0, .55, 1)', fill: 'both' });
      }
      if (!(await hold(ok, 1450))) return;
      shout('Deal with it. 😎', 2200);
      sfx('tada');
      moveFx(MOTIONS.nod[0], { duration: 700 });
      if (!(await hold(ok, 2300))) return;
      fade(g, 0);
      await hold(ok, 300);
    },
    async 'big-brain'(ok) {                          // thinks very hard… and his head grows
      if (!(await toStage(ok))) return;
      emote('focus', 3000);
      setPose('chin', 1800);
      shout('Hmm… 🤔', 1200);
      if (!(await hold(ok, 1300))) return;
      holdHue('violet', 4500);
      moveFx([T('none'), T('scale(1.35)', 0.3), T('scale(1.3)', 0.8), T('none')], { duration: 2600, easing: 'ease-in-out' });
      puff(['🧠', '✨', '🌌'], 5);
      emote('triumph', 2600);
      shout('Big brain time! 🧠', 2000);
      sfx('boost');
      await hold(ok, 2600);
    },
    async stonks(ok) {                               // goes up like a chart… dips… still up
      const A = area(), dir = towardMiddle(), x0 = clamp(me.x, A.l, A.r), y0 = clamp(A.b - S * 0.4, A.t, A.b);
      const x1 = clamp(x0 + dir * Math.min(S * 5, (A.r - A.l) * 0.5), A.l, A.r), y1 = clamp(y0 - S * 3.5, A.t, A.b);
      await flyTo({ x: x0, y: y0 }, { quiet: true });
      if (!ok()) return;
      holdHue('lime', 6000);
      emote('elation', 3000);
      shout('📈 Stonks!', 1500);
      sfx('boost');
      setFacing(dir > 0 ? 'right' : 'left');
      await flyPath((t) => { const s = t * 5, k = (Math.floor(s) + Math.pow(s % 1, 3)) / 5; return { x: lerp(x0, x1, t), y: lerp(y0, y1, k), r: -dir * 18 }; },
        2000, { keepFacing: true, trail: true });
      if (!ok()) return;
      emote('worry', 1600);
      shout('📉 Oh no…', 1300);
      const xa = me.x, ya = me.y;
      await flyPath((t) => ({ x: xa + dir * t * S * 0.8, y: ya + Math.sin((t * Math.PI) / 2) * S * 1.1, r: dir * 25 }), 700, { keepFacing: true });
      if (!ok()) return;
      emote('relief', 2000);
      shout('Still up overall! 📈', 1600);
      await hold(ok, 1300);
    },
    async loading(ok) {                              // a loading bar over his head that gets stuck at 99%
      if (!(await toStage(ok))) return;
      emote('patience', 6000);
      const bar = prop('ez-load', '<i></i><b>0%</b>', ez), fill = bar.firstChild, pct = bar.lastChild;
      shout('Loading… ⏳', 1300);
      for (let p = 0; p <= 99; p += 3) {
        fill.style.width = p + '%';
        pct.textContent = p + '%';
        if (!(await hold(ok, 40))) return;
      }
      fill.style.width = '99%';
      pct.textContent = '99%';
      if (!(await hold(ok, 1200))) return;
      emote('impatience', 2000);
      shout('Stuck at 99%… 😩', 1500);
      if (!(await hold(ok, 1400))) return;
      setPose('point', 900);
      moveFx(MOTIONS.tap[0], { duration: 900 });
      sfx('pop');
      if (!(await hold(ok, 900))) return;
      fill.style.width = '100%';
      pct.textContent = '100%';
      bar.classList.add('done');
      emote('triumph', 2000);
      shout('Loaded! ✅', 1400);
      sfx('tada');
      await hold(ok, 1300);
    },
    async 'works-on-my-machine'(ok) {                // the oldest excuse in programming
      if (!(await toStage(ok))) return;
      setPose('shrug', 2600);
      emote('smugness', 3000);
      shout('Works on my machine 🤷', 2400);
      sfx('beepboop');
      if (!(await hold(ok, 2600))) return;
      setPose('');
      emote('awkwardness', 1800);
      shout('…ship it? 🚢', 1500);
      await hold(ok, 1500);
    },
    async 'error-404'(ok) {                          // glitches, shows an error, vanishes… just kidding
      if (!(await toStage(ok))) return;
      const line = pick(['Error 404: Ezeekiel not found', "Error 418: I'm a teapot ☕", 'Error 500: too much fun']);
      ez.classList.add('glitch');
      sfx('glitch');
      emote('panic', 1800);
      shout(line, 1900, 'mono');
      if (!(await hold(ok, 1100))) return;
      ez.classList.add('gone');
      sfx('error');
      if (!(await hold(ok, 1300))) return;
      ez.classList.remove('gone', 'glitch');
      sfx('pop');
      emote('glee', 2000);
      shout('Just kidding! 😄', 1500);
      await hold(ok, 1400);
    },
    async sheesh(ok) {                               // SHEEEESH, getting longer and colder
      if (!(await toStage(ok))) return;
      holdHue('ice', 4000);
      emote('awe', 3200);
      setPose('cheer', 2600);
      for (let i = 0; i < 5; i++) {
        shout('SH' + 'E'.repeat(3 + i * 2) + 'SH 🥶', 700);
        if (!(await hold(ok, 380))) return;
      }
      moveFx(MOTIONS.shiver[0], { duration: 640 });
      puff(['🥶', '❄️'], 4);
      await hold(ok, 1100);
    },
    async bruh(ok) {                                 // a slow, deadpan zoom on his face
      if (!(await toStage(ok))) return;
      setMood('skeptical', 3400);
      sfx('bwomp');
      moveFx([T('none'), T('scale(1.3)', 0.25), T('scale(1.3)', 0.85), T('none')], { duration: 2600, easing: 'ease-out' });
      shout('bruh. 😐', 2200);
      await hold(ok, 2600);
    },
    async npc(ok) {                                  // walks back and forth like a game character, saying the same few lines
      if (!(await toFloor(ok))) return;
      setMood('neutral');
      ez.classList.add('npc');
      const A = area(), x0 = me.x, span = Math.min(S * 2.4, (A.r - A.l) / 3), dir = towardMiddle();
      for (let i = 0; i < 3 && ok(); i++) {
        await walkTo(clamp(i % 2 ? x0 : x0 + dir * span, A.l, A.r));
        if (!ok()) return;
        shout(NPC_LINES[npcAt++ % NPC_LINES.length], 1600);
        if (!(await hold(ok, 1200))) return;
      }
      ez.classList.remove('npc');
    },
    async 'vibe-check'(ok) {                         // scans the page… vibes: immaculate
      if (!(await toStage(ok))) return;
      emote('suspicion', 2500);
      shout('Vibe check… 🔍', 1500);
      const sc = prop('ez-scan');
      if (sc.animate) sc.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${innerHeight}px)` }], { duration: 1600, easing: 'ease-in-out', fill: 'both' });
      sfx('beepboop');
      if (!(await hold(ok, 1700))) return;
      sc.remove();
      emote('delight', 2000);
      sfx('tada');
      shout('✅ Vibes: immaculate', 1800);
      puff(['✨', '💚'], 3);
      await hold(ok, 1500);
    },
    async 'touch-grass'(ok) {                        // goes outside (well, down to the floor) and touches grass
      if (!(await toFloor(ok))) return;
      emote('calmness', 4000);
      shout('Touching grass 🌱', 1600);
      sprout(['🌱', '🌿', '🌱', '🌼', '🌿'], 5);
      moveFx(MOTIONS.shrink[0], { duration: 1100 });
      if (!(await hold(ok, 1800))) return;
      emote('relief', 2400);
      shout('Ahh… much better. 😌', 1700);
      await hold(ok, 1600);
    },
    async 'floor-is-lava'(ok) {                      // the floor is lava: up onto something, quick!
      if (!(await toFloor(ok))) return;
      const lava = prop('ez-ground lava');
      fade(lava, 1, 400);
      emote('panic', 2000);
      setPose('flail');
      shout('The floor is lava! 🔥', 1600);
      sfx('error');
      if (!(await hold(ok, 600))) return;
      const el = pickSurface();
      if (el) await landOn(el, rnd(0, Math.max(0, anchorRect(el).width - S)), ok);
      else { const A = area(); await flyTo({ x: me.x, y: clamp(me.y - S * 2.5, A.t, A.b) }, { arc: 10 }); }
      if (!ok()) return;
      setPose('');
      emote('relief', 2400);
      shout('Phew! Safe. 😅', 1600);
      if (!(await hold(ok, 1800))) return;
      fade(lava, 0, 400);
      await hold(ok, 400);
    },
    async speedrun(ok) {                             // a speedrun round the corners of the screen, timer and all
      const A = area(), t0 = performance.now(), secs = () => ((performance.now() - t0) / 1000).toFixed(2) + 's';
      emote('determination', 6000);
      shout('Any% speedrun! ⏱️ GO!', 1300);
      sfx('boost');
      if (!(await hold(ok, 700))) return;
      const pts = [{ x: A.l, y: A.t + S * 0.3 }, { x: A.r, y: A.t + S * 0.3 }, { x: A.r, y: A.b }, { x: A.l, y: A.b }];
      const start = pts.reduce((b, p, i) => (Math.hypot(p.x - me.x, p.y - me.y) < Math.hypot(pts[b].x - me.x, pts[b].y - me.y) ? i : b), 0);
      for (let i = 0; i <= 4; i++) {
        const p = pts[(start + i) % 4], x0 = me.x, y0 = me.y;
        await flyPath((t) => ({ x: lerp(x0, p.x, t), y: lerp(y0, p.y, t), r: 0 }), 360, { trail: true });
        if (!ok()) return;
        shout(secs(), 500, 'mono');
      }
      emote('triumph', 2500);
      puff(['🏆', '✨'], 4);
      sfx('tada');
      shout(`New record: ${secs()}! 🏆`, 1900);
      await hold(ok, 1600);
    },
    async hacker(ok) {                               // "hacks" the portfolio (it's his anyway)
      if (!(await toStage(ok))) return;
      holdHue('lime', 6500);
      setMood('focused', 4200);
      for (const l of ['> accessing portfolio…', '> bypassing firewall… 🔓', '> downloading skills… 100%']) {
        shout(l, 1100, 'mono');
        moveFx(MOTIONS.tap[0], { duration: 600 });
        sfx('beepboop');
        if (!(await hold(ok, 1050))) return;
      }
      setMood('cool', 2600);
      shout("I'm in. 😎", 1800);
      sfx('tada');
      if (!(await hold(ok, 1600))) return;
      emote('cheekiness', 2000);
      shout('(it was open anyway) 😄', 1600);
      await hold(ok, 1400);
    },
    async 'mic-drop'(ok) {                           // says the last word, drops the mic… and comes back for it
      if (!(await toStage(ok))) return;
      setPose('point', 1300);
      emote('confidence', 3000);
      shout(`${BOT_NAME.split(/\s+/)[0]} out. 🎤`, 1800);
      if (!(await hold(ok, 1200))) return;
      const m = document.createElement('span');
      m.className = 'ez-p ez-mic';
      m.textContent = '🎤';
      trailLayer.appendChild(m);
      props.push(m);
      const hx = me.x + S / 2 + (facing === 'left' ? -1 : 1) * S * 0.3, hy = me.y + S * 1.1, gy = innerHeight - 28;
      if (m.animate) {
        m.animate([{ transform: `translate(${hx}px, ${hy}px) rotate(0deg)` }, { transform: `translate(${hx}px, ${gy}px) rotate(160deg)`, offset: 0.7 },
          { transform: `translate(${hx + 6}px, ${gy - 10}px) rotate(180deg)`, offset: 0.85 }, { transform: `translate(${hx + 9}px, ${gy}px) rotate(190deg)` }],
        { duration: 900, easing: 'ease-in', fill: 'forwards' });
      }
      setTimeout(() => sfx('pop'), 630);
      setPose('');
      emote('coolness', 2200);
      if (!(await hold(ok, 1300))) return;
      const right = towardMiddle() < 0, y = me.y;
      await flyTo({ x: right ? innerWidth + S * 1.5 : -S * 2.5, y }, { ms: 700, arc: 10, quiet: true });
      if (!(await hold(ok, 900))) return;
      await flyTo({ x: clamp(hx - S / 2, area().l, area().r), y: clamp(gy - FEET * S, area().t, area().b) }, { ms: 800, arc: 20 });
      if (!ok()) return;
      m.remove();
      emote('awkwardness', 2000);
      shout('…I forgot my mic. 😅', 1600);
      await hold(ok, 1400);
    },
    async 'let-him-cook'(ok) {                       // cooking something up
      if (!(await toStage(ok))) return;
      emote('determination', 5000);
      shout('Let him cook! 🧑‍🍳', 1500);
      ez.dataset.dance = 'stir';
      const steam = setInterval(() => puff(['🔥', '💨', '🍳'], 1), 500);
      moveFx(MOTIONS.sway[0], { duration: 1600, iterations: 2 });
      try { if (!(await hold(ok, 3200))) return; } finally { clearInterval(steam); }
      delete ez.dataset.dance;
      emote('pride', 2500);
      sfx('tada');
      shout(pick(['Chef’s kiss! 🤌', 'Served! 🍽️', 'It’s cooked! 🔥']), 1600);
      puff(['🍳', '✨'], 3);
      await hold(ok, 1500);
    },
    async 'caught-4k'(ok) {                          // sneaking about… flash! caught on camera
      if (!(await toStage(ok))) return;
      emote('mischief', 2400);
      shout('*sneaks* 🤫', 1300);
      const A = area(), x0 = me.x, dir = towardMiddle();
      await flyPath((t) => ({ x: clamp(x0 + dir * t * S * 1.6, A.l, A.r), y: me.y + Math.abs(Math.sin(t * Math.PI * 4)) * -3, r: 0 }), 1500, { keepFacing: true });
      if (!ok()) return;
      fade(prop('ez-flash'), 0, 650);
      sfx('pop');
      setMood('shocked', 1900);
      setPose('shock', 1700);
      shout('Caught in 4K! 📸', 1800);
      await hold(ok, 1900);
    },
    async sus(ok) {                                  // narrows his eyes and looks around…
      if (!(await toStage(ok))) return;
      setMood('suspicious', 4200);
      shout('Hmm… kinda sus 🤨', 1800);
      for (const side of ['left', 'right', 'left']) {
        setFacing(side);
        lookAt(side === 'left' ? 0 : innerWidth, me.y + S / 2, 900);
        moveFx(MOTIONS.lean[0], { duration: 900 });
        if (!(await hold(ok, 950))) return;
      }
      gazeHold = 0;
      emote('cheekiness', 1800);
      shout('…jk 😄', 1200);
      await hold(ok, 1000);
    },
    async 'ctrl-z'(ok) {                             // does a move, then undoes it: it plays backwards
      if (!(await toStage(ok))) return;
      const A = area(), path = [], x0 = me.x, y0 = me.y, dir = towardMiddle();
      emote('playfulness', 3000);
      await flyPath((t) => ({ x: clamp(x0 + dir * (Math.sin(t * Math.PI) * S * 1.6 + t * S), A.l, A.r), y: y0 - Math.sin(t * Math.PI * 2) * S * 0.6, r: Math.sin(t * Math.PI * 4) * 15 }),
        1400, { trail: true, each: () => { path.push({ x: me.x, y: me.y, r: me.r }); } });
      if (!ok()) return;
      emote('awkwardness', 1500);
      shout('Oops — Ctrl+Z ⏪', 1300);
      sfx('glitch');
      ez.classList.add('glitch');
      if (!(await hold(ok, 600))) return;
      await flyPath((t) => path[Math.max(0, Math.round((1 - t) * (path.length - 1)))] || { x: x0, y: y0 }, 900, { keepFacing: true });
      ez.classList.remove('glitch');
      if (!ok()) return;
      shout('Undone! ✅', 1200);
      await hold(ok, 1000);
    },
    async 'main-character'(ok) {                     // the page dims and the spotlight is on him
      if (!(await toStage(ok))) return;
      const d = prop('ez-dim');
      d.style.setProperty('--x', (me.x + S / 2).toFixed(0) + 'px');
      d.style.setProperty('--y', (me.y + S * 0.65).toFixed(0) + 'px');
      fade(d, 1, 500);
      emote('confidence', 4000);
      setPose('cheer', 1800);
      shout('Main character energy ✨', 2200);
      sfx('tada');
      moveFx(MOTIONS.float[0], { duration: 1400, iterations: 2 });
      puff(['✨', '⭐', '🌟'], 5);
      if (!(await hold(ok, 3000))) return;
      fade(d, 0, 400);
      await hold(ok, 400);
    },

    // ---- playing with the page ----
    async 'spin-name'(ok, asked) {                   // spins the letters of the big name at the top, one by one as he flies over them
      if (!(await spinWords([byId('hero-first'), byId('hero-last')], ok, asked)) || !ok()) return;
      emote('pride', 2400);
      shout(pick([`${FULL}! ✨`, 'Wheee! 🔤', 'Spun it! ✨']), 1500);
      await hold(ok, 1200);
    },
    async 'spin-title'(ok, asked) {                  // the same with the heading of the section on screen
      let h = visibleTitle();
      if (!h && asked) h = sectionTitle(current === 'home' ? (SECTIONS[1] || 'about') : current);
      if (!h || !(await spinWords([h], ok, asked)) || !ok()) return;
      emote('glee', 2000);
      shout('Round and round! 🔤', 1300);
      await hold(ok, 1000);
    },
    async 'spin-laptop'(ok) {                        // flies over to the 3D laptop and gives it a push
      const PS = window.PortfolioScene;
      if (!PS || !PS.where || !PS.where().visible) return;
      const spot = () => {                           // beside it (it floats about, so this is worked out on every frame)
        const w = PS.where(), A = area(), side = w.x > innerWidth / 2 ? -1 : 1;
        return { x: clamp(w.x + side * (w.w * 0.45 + S * 0.1) - S / 2, A.l, A.r), y: clamp(w.y - S * 0.9, A.t, A.b), side };
      };
      await flyTo(spot, { arc: 30 });
      if (!ok()) return;
      const side = spot().side;
      setFacing(side < 0 ? 'right' : 'left');
      setPose('push', 1300);
      emote('determination', 1300);
      moveFx([T('none'), T(`translateX(${-side * 8}px)`, 0.4), T('none')], { duration: 500 });
      if (!(await hold(ok, 280))) return;
      PS.spin(14);
      sfx('boost');
      emote('glee', 2200);
      shout(pick(['Wheee! 💻🌀', 'Spin it! 💻', 'Round it goes! 🌀']), 1400);
      await hold(ok, 1800);
    },
    async 'spin-globe'(ok, asked) {                  // pushes the skills globe round
      const g = byId('skill-sphere');
      if (!g || !P.sphere || !(await bringUp(g, asked, ok))) return;
      const spot = () => {
        const r = g.getBoundingClientRect(), A = area(), side = r.left + r.width / 2 > innerWidth / 2 ? -1 : 1;
        return { x: clamp(side < 0 ? r.left - S * 0.7 : r.right - S * 0.3, A.l, A.r), y: clamp(r.top + r.height / 2 - S * 0.9, A.t, A.b), side };
      };
      await flyTo(spot, { arc: 30 });
      if (!ok()) return;
      const side = spot().side;
      setFacing(side < 0 ? 'right' : 'left');
      setPose('push', 1300);
      emote('determination', 1300);
      moveFx([T('none'), T(`translateX(${-side * 8}px)`, 0.4), T('none')], { duration: 500 });
      if (!(await hold(ok, 280))) return;
      P.sphere.kick(side < 0 ? 16 : -16);
      sfx('boost');
      emote('glee', 2200);
      shout(pick(['Spin, globe, spin! 🌐', 'Wheee! 🌐', 'Round the world! 🌍']), 1400);
      await hold(ok, 1800);
    },
    async 'flip-cards'(ok, asked) {                  // hops from card to card, and each one flips over in 3D as he lands on it
      let cards = $$(CARDS).filter((c) => onScreen(c, 30));
      if (!cards.length && asked && (await bringUp($(CARDS), true, ok))) cards = $$(CARDS).filter((c) => onScreen(c, 30));
      if (!cards.length || !ok()) return;
      emote('glee', 5000);
      shout('Card flip! 🃏', 1200);
      const A = area();
      cards = cards.slice(0, 6);
      for (let i = 0; i < cards.length && ok(); i++) {
        const r = cards[i].getBoundingClientRect();
        await flyTo({ x: clamp(r.left + r.width / 2 - S / 2, A.l, A.r), y: clamp(r.top - FEET * S + 2, A.t, A.b) }, { ms: 420, arc: 36, quiet: true });
        if (!ok()) return;
        ez.classList.add('standing');
        land();
        play3D(cards[i], i % 2 ? 'tumble' : 'flip');
        boop(i * 2);
        if (!(await hold(ok, 260))) return;
      }
      emote('pride', 2000);
      shout('Flipped! ✨', 1200);
      await hold(ok, 900);
    },
    async 'bounce-socials'(ok, asked) {              // hops along the social links, and each one bounces with a note
      const icons = $$('#socials .social');
      if (!icons.length || !(await bringUp(icons[0], asked, ok))) return;
      const A = area();
      emote('delight', 4000);
      shout('Boop boop boop! 🎵', 1300);
      for (let i = 0; i < icons.length && ok(); i++) {
        if (!onScreen(icons[i])) continue;
        const r = icons[i].getBoundingClientRect();
        await flyTo({ x: clamp(r.left + r.width / 2 - S / 2, A.l, A.r), y: clamp(r.top - FEET * S + 2, A.t, A.b) }, { ms: 300, arc: 26, quiet: true });
        if (!ok()) return;
        ez.classList.add('standing');
        land();
        play3D(icons[i], 'bounce');
        boop(i);
        if (!(await hold(ok, 140))) return;
      }
      shout('🎶', 900);
      await hold(ok, 700);
    },
    async 'page-party'(ok) {                         // everything on screen dances a little: confetti, all his colours
      emote('elation', 5500);
      shout('PAGE PARTY! 🎉', 1600);
      partyTime(5500);
      sfx('tada');
      confetti(60);
      $$('.section-head h2, .stat, .skill-group, .project-card, .tl-card, .social, .hero-title .line, .hero-cta a, .profile-card')
        .filter((e) => onScreen(e)).slice(0, 16)
        .forEach((e, i) => setTimeout(() => { if (ok()) play3D(e, i % 3 ? 'bounce' : 'wobble'); }, i * 110));
      const A = area(), x0 = clamp(me.x, A.l, A.r), y0 = clamp(me.y - S, A.t, A.b);
      await flyPath((t) => ({ x: x0 + Math.sin(t * Math.PI * 4) * S * 0.8, y: y0 - Math.abs(Math.sin(t * Math.PI * 6)) * S * 0.5, r: Math.sin(t * Math.PI * 8) * 15 }), 3000, {});
      if (!ok()) return;
      shout('Best. Party. Ever. 🥳', 1500);
      await hold(ok, 1200);
    },
    async 'prank-name'(ok, asked) {                  // plucks a letter out of the name, drops a wrong one in, then puts it right
      const els = [byId('hero-first'), byId('hero-last')].filter(Boolean);
      const el = pick(els.filter((e) => onScreen(e, 40))) || (asked ? els[0] : null);
      if (!el || !(await bringUp(el, asked, ok)) || !(await readable([el], ok))) return;
      const sp = letterize(el);
      if (!sp || sp.spans.length < 3) return;
      clearTimeout(el.ezSplitTimer);                 // (a spin from just before doesn't put it back mid-prank)
      const i = 1 + Math.floor(Math.random() * (sp.spans.length - 1)), L = sp.spans[i], was = L.textContent;
      try {
        const at = () => { const b = L.getBoundingClientRect(), A = area(); return { x: clamp(b.left + b.width / 2 - S / 2, A.l, A.r), y: clamp(b.top - S * 1.35, A.t, A.b) }; };
        emote('mischief', 7000);
        await flyTo(at, { arc: 30 });
        if (!ok()) return;
        setPose('push', 700);
        if (L.animate) await L.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-46px) rotate(-14deg) scale(.6)', opacity: 0 }],
          { duration: 380, easing: 'ease-in' }).finished.catch(() => {});
        if (!ok()) return;
        L.style.visibility = 'hidden';               // (its gap stays: something's missing!)
        const held = prop('ez-held', '', ez);
        held.textContent = was;
        sfx('pop');
        setPose('cheer', 1500);
        shout(filAsked ? `Hehe, kinuha ko ang “${was}”! 😜` : `Hehe, I took the “${was}”! 😜`, 1700);
        if (!(await hold(ok, 1700))) return;
        L.textContent = swapFor(was);                // …and a wrong one drops into its place
        L.style.visibility = '';
        if (L.animate) L.animate([{ transform: 'translateY(-40px)', opacity: 0 }, { transform: 'translateY(4px)', opacity: 1, offset: 0.7 }, { transform: 'none' }],
          { duration: 420, easing: 'ease-out' });
        boop(3);
        emote('cheekiness', 2400);
        shout(`“${el.textContent.trim()}”? 🤔`, 1900);
        if (!(await hold(ok, 2000))) return;
        held.remove();                               // fine, fine: the real one goes back
        L.textContent = was;
        if (L.animate) L.animate([{ transform: 'scale(1.6)', filter: 'brightness(2)' }, { transform: 'none', filter: 'none' }], { duration: 480, easing: 'cubic-bezier(.3, 1.4, .5, 1)' });
        sfx('tada');
        puff(['✨', '⭐'], 3);
        emote('pride', 2200);
        shout(filAsked ? 'Ayos na! Parang bago. ✨' : 'Fixed it! Good as new. ✨', 1600);
        await hold(ok, 1400);
      } finally {
        L.textContent = was;
        L.style.visibility = '';
        unletterizeLater(el, 0);                     // (cut short too: the name is always put back exactly)
      }
    },
    async 'hide-laptop'(ok, asked) {                 // dives into the 3D laptop's screen, peeks out of it, then pops back out
      const PS = window.PortfolioScene;
      if (!PS || !PS.where) return;
      if (!PS.where().visible && asked) {            // (asked for it further down the page: back up to it first)
        autoScrollUntil = performance.now() + 1500;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        await new Promise((resolve) => settle(resolve, 0));
      }
      if (!ok() || !PS.where().visible) return;
      const A0 = area(), beside = () => {
        const w = PS.where(), A = area(), side = w.x > innerWidth / 2 ? -1 : 1;
        return { x: clamp(w.x + side * (w.w * 0.45 + S * 0.1) - S / 2, A.l, A.r), y: clamp(w.y - S * 0.9, A.t, A.b) };
      };
      emote('mischief', 8000);
      await flyTo(beside, { arc: 30 });
      if (!ok()) return;
      shout(filAsked ? 'Taguan tayo! 🙈' : pick(['Hide and seek! 🙈', "Bet you can't find me… 🙈"]), 1300);
      if (!(await hold(ok, 900))) return;
      // in he goes, smaller and smaller, right into the screen
      await flyTo(() => { const w = PS.where(); return { x: w.x - S / 2, y: w.y - S / 2 - w.w * 0.35, s: 0.06 }; }, { ms: 620, arc: 24, quiet: true });
      if (!ok()) return;
      ez.classList.add('gone');
      sfx('pop');
      PS.spin(4);
      const eyes = prop('ez-peek-eyes', '👀', root);
      let raf = 0;
      const follow = () => {
        const w = PS.where();
        eyes.style.left = w.x.toFixed(1) + 'px';
        eyes.style.top = (w.y - w.w * 0.35).toFixed(1) + 'px';
        raf = requestAnimationFrame(follow);
      };
      follow();
      try {
        if (eyes.animate) eyes.animate([{ transform: 'translate(-50%, -50%) scale(0)' }, { transform: 'translate(-50%, -50%) scale(1.2)', offset: 0.6 },
          { transform: 'translate(-50%, -50%)' }], { duration: 420, delay: 250, easing: 'ease-out', fill: 'backwards' });
        if (!(await hold(ok, 1300))) return;
        PS.spin(-6);                                 // a wiggle from inside
        if (!(await hold(ok, 1300))) return;
      } finally {
        cancelAnimationFrame(raf);
        eyes.remove();
      }
      ez.classList.remove('gone');
      const w = PS.where();                          // and out he pops
      await flyTo({ x: clamp(w.x - S / 2, A0.l, A0.r), y: clamp(w.y - w.w * 0.35 - S * 1.5, A0.t, A0.b), s: 1 }, { ms: 520, arc: 46 });
      if (!ok()) return;
      setPose('cheer', 1500);
      emote('glee', 2600);
      sfx('boing');
      puff(['👻', '✨', '💻'], 3);
      shout(pick(['BOO! 👻', 'Peekaboo! 💻✨', filAsked ? 'Bulaga! 👻' : 'Found me? 😄']), 1600);
      PS.spin(10);
      await hold(ok, 1500);
    },
    async 'judge-photo'(ok, asked, line) {           // looks the photo over with a magnifying glass, gives his verdict and laughs
      const frame = $('.profile-frame');
      if (!frame || !(await bringUp(frame, asked, ok)) || !ok()) return;
      const spot = besideSpot(frame);
      emote('curiosity', 6000);
      await flyTo(spot, { arc: 30 });
      if (!ok()) return;
      setFacing(spot().side > 0 ? 'left' : 'right');
      setPose('chin', 2600);
      shout(filAsked ? 'Hmm… titingnan ko nang mabuti… 🔍' : 'Hmm… let me take a closer look… 🔍', 1800);
      const glass = prop('ez-magnifier', '🔍', root), b = frame.getBoundingClientRect();
      const to = (dx, dy, k) => ({ transform: `translate(${(b.left + b.width * (0.5 + dx)).toFixed(0)}px, ${(b.top + b.height * (0.42 + dy)).toFixed(0)}px) translate(-50%, -50%) scale(${k})` });
      if (glass.animate) {
        glass.animate([to(0.3, 0.3, 0.4), to(-0.18, -0.16, 1.5), to(0.16, -0.06, 1.6), to(-0.06, 0.12, 1.6), to(0.02, -0.08, 1.7)],
          { duration: 2300, easing: 'ease-in-out', fill: 'forwards' });
        try { frame.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.05)', offset: 0.6 }, { transform: 'scale(1)' }], { duration: 2300, easing: 'ease-in-out', composite: 'add' }); } catch (e) { /* older browsers: no zoom */ }
      }
      if (!(await hold(ok, 2400))) return;
      glass.remove();
      const verdict = line || pick(filAsked ? JUDGE_FIL : JUDGE_EN);
      setPose('point', 1800);
      emote('admiration', 3200);
      sfx('tada');
      puff(['💯', '😎', '✨'], 3);
      shout(clip(verdict, 110), 3300, 'long');
      if (asked && !line && isOpen()) { addBot(verdict, 'admiration'); note('assistant', verdict); }
      if (!(await hold(ok, 2700))) return;
      setMood('laugh', 2400);                        // …and he cracks himself up
      voiceGiggle();
      moveFx([T('none'), T('rotate(-8deg) translateY(-3px)', 0.25), T('rotate(8deg)', 0.5), T('rotate(-6deg) translateY(-2px)', 0.75), T('none')], { duration: 700, iterations: 2 });
      puff(['😂', '🤣', '✨'], 4);
      shout(pick(filAsked ? ['Hahaha! 😂', 'Hehehe! 🤣'] : ['Hahaha! 😂', 'Hehehe! 🤣', 'I crack myself up! 😂']), 1500);
      await hold(ok, 1600);
    },
    async 'spin-photo'(ok, asked) {                  // gives the photo a push, and it spins round in 3D
      const frame = $('.profile-frame');
      if (!frame || !(await bringUp(frame, asked, ok)) || !ok()) return;
      const spot = besideSpot(frame);
      await flyTo(spot, { arc: 30 });
      if (!ok()) return;
      const side = spot().side;
      setFacing(side > 0 ? 'left' : 'right');
      setPose('push', 1300);
      emote('determination', 1300);
      moveFx([T('none'), T(`translateX(${-side * 8}px)`, 0.4), T('none')], { duration: 500 });
      if (!(await hold(ok, 280))) return;
      sfx('boost');
      spinEl(frame, side > 0 ? -720 : 720, 1700);
      emote('glee', 2400);
      shout(pick(['Wheee! 📸🌀', 'Round and round! 📸', 'Spin it! 🌀']), 1400);
      await hold(ok, 1900);
    },
    async poke(ok, asked) {                          // anything else on the page: "shake the buttons", "bounce the logo", "hide the name"…
      const p = pokeWant || randomPoke();
      pokeWant = null;
      if (p) await pokeRun(p, ok, asked);
    },

    // ---- what he also does by himself when nothing's going on, here on request ----
    async juggle(ok) { if (await toStage(ok)) { await FIDGETS.juggle(ok); await hold(ok, 1500); } },
    async bubbles(ok) { if (await toStage(ok)) { await FIDGETS.bubbles(ok); await hold(ok, 900); } },
    async coffee(ok) { if (await toStage(ok)) { await FIDGETS.coffee(ok); await hold(ok, 1500); } },

    // ---- his studio: painting the pictures, drawing in the air, writing programs ----
    async 'paint-photo'(ok, asked) {                 // beret on: he paints over a picture, doodles on it, frames it… and washes it all off
      const want = takeWant(), pic = STUDIO && pictureFor(want.what, asked);
      if (!pic || !(await bringUp(pic.box, asked, ok)) || !(await imageReady(pic.img, ok)) || !ok()) return;
      const beside = besideSpot(pic.box), facePic = () => setFacing(beside().side > 0 ? 'left' : 'right');
      const lost = async () => {                     // the visitor scrolled on in the middle of it
        if (!ok()) return;
        holdTool('');
        setPose('');
        emote('surprise', 1800);
        shout(filAsked ? 'Uy, hindi pa ako tapos! 🎨' : "Hey, I wasn't finished! 🎨", 1600);
        await hold(ok, 1200);
      };
      const colours = setInterval(() => dip(pick(PAINTS)), 420);
      atEnd(() => clearInterval(colours));
      await flyTo(beside, { arc: 30 });
      if (!ok()) return;
      facePic();
      prop('ez-beret', BERET, ezSquash).animate([T('translateY(-40px) rotate(-30deg)'), T('translateY(4px)', 0.7), T('none')], { duration: 420, easing: 'ease-out' });
      holdTool('paint');
      setPose('paint');
      setMood('excited', 2600);
      sfx('pop');
      shout(pic.what === 'photo' ? (filAsked ? `Huwag kang gagalaw, ${FIRST}! 🎨` : pick([`Hold still, ${FIRST}! 🎨`, `Say cheese, ${FIRST}! 🎨`])) : filAsked ? 'Oras na para magpinta! 🎨' : 'Painting time! 🎨', 1700);
      if (!(await hold(ok, 500))) return;
      const p = STUDIO.start(pic.img, pic.box, want.style);
      if (!p) return;
      pic.box.appendChild(p.el);
      props.push(p.el);
      if (!(await hold(ok, 800))) return;
      for (let i = 0; i < p.passes.length; i++) {    // layer after layer
        const q = p.passes[i];
        setMood(i % 2 ? 'focused' : 'happy');
        setPose('paint');
        if (q.say) shout(q.say, 1500);
        if (!(await brushPass(p.el, q.at, q.ms, ok, { on: (u) => p.go(i, u) }))) return lost();
        p.go(i, 1);
      }
      // a step back, and a good look at it… something's missing
      await flyTo(beside, { ms: 460, arc: 12, quiet: true });
      if (!ok()) return;
      facePic();
      clearInterval(colours);
      holdTool('');                                  // (hand on his chin, no brush in front of his face)
      emote('concentration', 1800);
      setPose('chin', 1300);
      shout(filAsked ? 'Hmm… parang may kulang… 🤔' : pick(["Hmm… something's missing… 🤔", 'Hmm… it needs a little something… 🤔']), 1500);
      if (!(await hold(ok, 1250))) return;
      const d = p.doodle(want.doodle);
      emote('mischief', 3200);
      holdTool('brush');
      setPose('draw');
      if (!(await brushPass(p.el, d.at, d.ms, ok, { calm: true, on: (u) => { d.go(u); dip(d.colour(u)); } }))) return lost();
      d.go(1);
      setMood('laugh', 1700);
      sfx('boing');
      shout(d.say, 1700);
      if (!(await hold(ok, 950))) return;
      const s = p.sign();
      setPose('draw');
      if (!(await brushPass(p.el, s.at, s.ms, ok, { calm: true, on: (u) => { s.go(u); dip(s.colour(u)); } }))) return lost();
      s.go(1);
      // …and straight into a gold frame, with a plaque, like in a museum
      const inside = pic.frame === pic.box ? ' inside' : '', gold = prop('ez-gold' + inside, '', pic.frame), plaque = prop('ez-plaque' + inside, '', pic.frame);
      plaque.innerHTML = `“${esc(ART_TITLES[pic.what][p.style] || 'Untitled')}”<small>${name}, ${new Date().getFullYear()} · ${esc(p.medium)}</small>`;
      gold.animate([{ scale: '1.25', opacity: 0 }, { scale: '.97', opacity: 1, offset: 0.7 }, { scale: '1', opacity: 1 }], { duration: 520, easing: 'ease-out' });
      plaque.animate([{ scale: '0' }, { scale: '1.12', offset: 0.7 }, { scale: '1' }], { duration: 420, delay: 320, easing: 'ease-out', fill: 'backwards' });
      holdTool('');
      sfx('tada');
      confetti(46);
      await flyTo(beside, { arc: 24 });
      if (!ok()) return;
      facePic();
      emote('pride', 4200);
      setPose('cheer', 1500);
      shout(filAsked ? 'Ta-da! Obra maestra! 🖼️✨' : pick(['Ta-da! My masterpiece! 🖼️✨', 'Voilà! A masterpiece! 🖼️✨', 'Museum quality! 🖼️✨']), 1900);
      if (!(await hold(ok, 1900))) return;
      moveFx(MOTIONS.bow[0], { duration: 1000, easing: 'ease-in-out' });
      shout(pick(['*bows* 🙇', 'Thank you, thank you! 🙇', 'The crowd goes wild! 👏']), 1300);
      if (!(await hold(ok, 1700))) return;
      // a bucket of water, and it all runs off: the picture under it was never touched
      if (!onScreen(pic.box, 10)) return;
      const b0 = p.el.getBoundingClientRect(), y0 = () => Math.max(p.el.getBoundingClientRect().top - S * 1.05, 4);
      const pail = summon('●', { at: 'hand' });
      if (pail) pail.innerHTML = PAIL;
      atEnd(() => unsummon(pail));
      shout(filAsked ? 'Sige na nga, lilinisin ko na! 🧽' : pick(['Okay, okay… washing it off! 🧽', 'Aaand back to normal! 🧽']), 1600);
      await flyTo(() => { const b = p.el.getBoundingClientRect(); return { x: b.left - S * 0.6, y: y0() }; }, { ms: 520, arc: 30, quiet: true });
      if (!ok()) return;
      setFacing('right');
      if (pail && pail.animate) pail.animate([{ transform: 'none' }, { transform: 'rotate(105deg)' }], { duration: 300, fill: 'forwards', easing: 'ease-out' });
      fade(gold, 0, 350);
      fade(plaque, 0, 350);
      sfx('splash');
      let wet = 0;
      await flyPath((u) => { const b = p.el.getBoundingClientRect(); return { x: b.left - S * 0.6 + (b.width + S * 0.2) * Math.min(1, u * 1.35), y: y0() + Math.sin(u * 20) * 2, r: 5 }; }, 1750, { keepFacing: true,
        each: (u, now) => { p.wash(u); if (now - wet > 60 && u < 0.8) { wet = now; drops(me.x + S * 1.3, me.y + S * 1.1, 0, 3, WATER); } } });
      p.wash(1);
      unsummon(pail);
      if (!ok() || !b0.width) return;
      emote('cheerfulness', 2200);
      puff(['✨'], 3);
      puff(['', '', ''], 3, 'soap');
      shout(filAsked ? 'Parang bago! ✨' : 'Good as new! ✨', 1500);
      await hold(ok, 1300);
    },
    async doodle(ok) {                               // draws something in the air with his brush, in lines of light… and it comes alive
      const want = takeWant();
      if (!STUDIO) return;
      const what = STUDIO.AIR[want.air] ? want.air : pick(Object.keys(STUDIO.AIR)), D = STUDIO.AIR[what], A = area(), dir = towardMiddle();
      const size = clamp(Math.min(A.r - A.l, A.b - A.t) * 0.42, 110, 230), right = A.r + S * 1.3;
      const x = clamp(dir < 0 ? me.x - size - S * 1.2 : me.x + S * 2.2, 14, right - size - 14), y = clamp(me.y - size * 0.8, A.t, A.b + S - size);
      const art = prop('ez-air', `<svg viewBox="0 0 100 100">${D.d.map((d) => `<path d="${d}"/>`).join('')}</svg>`);
      Object.assign(art.style, { left: x.toFixed(0) + 'px', top: y.toFixed(0) + 'px', width: size.toFixed(0) + 'px', height: size.toFixed(0) + 'px', color: D.col });
      const pen = strokesOf(art);
      holdTool('brush');
      dip(D.col);
      setMood('focused');
      setPose('draw');
      shout(filAsked ? 'Iguguhit kita ng… ✨' : pick(["Let me draw you something… ✨", 'Watch my brush… ✨']), 1500);
      if (!(await brushPass(art, pen.at, clamp(pen.total * 8.5, 1700, 4300), ok, { calm: true, start: 520, on: (u) => { pen.show(u); trail(performance.now()); } }))) return;
      pen.show(1);
      holdTool('');
      setPose('cheer', 900);
      sfx('tada');
      const b = art.getBoundingClientRect();
      await flyTo({ x: clamp(b.left + b.width / 2 - S / 2 - dir * (size * 0.5 + S * 1.1), A.l, A.r), y: clamp(b.top + size * 0.45, A.t, A.b) }, { ms: 460, arc: 18, quiet: true });
      if (!ok()) return;
      setFacing(dir < 0 ? 'left' : 'right');
      if (!(await hold(ok, 350))) return;
      await AIR_LIFE[what](art, ok, dir);
      art.remove();
      if (ok()) await hold(ok, 500);
    },
    async code(ok) {                                 // writes a little program, with a bug in it; he fixes it, and it really runs
      const want = takeWant();
      if (!STUDIO) return;
      const prog = PROGRAMS[want.prog] || pick(Object.keys(PROGRAMS).filter((k) => k !== codeLast).map((k) => PROGRAMS[k]));
      codeLast = Object.keys(PROGRAMS).find((k) => PROGRAMS[k] === prog);
      if (!(await writeProgram(prog, ok))) return;
      holdTool('');
      emote('coolness', 2600);
      moveFx(MOTIONS.bow[0], { duration: 1000, easing: 'ease-in-out' });
      shout(filAsked ? pick(['Gumagana na! Huwag nang galawin. 😎', 'Ayan, tapos! 😎']) : pick(["It works! Don't touch it. 😎", 'Ship it! 🚢', 'It\'s not a bug, it\'s a feature. 😎', 'Works on my machine! 😎']), 1900);
      await hold(ok, 1700);
    },
    // ---- his hands: throwing, dragging and taking things (what he holds is a copy; the page itself never moves) ----
    async throw(ok, asked) { await handsOn('throw', ok, asked); },
    async drag(ok, asked) { await handsOn('drag', ok, asked); },
    async take(ok, asked) { await handsOn('take', ok, asked); },

    // ---- hello! One of these is the first thing a visitor sees (arrive(), at the end of this file) ----
    async 'hello-flags'(ok) {                        // flies in with HELLO! on little flags behind him, through a loop, like a kite
      const word = VISIT.back ? 'HI AGAIN!' : 'HELLO!', n = word.length, c = sky(), A = area(), x0 = -S * 2.6;
      const gap = Math.min(clamp(innerWidth * 0.042, 35, 54), (c.right - S * 2.4) / n), len = n * gap;
      const R = clamp(Math.min((A.b - A.t) * 0.17, innerWidth * 0.13), 38, 92), y = clamp(c.y - S * 0.8, A.t + R * 2, A.b);
      const x1 = clamp(Math.max(c.x + len / 2 + S * 0.35, nameEnd(y + S * 1.2, gap * 1.3) + len + S * 0.5), Math.min(A.l + len + S, A.r), A.r), xl = Math.max(x0 + S, x1 - len - S), s1 = xl - x0, s2 = Math.PI * 2 * R, all = s1 + s2 + x1 - xl;
      const at = (t) => {                            // in from the left, round the loop, and a long glide to a stop
        const d = all * (1 - Math.pow(1 - t, 1.6)), a = (d - s1) / R;
        if (d < s1) return { x: x0 + d, y: y + Math.sin((d / s1) * Math.PI * 2) * Math.min(14, s1 * 0.04), r: 0 };
        return a < Math.PI * 2 ? { x: xl + R * Math.sin(a), y: y - R + R * Math.cos(a), r: (-a * 180) / Math.PI } : { x: xl + d - s1 - s2, y, r: 0 };
      };
      if (!(await offStage(-1, y, ok))) return;
      setFacing('right');
      const box = prop('ez-flags'), add = (tag) => box.appendChild(document.createElement(tag));
      box.style.setProperty('--f', (gap - 5).toFixed(1) + 'px');
      const flags = Array.from(word, (ch, i) => ({ ch, i, far: (n - i - 0.5) * gap + 12 })).filter((f) => f.ch !== ' ').reverse();      // (the one next to him first: the !)
      flags.forEach((f) => { f.str = add('i'); });
      flags.forEach((f) => { f.el = add('b'); f.el.textContent = f.ch; f.el.style.background = PAINTS[f.i % PAINTS.length]; });
      const tail = () => {                           // the end of his broom, where the string is tied
        const a = (me.r * Math.PI) / 180, ox = -0.77 * S, oy = 0.74 * S;
        return { x: me.x + S / 2 + ox * Math.cos(a) - oy * Math.sin(a), y: me.y + S / 2 + ox * Math.sin(a) + oy * Math.cos(a) };
      };
      const p0 = tail(), been = [{ x: p0.x - len - S * 2, y: p0.y, d: 0 }, { x: p0.x, y: p0.y, d: len + S * 2 }];      // where it has been: the flags go the same way
      let on = true, parked = false;
      atEnd(() => { on = false; });
      const follow = (now) => {
        if (!on) return;
        requestAnimationFrame(follow);
        const q = tail(), z = been[been.length - 1], m = Math.hypot(q.x - z.x, q.y - z.y);
        if (!parked && m > 2) been.push({ x: q.x, y: q.y, d: z.d + m });
        let k = been.length - 1, prev = q;
        const end = been[k].d;
        flags.forEach((f) => {
          while (k > 1 && been[k - 1].d > end - f.far) k--;
          const a = been[k - 1], b = been[k], u = clamp((end - f.far - a.d) / (b.d - a.d), 0, 1), wave = Math.sin(now / 170 + f.i * 0.8);
          const p = f.p = { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) + wave * gap * 0.08 }, dx = p.x - prev.x, dy = p.y - prev.y;
          f.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) rotate(${(Math.atan2(b.y - a.y, b.x - a.x) + wave * 0.07).toFixed(3)}rad) translate(-50%, -1px)`;
          f.str.style.transform = `translate(${prev.x.toFixed(1)}px, ${prev.y.toFixed(1)}px) rotate(${Math.atan2(-dx, dy).toFixed(4)}rad) scaleY(${Math.hypot(dx, dy).toFixed(1)})`;
          prev = p;
        });
      };
      follow(performance.now());
      emote('excitement', 4200);
      sfx('whistle');
      setTimeout(() => { if (ok()) shout('Wheee! 🧹', 1100); }, 450);
      await flyPath(at, 1150 + all * 0.8, { keepFacing: true, trail: true });
      if (!ok()) return;
      parked = true;
      hover(x1, y);
      if (!(await sayHello(ok))) return;
      for (const f of flags.slice().reverse()) {     // pop, pop, pop: they turn into confetti
        popper(f.p.x, f.p.y + gap * 0.5, 7, 210);
        boop(f.i);
        f.el.remove();
        f.str.style.opacity = 0;
        if (!(await hold(ok, 80))) return;
      }
      await hold(ok, 300);
    },
    async 'hello-bonk'(ok) {                         // comes flying straight at the screen, much too fast… and there's glass in it
      const c = sky(), k = clamp((Math.min(innerWidth, innerHeight) * 0.3) / S, 2, 3.2), big = S * k, cy = Math.max(c.y, navBottom() + 54 + big / 2), y = cy - S / 2;
      const cx = clamp(Math.max(c.x, nameEnd(cy - big / 2, big * 1.5) + big / 2), big / 2, c.right - big / 2), x = cx - S / 2;
      if (root.classList.contains('ready')) await flyTo({ x, y: y - S * 0.6, s: 0.06 }, { ms: 640, arc: 30, quiet: true });
      else { begin(x, y - S * 0.6); me.s = 0.06; place(); }
      if (!ok()) return;
      const way = Math.random() < 0.5 ? -1 : 1, wide = Math.min(innerWidth * 0.2, 170);
      emote('thrill', 1700);
      sfx('whistle');
      setTimeout(() => { if (ok()) shout('Coming throoough! 💨', 1150); }, 300);
      await flyPath((t) => {                         // from far away: round and round, closer and closer
        const far = 1 - t, a = t * 11;
        return { x: x + Math.cos(a) * wide * far * way, y: y - S * 0.6 * far + Math.sin(a) * wide * far * 0.5, s: 0.06 + (k - 0.06) * Math.pow(t, 3.2), r: Math.sin(t * 16) * 22 * far };
      }, 1750, { trail: true });
      if (!ok()) return;
      ez.classList.add('near');                      // (this close up he's drawn again at that size, so he stays sharp)
      setMood('shocked');
      setPose('shrug');                              // splat: arms out, flat against the glass
      sfx('thud');
      const flat = moveFx([T('none'), T('scale(1.3, .76)', 0.25), T('scale(1.2, .86)', 0.6), T('scale(1.22, .84)')], { duration: 260, fill: 'forwards' });
      atEnd(() => { if (flat) flat.cancel(); });
      const pow = prop('ez-bonk', STUDIO.PROPS.bonk), pw = clamp(big * 0.8, 96, 150);
      Object.assign(pow.style, { left: `${Math.min(cx + big * 0.3, c.right - pw - 4).toFixed(0)}px`, top: `${Math.max(navBottom() + 4, cy - big * 0.92).toFixed(0)}px`, width: `${pw.toFixed(0)}px` });
      if (pow.animate) pow.animate([T('scale(0) rotate(-25deg)'), T('scale(1.2) rotate(6deg)', 0.6), T('none')], { duration: 280, easing: 'ease-out' });
      if (!(await hold(ok, 720))) return;
      fade(pow, 0, 280);
      setMood('dizzy');
      sfx('bwomp');
      await flyPath((t) => ({ x, y: y + t * t * big * 0.26, s: k, r: -7 * t }), 950, { keepFacing: true });      // …and slowly slides down it
      if (!ok()) return;
      if (flat) flat.cancel();
      shout('Ow… 😵', 800);
      await flyPath((t) => ({ x, y: y + (1 - ease(t)) * big * 0.26, s: k * lerp(1, 0.76, ease(t)), r: -7 * (1 - t) }), 450, { keepFacing: true });
      if (!ok()) return;
      moveFx(MOTIONS.shake[0], { duration: 520 });
      if (!(await hold(ok, 560))) return;
      setMood('surprised', 900);                     // shakes it off… and then he sees who's there
      moveFx(MOTIONS.pop[0], { duration: 320 });
      if (!(await hold(ok, 480))) return;
      hover(x, y, k * 0.76);
      if (!(await sayHello(ok, VISIT.back ? "Oh, it's YOU! Hi again! 👋" : "Oh, hello! Didn't see you there! 👋", 2300))) return;
      await flyTo(isOpen() ? { x: me.x, y: me.y, s: 1 } : Object.assign({ s: 1 }, homeSpot()), { ms: 850 });
    },
    async 'hello-gift'(ok) {                         // a present drops in and wobbles… and he jumps out of it
      const c = sky(), w = S * 1.8, h = w * 0.76, ground = floorY() + FEET * S, top = ground - h;
      const cx = clamp(Math.min(homeBase().x + S * 0.2, c.right - S), w / 2 + 12, c.right - w / 2 - 4), x = cx - S / 2;
      if (root.classList.contains('ready')) { shout('One second… 🎁', 900); if (!(await hold(ok, 700))) return; }
      ez.classList.add('gone');
      begin(x, floorY());
      const gift = prop('ez-gift', `<span>${STUDIO.PROPS.box}</span><span class="lid">${STUDIO.PROPS.lid}</span>`), lid = $('.lid', gift);
      Object.assign(gift.style, { left: `${(cx - w / 2).toFixed(1)}px`, top: `${top.toFixed(1)}px`, width: `${w.toFixed(1)}px`, height: `${h.toFixed(1)}px` });
      gift.animate([
        { transform: `translateY(${(-ground - S).toFixed(0)}px) rotate(-10deg)`, easing: 'cubic-bezier(.55, 0, .9, .55)' },
        { transform: 'translateY(0) scale(1.12, .82)', offset: 0.46, easing: 'cubic-bezier(.1, .6, .4, 1)' },
        { transform: `translateY(${(-S * 0.8).toFixed(0)}px) rotate(4deg) scale(.97, 1.04)`, offset: 0.66, easing: 'cubic-bezier(.6, 0, .9, .5)' },
        { transform: 'translateY(0) scale(1.06, .92)', offset: 0.85, easing: 'ease-out' }, { transform: 'none' }], { duration: 1300 });
      if (!(await hold(ok, 600))) return;
      sfx('thud');
      dust(8);
      me.y = floorY() - S * 0.7;                     // (his voice comes out over the bow)
      if (!(await hold(ok, 800))) return;
      shout(pick(['Mmmph! 📦', 'Psst… open me! 👀', 'Is it dark in here? 🤔']), 1400);
      gift.animate([T('none'), T('rotate(-7deg) translateY(-4px)'), T('rotate(7deg)'), T('rotate(-6deg) translateY(-6px)'), T('rotate(6deg)'), T('none')], { duration: 600, iterations: 2, delay: 150 });
      if (!(await hold(ok, 1500))) return;
      const y1 = floorY() + S * 0.05, y2 = floorY() - S * 1.9, out = (t) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);
      lid.animate([T('none'), T(`translate(${-S * 0.8}px, ${-S * 2.8}px) rotate(-190deg)`, 0.5), { transform: `translate(${-S * 1.8}px, ${-S * 1.1}px) rotate(-380deg)`, opacity: 0 }], { duration: 1050, easing: 'ease-out', fill: 'forwards' });
      popper(cx, top, 48);
      sfx('tada');
      me.y = y1;
      me.s = 0.5;
      place();
      ez.classList.remove('gone');
      emote('elation', 2200);
      setPose('cheer', 2200);
      setTimeout(() => { if (ok()) shout('SURPRISE! 🎉', 1150, 'big'); }, 260);
      await flyPath((t) => ({ x, y: lerp(y1, y2, out(t)), s: Math.min(1, 0.5 + t * 1.1), r: Math.sin(t * Math.PI * 2) * 9 }), 800, { keepFacing: true });
      if (!ok()) return;
      hover(x, y2);
      if (!(await hold(ok, 700))) return;
      gift.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(1.2, .15)', opacity: 0 }], { duration: 320, easing: 'ease-in', fill: 'forwards' });
      if (sheet()) {                                 // (phones: down to where the box was, off the buttons)
        await flyTo({ x, y: floorY() }, { ms: 420, arc: 0, quiet: true });
        if (!ok()) return;
      }
      await sayHello(ok);
    },
    async 'hello-fog'(ok) {                          // breathes on the glass, and writes hello in the fog with his finger
      const c = sky(), word = STUDIO.handwriting(VISIT.back ? 'Hi again!' : 'Hello!'), q = 1.25;
      const k = Math.min(sheet() ? 0.9 : 1.08, (c.right - S * 2.2) / word.w), w = word.w * k, h = 100 * k;
      const top = sheet() ? navBottom() + 18 : Math.max(navBottom() + 14, c.y - h * 0.6), left = clamp(Math.max(c.x - w / 2 - S * 0.3, nameEnd(top, h)), 16, c.right - w - S * 1.2);
      if (!root.classList.contains('ready')) begin(innerWidth + S * 1.6, top - S);
      await flyTo({ x: left + w / 2 - S * 0.2, y: top + h * 0.2, s: q }, { ms: 900, arc: 50 });
      if (!ok()) return;
      setFacing('left');
      setPose('point');
      emote('curiosity', 2400);
      const hand = () => ({ x: me.x + S / 2 - 0.4 * S * q, y: me.y + S / 2 + 0.455 * S * q });
      shout('Knock, knock! ✊', 1100);
      for (let i = 0; i < 3; i++) {                  // is this thing on?
        const p = hand(), ring = prop('ez-knock');
        Object.assign(ring.style, { left: `${p.x.toFixed(0)}px`, top: `${p.y.toFixed(0)}px` });
        ring.animate([{ transform: 'scale(.2)', opacity: 0.9 }, { transform: 'scale(1.6)', opacity: 0 }], { duration: 520, easing: 'ease-out', fill: 'forwards' });
        moveFx([T('none'), T('translateX(-5px) rotate(-4deg)', 0.4), T('none')], { duration: 200 });
        sfx('pop');
        if (!(await hold(ok, i < 2 ? 260 : 520))) return;
      }
      setPose('');
      setMood('surprised', 1300);                    // (a big round mouth)
      shout('Haaaah… 😮‍💨', 1200);
      const fog = prop('ez-fog', `<svg viewBox="0 0 ${word.w} ${word.h}">${word.d.map((d) => `<path d="${d}"/>`).join('')}</svg>`), art = $('svg', fog), pen = strokesOf(art, word.w, word.h);
      Object.assign(fog.style, { left: `${left.toFixed(1)}px`, top: `${top.toFixed(1)}px`, width: `${w.toFixed(1)}px`, height: `${(word.h * k).toFixed(1)}px` });
      fog.style.transformOrigin = `${(me.x + S / 2 - left).toFixed(0)}px ${(me.y + S * 0.85 - top).toFixed(0)}px`;      // (out of his mouth)
      fog.animate([T('scale(.3)'), T('none')], { duration: 1150, easing: 'cubic-bezier(.2, .7, .3, 1)' });
      fade(fog, 1, 900);
      if (!(await hold(ok, 950))) return;
      const at = (u) => { const b = art.getBoundingClientRect(), p = pen.at(u); return { x: b.left + p.x * b.width + 0.4 * S * q - S / 2, y: b.top + p.y * b.height - 0.455 * S * q - S / 2, s: q, r: 0 }; };
      setMood('focused');
      setPose('point');
      await flyTo(() => at(0), { ms: 380, arc: 10, quiet: true });
      if (!ok()) return;
      setFacing('left');
      await flyPath(at, clamp(pen.total * 3.1, 1900, 3600), { keepFacing: true, each: (u) => pen.show(u) });
      if (!ok()) return;
      pen.show(1);
      word.feet.forEach((x, i) => {                  // drops run down from the letters
        const d = prop('ez-drip', '', fog);
        Object.assign(d.style, { left: `${(x * k).toFixed(1)}px`, top: `${(91 * k).toFixed(1)}px`, height: `${rnd(14, 34).toFixed(0)}px` });
        d.animate([T('scaleY(0)'), T('none')], { duration: rnd(1500, 2600), delay: i * 220, easing: 'ease-in', fill: 'backwards' });
      });
      setPose('cheer', 800);
      sfx('tada');
      const room = left + w + S * 2.3 < c.right;      // (he never covers what he wrote)
      await flyTo({ x: room ? left + w + S * 0.8 : c.right - S * 1.25, y: top + h * (room ? 0.5 : 1) + (room ? 0 : S * 0.12), s: 1 }, { ms: 420, arc: 14, quiet: true });
      if (!ok()) return;
      setFacing('left');
      hover(me.x, me.y);
      if (!room) { bubbleAt = 'beside'; atEnd(() => { bubbleAt = ''; }); }
      if (!(await sayHello(ok))) return;
      fade(fog, 0, 700);
      await hold(ok, 300);
    },
    async 'hello-magic'(ok) {                        // a magic hat: HELLO! hops out of it, letter by letter… and so does somebody else
      const c = sky(), A = area(), word = VISIT.back ? 'HI AGAIN!' : 'HELLO!', n = word.length, w = S * 1.55, h = w * 0.84, ground = floorY() + FEET * S, mouth = ground - h * 0.84;
      const hx = clamp(Math.max(c.x - S * 0.6, nameEnd(mouth - S, S) + w / 2), w / 2 + 12, A.r - w / 2 - S * 0.4), px0 = clamp(innerWidth * 0.05, 44, 74), top = Math.max(c.y - S * 1.2, navBottom() + px0);
      const from = nameEnd(top - px0 / 2, px0), px = Math.min((c.right - Math.max(from, 14) - 10) / n, px0), mid = clamp(Math.max(c.x, from + (n * px) / 2), (n * px) / 2 + 12, c.right - (n * px) / 2 - 4);      // (letter size, and the middle of the word)
      if (!(await offStage(1, floorY() - S * 1.6, ok))) return;
      await flyTo({ x: hx + w / 2 + S * 0.28, y: floorY() }, { ms: 900, arc: 60 });
      if (!ok()) return;
      ez.classList.add('standing');
      setFacing('left');
      dust();
      const hat = prop('ez-hat', STUDIO.PROPS.hat), wand = summon('🪄', { at: 'hand' });
      atEnd(() => unsummon(wand));
      Object.assign(hat.style, { left: `${(hx - w / 2).toFixed(1)}px`, top: `${(ground - h).toFixed(1)}px`, width: `${w.toFixed(1)}px` });
      hat.animate([T('scale(0) rotate(-30deg)'), T('scale(1.15) rotate(4deg)', 0.6), T('none')], { duration: 420, easing: 'ease-out' });
      emote('mischief', 1500);
      shout(pick(['Abracadabra! 🪄', 'Hocus pocus! 🪄', 'Alakazam! 🪄']), 1200, 'big');
      if (!(await hold(ok, 850))) return;
      moveFx(MOTIONS.nod[0], { duration: 400 });
      hat.animate([T('none'), T('scale(1.12, .84)', 0.3), T('scale(.94, 1.1)', 0.6), T('none')], { duration: 380 });
      popper(hx, mouth, 16, 260);
      sfx('boost');
      emote('delight', 2400);
      const row = Array.from(word, (ch, i) => {      // up out of the hat and into line, each on its own arc
        if (ch === ' ') return null;
        const el = prop('ez-magic', ch), tx = mid + (i - (n - 1) / 2) * px, dx = hx - tx, dy = mouth - top, turn = rnd(-260, 260), up = rnd(30, 80);
        Object.assign(el.style, { left: `${tx.toFixed(1)}px`, top: `${top.toFixed(1)}px`, color: PAINTS[i % PAINTS.length], fontSize: `${(px * 1.2).toFixed(1)}px` });
        el.animate([0, 0.15, 0.35, 0.55, 0.75, 0.9, 1].map((t) => ({ offset: t, opacity: t ? 1 : 0,
          transform: `translate(${(dx * (1 - t)).toFixed(1)}px, ${(dy * Math.pow(1 - t, 1.7) - Math.sin(t * Math.PI) * up).toFixed(1)}px) rotate(${(turn * (1 - t)).toFixed(0)}deg) scale(${(t < 0.9 ? 0.25 + t : 2.05 - t).toFixed(2)})` })),
        { duration: 820, delay: i * 130, fill: 'backwards' });
        setTimeout(() => { if (ok()) { boop(i); el.animate([T('none'), T('translateY(-12px) scale(1.06)', 0.4), T('none')], { duration: 380, easing: 'ease-out' }); } }, 830 + i * 130);
        return el;
      }).filter(Boolean);
      if (!(await hold(ok, 1250 + n * 130))) return;
      // …and who's that?
      const hole = prop('ez-hole', '<b>🐰</b>'), bunny = $('b', hole), says = prop('ez-mini', 'Hi! 👋');
      Object.assign(hole.style, { left: `${(hx - S * 0.6).toFixed(1)}px`, top: `${(mouth - S * 1.02).toFixed(1)}px`, width: `${(S * 1.2).toFixed(1)}px`, height: `${(S * 1.08).toFixed(1)}px`, fontSize: `${(S * 0.86).toFixed(1)}px` });
      Object.assign(says.style, { left: `${(hx - S * 0.45).toFixed(1)}px`, top: `${(mouth - S * 1.12).toFixed(1)}px` });
      bunny.animate([T('translateY(105%)'), T('translateY(-6%)', 0.7), T('none')], { duration: 420, easing: 'ease-out' });
      says.animate([{ scale: '0' }, { scale: '1.1', offset: 0.6 }, { scale: '1' }], { duration: 320, delay: 420, fill: 'backwards' });
      sfx('boing');
      if (!(await hold(ok, 650))) return;
      unsummon(wand);
      emote('astonishment', 1500);
      shout('Who are YOU?! 😳', 1500);
      if (!(await hold(ok, 1500))) return;
      says.remove();
      bunny.animate([T('none'), T('translateY(110%)')], { duration: 260, easing: 'ease-in', fill: 'forwards' });
      if (!(await sayHello(ok, VISIT.back ? 'Anyway… hi again! 👋' : 'Anyway… hello! 👋'))) return;
      hat.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(0) rotate(40deg)', opacity: 0 }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
      for (const [i, el] of row.entries()) {
        const b = el.getBoundingClientRect();
        popper(b.left + b.width / 2, b.top + b.height / 2, 7, 210);
        boop(i);
        el.remove();
        if (!(await hold(ok, 80))) return;
      }
      await hold(ok, 250);
    },
    async 'hello-drop'(ok) {                         // floats down on a parachute… which then lands on his head
      const A = area(), x = clamp(homeBase().x - S * 1.2, A.l + S, Math.max(A.l + S, A.r - S * 0.8)), y0 = -S * 3.4, y1 = floorY();
      if (root.classList.contains('ready')) await flyTo({ x, y: y0 }, { ms: 640, arc: 0, quiet: true });
      else begin(x, y0);
      if (!ok()) return;
      const chute = prop('ez-chute', STUDIO.PROPS.chute, ez), says = [[0.24, 'Heeey! Up here! 🪂'], [0.62, 'Coming down! 😄']], on = 'translateY(57%) scale(1.02, .92)';
      bubbleAt = 'under';                            // (what he says goes under him: the parachute is over his head)
      atEnd(() => { bubbleAt = ''; });
      setFacing('left');
      emote('glee', 3600);
      setPose('carry');                              // (both hands up, on the strings)
      sfx('whistle');
      await flyPath((t) => { const a = Math.sin(t * Math.PI * 3.4) * (1 - t * 0.6); return { x: x + a * S * 0.75, y: lerp(y0, y1, t), r: -a * 13 }; }, clamp((y1 - y0) * 3.9, 2500, 3900),
        { keepFacing: true, onFoot: true, each: (t) => { if (says.length && t > says[0][0]) shout(says.shift()[1], 1250); } });
      if (!ok()) return;
      land();
      dust(8);
      sfx('thud');
      chute.classList.add('down');
      chute.animate([T('none'), T(on)], { duration: 420, easing: 'ease-in', fill: 'forwards' });      // flump
      bubbleAt = '';
      if (!(await hold(ok, 430))) return;
      setPose('flail');
      shout(pick(['Hey! Who turned off the lights?! 🙈', 'Mmmph! It\'s dark in here! 🙈']), 1600);
      chute.animate([T(on), T('translateY(55%) rotate(-7deg) scale(1.06, .88)'), T('translateY(57%) rotate(6deg) scale(.98, .97)'), T(on)], { duration: 520, iterations: 3 });
      if (!(await hold(ok, 1650))) return;
      setPose('cheer', 900);                         // off with it!
      sfx('swish');
      chute.animate([T(on), { transform: 'translate(-70%, -40%) rotate(-75deg) scale(.7, .5)', opacity: 0 }], { duration: 520, easing: 'ease-out', fill: 'forwards' });
      emote('relief', 900);
      if (!(await hold(ok, 480))) return;
      await sayHello(ok, VISIT.back ? 'Phew! Hi again! 👋' : 'Phew! Hello! 👋');
    },
    async 'hello-slot'(ok) {                         // a hello machine: he pulls the lever, the languages fly by, and it stops on the visitor's own
      const c = sky(), IN = STUDIO.HELLO_IN, lang = String(navigator.language || 'en').toLowerCase(), mine = IN[lang] || IN[lang.split('-')[0]] || IN.en;
      const list = ['👋'].concat(uniq(Object.values(IN)).filter((t) => t !== mine).sort(() => Math.random() - 0.5).slice(0, 16), mine);
      const w = clamp(innerWidth * 0.19, 190, 262), h = Math.round(w * 0.31), top = Math.max(navBottom() + S * 0.67 + 54, c.y - h * 1.05), left = clamp(Math.max(c.x - w / 2 - S * 0.4, nameEnd(top, h * 1.6)), 12, c.right - w - S * 1.75);
      const box = prop('ez-jackpot', `<span class="sign">HELLO-MATIC 3000</span><span class="win"><span class="reel">${list.map((t) => `<b dir="auto">${esc(t)}</b>`).join('')}</span></span><span class="lever"></span>`);
      Object.assign(box.style, { left: `${left.toFixed(1)}px`, top: `${top.toFixed(1)}px`, width: `${w.toFixed(1)}px` });
      box.style.setProperty('--h', h + 'px');
      box.animate([T(`translateY(${(-top - h * 3).toFixed(0)}px) rotate(-6deg)`), T('translateY(0) scale(1.04, .94)', 0.62), T('translateY(-16px) rotate(1deg)', 0.8), T('none')], { duration: 760, easing: 'ease-in' });
      const lever = $('.lever', box), spot = () => { const b = lever.getBoundingClientRect(); return { x: b.left + b.width / 2 - 0.1 * S, y: b.top - 0.955 * S, s: 1 }; };
      if (!root.classList.contains('ready')) begin(innerWidth + S * 1.6, top);
      if (!(await hold(ok, 560))) return;
      sfx('thud');
      await flyTo(spot, { ms: 760, arc: 40 });
      if (!ok()) return;
      setFacing('left');
      setPose('point');
      emote('mischief', 1500);
      shout(pick(['Feeling lucky? 🎰', 'Watch this… 🎰']), 1100);
      if (!(await hold(ok, 800))) return;
      const p = spot(), long = lever.offsetHeight, ms = 2500, turn = (t) => 2.7 * Math.sin(Math.PI * Math.pow(t, 0.75));      // (how far the lever is down, in radians)
      sfx('boing');
      $('.reel', box).animate([T('none'), T(`translateY(${-(list.length - 1) * h}px)`)], { duration: ms, delay: 330, easing: 'cubic-bezier(.3, .35, .12, 1)', fill: 'forwards' });
      for (let i = 0; i < 12; i++) setTimeout(() => { if (ok()) boop(i % 6); }, 330 + ms * (1 - Math.pow(1 - i / 13, 2)) * 0.9);
      await flyPath((t) => ({ x: p.x, y: p.y + (1 - Math.cos(turn(t))) * long, r: 0 }), 1000, { keepFacing: true, each: (t) => { lever.style.transform = `rotateX(${turn(t).toFixed(3)}rad)`; } });
      if (!ok()) return;
      setPose('');
      emote('anticipation', 2200);
      const b = box.getBoundingClientRect();
      lookAt(b.left + b.width / 2, b.top + b.height / 2, 1900);
      if (!(await hold(ok, ms - 560))) return;
      gazeHold = 0;
      box.classList.add('won');
      popper(b.left + b.width / 2, b.top, 48);
      sfx('tada');
      emote('elation', 1800);
      setPose('cheer', 1200);
      shout('JACKPOT! 🎉', 1050, 'big');
      if (!(await hold(ok, 1050))) return;
      const ours = /^(en|fil|tl)/.test(lang) || mine === IN.en;      // (his own languages: nothing to ask)
      if (!(await sayHello(ok, mine === IN.en ? '' : ours ? `${mine} 👋` : `\u2068${mine}\u2069 Did I say that right? 😄`, ours ? 1700 : 2300))) return;
      box.animate([T('none'), T('translateY(-14px) rotate(-3deg)', 0.25), T(`translateY(${(innerHeight - top + 60).toFixed(0)}px) rotate(14deg)`)], { duration: 620, easing: 'ease-in', fill: 'forwards' });
      await hold(ok, 260);
    },
    async 'hello-carpet'(ok) {                       // the red carpet rolls out and the cameras flash… for somebody very important
      const A = area(), x1 = clamp(homeBase().x, A.l, A.r), ground = floorY() + FEET * S, right = x1 + S * 1.25, L = Math.min(S * 6, right - 14), left = right - L;
      if (root.classList.contains('ready')) { await flyTo({ x: x1, y: floorY() }, { ms: 480, arc: 20 }); if (!ok()) return; } else begin(innerWidth + S * 0.5, floorY());
      ez.classList.add('standing');
      const carpet = prop('ez-carpet', '<b></b><i></i>'), band = $('b', carpet), roll = $('i', carpet), shades = prop('ez-shades', SHADES, ezSquash);
      const rolled = T(`translate(${L.toFixed(1)}px, 0) rotate(0deg) scale(1)`), flat = T('translate(0, 6px) rotate(-900deg) scale(.5)'), out = { duration: 950, easing: 'cubic-bezier(.3, .2, .3, 1)', fill: 'both' };
      Object.assign(carpet.style, { left: `${left.toFixed(1)}px`, top: `${(ground - 7).toFixed(1)}px`, width: `${L.toFixed(1)}px` });
      band.animate([T('scaleX(0)'), T('none')], out);
      roll.animate([rolled, flat], out);
      sfx('whistle');
      if (!(await hold(ok, 820))) return;
      setMood('cool');
      setPose('wave');
      const snap = () => {                           // a camera flash somewhere around him (three a second at most, and small)
        const s = prop('ez-snap');
        Object.assign(s.style, { left: `${clamp(me.x + rnd(-2.6, 3.2) * S, 10, innerWidth - 40).toFixed(0)}px`, top: `${(me.y + rnd(-1.1, 0.9) * S).toFixed(0)}px` });
        s.animate([{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1)', opacity: 0.95, offset: 0.25 }, { transform: 'scale(1.25)', opacity: 0 }], { duration: 300, fill: 'forwards' }).onfinish = () => s.remove();
      };
      const press = setInterval(() => { if (ok()) snap(); }, 360);
      atEnd(() => clearInterval(press));
      setTimeout(() => { if (ok()) shout(pick(['No autographs, please! 😎', 'No photos… okay, one photo. 😎', 'Thank you, thank you! 😎']), 1600); }, 350);
      await walkTo(left + S * 0.45, { speed: 150 });
      if (!ok()) return;
      shades.animate([T('none'), T('translateY(-165%) rotate(-7deg)')], { duration: 260, easing: 'ease-out', fill: 'forwards' });      // shades up: wait a minute…
      setPose('');
      emote('starstruck', 1500);
      shout("Wait… it's YOU! 🤩", 1300, 'big');
      if (!(await hold(ok, 1250))) return;
      moveFx(MOTIONS.bow[0], { duration: 900, easing: 'ease-in-out' });
      if (!(await hold(ok, 500))) return;
      clearInterval(press);
      if (!(await sayHello(ok, VISIT.back ? 'Welcome back, superstar! 👋' : 'Hello, superstar! 👋', 1900))) return;
      const back = { duration: 520, easing: 'ease-in', fill: 'forwards' };
      band.animate([T('none'), T('scaleX(0)')], back);
      roll.animate([flat, rolled], back);
      await hold(ok, 520);
    }
  };
  Object.keys(DANCES).forEach((k) => { ANTICS[k] = (ok, asked) => danceAs(k, ok, asked); });
  // Every trick has a kind: broom stunts, dances, memes, on foot, and playing with the page
  const KINDS = {
    broom: ['loop', 'zoom', 'sweep', 'heart', 'spin', 'peekaboo', 'firefly', 'surf', 'sneeze', 'hello', 'barrel-roll', 'figure-eight', 'zigzag', 'dvd',
      'orbit', 'teleport', 'rocket', 'yoyo', 'tornado', 'bounce', 'juggle', 'bubbles'],
    dance: Object.keys(DANCES),
    meme: ['deal-with-it', 'big-brain', 'stonks', 'loading', 'works-on-my-machine', 'error-404', 'sheesh', 'bruh', 'npc', 'vibe-check', 'touch-grass',
      'floor-is-lava', 'speedrun', 'hacker', 'mic-drop', 'let-him-cook', 'caught-4k', 'sus', 'ctrl-z', 'main-character'],
    feet: ['walk', 'run'],
    page: ['spin-name', 'spin-title', 'spin-laptop', 'spin-globe', 'flip-cards', 'bounce-socials', 'page-party', 'prank-name', 'hide-laptop', 'judge-photo',
      'spin-photo', 'poke', 'throw', 'drag', 'take'],
    make: ['paint-photo', 'code', 'doodle'],
    hello: ['hello-flags', 'hello-bonk', 'hello-gift', 'hello-fog', 'hello-magic', 'hello-drop', 'hello-slot', 'hello-carpet']      // (only when somebody arrives, or on request)
  };
  const kindOf = (name) => Object.keys(KINDS).find((k) => KINDS[k].includes(name)) || '';
  // A page trick needs its thing on screen (a surprise never scrolls the page; asked for by name, it does)
  const CAN = {
    'spin-name': () => onScreen(byId('hero-last'), 40) && !!byId('hero-last').dataset.text,
    'spin-title': () => !!visibleTitle(),
    'spin-laptop': () => { const PS = window.PortfolioScene; return current === 'home' && !!(PS && PS.where && PS.where().visible); },
    'spin-globe': () => !!P.sphere && onScreen(byId('skill-sphere'), 60),
    'flip-cards': () => $$(CARDS).some((c) => onScreen(c, 30)),
    'bounce-socials': () => $$('#socials .social').some((s) => onScreen(s, 20)),
    'prank-name': () => [byId('hero-first'), byId('hero-last')].some((e) => onScreen(e, 40) && !!e.dataset.text),
    'hide-laptop': () => { const PS = window.PortfolioScene; return current === 'home' && !!(PS && PS.where && PS.where().visible); },
    'judge-photo': () => onScreen($('.profile-frame'), 60),
    'spin-photo': () => onScreen($('.profile-frame'), 60),
    poke: () => !!randomPoke(),
    throw: () => handyThings('throw').length > 0,
    drag: () => handyThings('drag').length > 0,
    take: () => handyThings('take').length > 0,
    'paint-photo': () => !!STUDIO && picturesOn().length > 0,
    code: () => !!STUDIO && deskVisible(),
    doodle: () => !!STUDIO
  };
  const canDo = (n) => !CAN[n] || CAN[n]();
  // A surprise: a broom stunt most often, then something with the page, a meme, a dance, something he makes, a stroll
  function pickAntic(asked) {
    const w = asked ? [['broom', 0.36], ['meme', 0.24], ['dance', 0.18], ['page', 0.12], ['make', 0.1]]
      : sheet() ? [['broom', 0.4], ['meme', 0.24], ['dance', 0.16], ['page', 0.08], ['make', 0.08], ['feet', 0.04]]
        : [['broom', 0.24], ['page', 0.22], ['meme', 0.18], ['dance', 0.15], ['make', 0.15], ['feet', 0.06]];
    let r = Math.random(), kind = w[0][0];
    for (const [k, p] of w) { if ((r -= p) < 0) { kind = k; break; } }
    const list = KINDS[kind].filter((n) => n !== anticLast && canDo(n));
    return list.length ? pick(list) : pick(KINDS.broom.filter((n) => n !== anticLast));
  }
  const ANTIC_NAMES = Object.keys(ANTICS);
  /** Do a trick (a name from ANTICS, or a surprise). asked: the visitor asked for it (then a dance gets a beat, and a
      page trick may scroll to its thing). Resolves true if he got to finish it. */
  async function playAntic(name, asked, line) {
    if (reduceMotion || touring || press || mode === 'drag' || mode === 'fling') return false;
    if (asleep) wake(true);
    if (staging) stageHide();
    clearPerch();
    hideBubble();
    if (mode === 'play') anticStop();                // (one trick at a time: a new one ends the last)
    rideOff();
    const tok = ++anticTok;
    setMode('play');
    const ok = () => tok === anticTok && mode === 'play';
    if (!ANTICS[name]) name = pickAntic(asked);
    anticLast = name;
    try { await ANTICS[name](ok, !!asked, line); } catch (err) { console.error('[chatbot]', err); }   // (line: what Claude said, for a verdict)
    if (!ok()) return false;                         // stopped: whatever stopped it has taken over
    propsOff();
    beatOff();
    setPose('');
    rest();                                          // back to his corner, or his seat in the open chat
    return true;
  }
  function anticStop() {
    const near = ez.classList.contains('near');
    anticTok++;
    rideOff();
    ez.classList.remove('flying', 'sweeping', 'standing', 'walking', 'running');
    if (firefly) { firefly.remove(); firefly = null; }
    propsOff();
    beatOff();
    if (poseHold) setPose('');
    me.r = 0;
    if (!near) me.s = 1;                             // (out of the laptop's screen, full size again; up against the glass: he shrinks on his way back)
  }
  // Asked for one in the chat: on phones the chat folds away so you can watch
  async function trick(name, line) {
    if (reduceMotion || touring) return;
    if (isOpen()) {
      await wait(sheet() ? 700 : 450);
      if (sheet() && isOpen()) close(false);
    }
    playAntic(name, true, line);
    scheduleAntic(false);
  }
  // By himself: every 20–45 s (phones: 40–70 s), only while the visitor is around and nothing else is going on
  function scheduleAntic(first) {
    clearTimeout(anticTimer);
    if (!flyOn || reduceMotion) return;
    const ms = first ? 20000 + Math.random() * 15000 : sheet() ? 40000 + Math.random() * 30000 : 22000 + Math.random() * 23000;
    anticTimer = setTimeout(anticMaybe, ms);
  }
  function anticMaybe() {
    if (!flyOn || reduceMotion) return;
    const busy = !root.classList.contains('ready') || mode !== 'home' || anim || isOpen() || touring || staging || asleep || press || song || wBusy ||
      document.hidden || root.classList.contains('talking') || document.documentElement.classList.contains('menu-open') || $('#lightbox.open') ||
      Date.now() - lastActive > 40000 || performance.now() - lastScrollAt < 1500;
    if (busy) { anticTimer = setTimeout(anticMaybe, 3000 + Math.random() * 4000); return; }
    playAntic();
    scheduleAntic(false);
  }
  function setFlyAround(on) {
    flyOn = !!on && !reduceMotion;
    try { if (on) localStorage.removeItem(STILL_KEY); else localStorage.setItem(STILL_KEY, '1'); } catch (e) { /* private mode */ }
    if (flyOn) { scheduleAntic(false); scheduleWander(); }
    else {
      clearTimeout(anticTimer);
      clearTimeout(wanderTimer);
      if (mode === 'play') rest();
      else if (mode === 'home' && hang) goHome();    // (out wandering: back to his corner, and he stays there)
    }
  }

  /* ---------- Riding along while the visitor scrolls ----------
     He takes off from his corner and rides down (or up) the side of the page with the scroll: how high he flies
     follows how far down the page you are, like a little scroll bar on a broom. He leans into the scroll and sways,
     leaves sparkles when it's fast, calls out each section as it comes up ("⭐ Skills!"), whoops at a fast fling and
     at the very end, and lands once the scrolling stops (or flies over to explain the section you stopped on).
     Phones: a smaller ride above his corner, and touches go through him to the page meanwhile.
     "Stay still" (and ?still, and less motion) keeps him in his corner. */
  const RIDE_CALL = { about: ['👋', 'friendliness'], skills: ['⭐', 'confidence'], projects: ['🚀', 'excitement'],
    journey: ['🧭', 'happy nostalgia'], credentials: ['🏆', 'pride'], contact: ['💌', 'hope'] };
  let rideBurst = 0, rideBurstAt = 0, rideHelloAt = -1e9, rideFlingAt = -1e9, rideEndAt = -1e9, rideTopAt = -1e9;
  const rideCan = () => flyOn && !reduceMotion && mode === 'home' && !anim && !asleep && !press && !isOpen() && !touring && !staging &&
    root.classList.contains('ready') && !root.classList.contains('talking') && !document.hidden &&
    !document.documentElement.classList.contains('menu-open') && !$('#lightbox.open');
  // From the scroll listener, for the visitor's own scrolling (and the menu's links): dy px down in dt ms
  function rideScroll(dy, dt, now) {
    if (ride) {
      ride.last = now;
      if (dt > 0 && dt < 250) ride.vIn = dy / dt;
      return;
    }
    if (now - rideBurstAt > 450) rideBurst = 0;      // a new burst of scrolling: a little nudge (or one wheel click) isn't a ride yet
    rideBurstAt = now;
    rideBurst += Math.abs(dy);
    if (rideBurst >= (sheet() ? 160 : 150) && rideCan()) rideStart(now);
  }
  function rideStart(now) {
    clearPerch();
    hideBubble();
    const tok = ++anticTok;
    setMode('play');
    root.classList.add('riding');
    ez.classList.add('flying');
    ride = { tok, t0: now, at: now, last: now, vIn: 0, v: 0, sec: current, callAt: now, deep: scrollY > innerHeight, end: false, flings: 0 };
    emote(pick(['glee', 'thrill', 'delight']), 2200);
    setPose('surf');                                 // arms out for balance
    if (now - rideHelloAt > 30000) { rideHelloAt = now; shout(pick(['Wheee! 🧹', "Let's ride! 🧹", 'Hop on! 🧹', 'Here we go! 🧹'])); }
    anim = requestAnimationFrame(rideStep);
  }
  function rideStep(now) {
    anim = 0;
    const r = ride;
    if (!r) return;
    if (r.tok !== anticTok || mode !== 'play') { rideOff(); return; }
    if (now - r.last > (sheet() ? 1500 : 1100)) { rideLand(); return; }      // the scrolling stopped: back down
    const dt = Math.min(64, now - r.at);
    r.at = now;
    if (now - r.last > 120) r.vIn = 0;                                        // no new push: it fades
    r.v += (r.vIn - r.v) * Math.min(1, dt / 160);                            // smoothed speed (px per ms, + is down the page)
    const A = area(), home = homeSpot(), phone = sheet(), t = (now - r.t0) / 1000;
    const side = home.x + S / 2 < innerWidth / 2 ? -1 : 1;                    // the side of the page he lives on
    const max = document.documentElement.scrollHeight - innerHeight;
    const prog = max > 0 ? clamp(scrollY / max, 0, 1) : 0;
    const top = phone ? Math.max(A.t, innerHeight * 0.42) : A.t + S * 0.2, bottom = phone ? Math.min(A.b, home.y) : A.b - S * 0.25;
    const col = side > 0 ? Math.min(A.r, home.x) : Math.max(A.l, home.x);
    const tx = col - side * (S * (phone ? 0.15 : 0.35) + Math.sin(t * 1.9) * S * (phone ? 0.1 : 0.22));
    const ty = lerp(top, bottom, prog) + Math.sin(t * 3.3) * (phone ? 3 : 5);
    const lean = clamp(r.v / 2.2, -1, 1);                                     // nose down while going down the page
    const tr = lean * 20 * (facing === 'left' ? -1 : 1) + Math.sin(t * 2.4) * 4;
    const k = 1 - Math.exp(-dt / 170);
    me.x += (tx - me.x) * k;
    me.y += (ty - me.y) * k;
    me.r += (tr - me.r) * Math.min(1, k * 1.6);
    me.s = 1;
    setFacing(side > 0 ? 'left' : 'right');                                  // into the page
    place();
    if (Math.abs(r.v) > 0.7) trail(now, '');
    if (current !== r.sec) {                                                 // a new section comes up: he calls it out
      r.sec = current;
      const c = RIDE_CALL[current];
      if (c && now - r.callAt > 900) {
        r.callAt = now;
        shout(`${c[0]} ${navLabel(current)}!`, 1300);
        emote(c[1], 2000);
      }
    }
    if (Math.abs(r.v) > 2.5 && now - rideFlingAt > 4000) {                   // a big fling of the wheel or a swipe (not one quick event)
      rideFlingAt = now;
      r.flings++;
      moveFx(MOTIONS.spin[0], { duration: 700, easing: 'ease-in-out' });
      shout(r.flings > 2 ? pick(["I'm getting dizzy! 😵‍💫", 'Too fast! 💫']) : pick(['Whoa! 💨', 'Zoom! 💨', 'Hold on tight! 😆', 'Wheee! 🌀']), 1200);
      emote(r.flings > 2 ? 'dizziness' : 'thrill', 1600);
    }
    if (prog > 0.995 && max > innerHeight * 0.5 && !r.end) {                 // all the way down
      r.end = true;
      if (now - rideEndAt > 30000) {
        rideEndAt = now;
        shout('You made it to the end! 🎉', 1900);
        puff(['🎉', '🎊', '✨'], 5);
        emote('triumph', 2600);
      }
    } else if (prog < 0.98) r.end = false;
    if (prog > 0.25) r.deep = true;
    else if (prog < 0.005 && r.deep) {                                       // and all the way back up
      r.deep = false;
      if (now - rideTopAt > 30000) { rideTopAt = now; shout('Back to the top! 🚀', 1500); emote('glee', 2000); }
    }
    anim = requestAnimationFrame(rideStep);
  }
  function rideOff() {                               // the ride is over (whatever comes next takes him from here)
    if (!ride) return;
    ride = null;
    root.classList.remove('riding');
    ez.classList.remove('flying');
  }
  function rideLand() {
    const r = ride;
    rideOff();
    if (!r || r.tok !== anticTok || mode !== 'play') return;
    setPose('');
    rest();                                          // back to his corner, with a little landing bounce
  }

  /* ---------- Little reactions to the visitor ---------- */
  let lingerTimer = 0, lingerAt = -1e9, shakeDir = 0, shakeTurns = [], shakeAt = -1e9, hiddenAt = 0;
  const nearMe = (x, y) => Math.hypot(x - (me.x + S / 2), y - (me.y + S * 0.7));
  const idleHere = () => mode === 'home' && !anim && !asleep && !isOpen() && !touring && !staging && !press && !root.classList.contains('talking');
  function onPointer(e) {
    const now = performance.now(), mx = ptr ? e.clientX - ptr.x : 0;
    ptr = { x: e.clientX, y: e.clientY, t: now };
    if (!idleHere()) { clearTimeout(lingerTimer); lingerTimer = 0; return; }
    const d = nearMe(e.clientX, e.clientY);
    // the pointer rests near him (not on him) for a moment: he waves
    if (d < 160 && d > S * 0.55) { if (!lingerTimer && now - lingerAt > 60000) lingerTimer = setTimeout(lingerWave, 1200); }
    else { clearTimeout(lingerTimer); lingerTimer = 0; }
    // the pointer is shaken back and forth right next to him: he gets dizzy
    if (d < 240 && Math.abs(mx) > 8) {
      const dir = mx < 0 ? -1 : 1;
      if (dir !== shakeDir) { shakeDir = dir; shakeTurns.push(now); }
      shakeTurns = shakeTurns.filter((t) => now - t < 900);
      if (shakeTurns.length >= 6 && now - shakeAt > 8000) {
        shakeAt = now;
        shakeTurns = [];
        clearTimeout(lingerTimer);
        lingerTimer = 0;
        emote('dizziness', 2600);
        shout(pick(['Stop shaking! 😵‍💫', 'Whoa, whoa! 💫', "I'm getting dizzy! 😵‍💫"]));
      }
    }
  }
  function lingerWave() {
    lingerTimer = 0;
    if (!idleHere() || !ptr || nearMe(ptr.x, ptr.y) > 180) return;
    lingerAt = performance.now();
    emote('friendliness', 2400);
    setPose('wave', 1900);
    shout(pick(['Hi! 👋', 'Hey there! 👋', 'Need anything? 👀', 'Hello! 👋']));
  }
  // Back on this tab after a while: he's glad to see you
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    const away = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = 0;
    if (away < 15000) return;
    activity();
    setTimeout(() => {
      if (asleep) wake(true);
      if (mode !== 'home' || isOpen() || touring || staging) return;
      emote('delight', 2600);
      setPose('wave', 1800);
      const line = pick(["You're back! 👋", 'Welcome back! 😄', 'Oh, hi again! 💚']);
      if (showBubble(line, 3800)) utter(line, true);
    }, 450);
  });
  // Copying something from the page
  document.addEventListener('copy', () => {
    if (!idleHere() || root.contains(document.activeElement)) return;
    emote('playfulness', 1800);
    shout('Good pick! 📋', 1200);
  });
  // Petting: the mouse strokes back and forth over him (no button pressed) and he purrs
  let pet = null, petAt = -1e9;
  ezBtn.addEventListener('pointermove', (e) => {
    if (press || e.pointerType !== 'mouse' || e.buttons || asleep || mode === 'drag' || mode === 'fling' || mode === 'play') return;
    const now = e.timeStamp;
    if (!pet || now - pet.t > 600) pet = { t: now, x: e.clientX, dist: 0, dir: 0, turns: 0 };
    const dx = e.clientX - pet.x;
    pet.x = e.clientX;
    pet.t = now;
    if (Math.abs(dx) < 1) return;
    pet.dist += Math.abs(dx);
    const dir = dx < 0 ? -1 : 1;
    if (dir !== pet.dir) { if (pet.dir) pet.turns++; pet.dir = dir; }
    if (pet.turns < 3 || pet.dist < 160 || now - petAt < 6000) return;
    petAt = now;
    pet = null;
    emote('bliss', 2600);
    puff(['💚', '✨'], 3);
    sfx('purr');
    shout(pick(['Purrr… 🥰', 'Hehe, that’s nice… 🥰', '*happy beeps* 💚']), 1500);
    found('pet');
  });
  // Right-click on him: developers inspect things
  ezBtn.addEventListener('contextmenu', () => {
    shout(`<${BOT_NAME.split(/\s+/)[0]} class="cute robot" /> 🔍`, 2400, 'mono');
    emote('mischief', 1800);
    found('inspect');
  });
  // Double-click an empty spot on the page and he flies over there (and hangs out there a while)
  document.addEventListener('dblclick', (e) => {
    if (!flyOn || reduceMotion || mode !== 'home' || touring || staging || press || root.contains(e.target)) return;
    if (e.target.closest && e.target.closest(BUSY + ', input, textarea, select, [contenteditable], #lightbox')) return;
    if (String(window.getSelection ? getSelection() : '').trim()) return;     // (a double-clicked word is being selected)
    if (asleep) wake(true);
    const A = area(), spot = { x: clamp(e.clientX - S / 2, A.l, A.r), y: clamp(e.clientY - S * 0.7, A.t, A.b) };
    offFloor();                                      // (stops whatever wandering he was doing)
    wanderPauseUntil = Date.now() + 30000;
    shout(pick(['On my way! 🧹', 'Coming! 🧹', 'Over there? 👀']), 1100);
    flyTo(spot, { arc: 30 }).then(() => {
      if (mode !== 'home' || anim) return;
      hang = spot;
      faceIn();
      emote('glee', 1600);
    });
  });
  // The internet comes and goes
  addEventListener('offline', () => { emote('worry', 2400); shout('Uh oh, no internet! 📡', 2000); });
  addEventListener('online', () => { emote('relief', 2000); shout('Back online! 📶', 1600); });
  // Selecting text on the page: he looks at it (and now and then shows a little interest)
  let selTimer = 0, selAt = -1e9;
  document.addEventListener('selectionchange', () => {
    clearTimeout(selTimer);
    selTimer = setTimeout(() => {
      const s = window.getSelection ? getSelection() : null;
      if (!s || s.isCollapsed || !s.rangeCount || root.contains(s.anchorNode)) return;
      const r = s.getRangeAt(0).getBoundingClientRect();
      if (!r.width && !r.height) return;
      lookAt(r.left + r.width / 2, r.top + r.height / 2, 2500);
      const now = performance.now();
      if (idleHere() && now - selAt > 20000 && s.toString().trim().length > 2) { selAt = now; emote('interest', 1800); }
    }, 250);
  });
  // Clicking the big name, or a section title: its letters spin, one after another
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('#hero-first, #hero-last, .section-head h2');
    if (!el || reduceMotion || String(window.getSelection ? getSelection() : '').trim()) return;
    if (!waveLetters(el)) return;
    found('letters');
    if (idleHere()) { lookAt(e.clientX, e.clientY, 1500); emote('glee', 1600); }
  });
  // Four minutes on the page: a little achievement (once a visit)
  const STAY_KEY = 'portfolio-chat-stay';
  setTimeout(function stayed() {
    try { if (sessionStorage.getItem(STAY_KEY) === '1') return; } catch (e) { /* private mode */ }
    if (document.hidden || !idleHere() || Date.now() - lastActive > 30000) { setTimeout(stayed, 15000); return; }
    try { sessionStorage.setItem(STAY_KEY, '1'); } catch (e) { /* private mode */ }
    emote('triumph', 2600);
    puff(['🏆', '✨'], 4);
    shout('🏆 Achievement unlocked: Explorer (4 minutes here!)', 2800);
  }, 240000);

  /* ---------- Naps: 45 s without anything happening (or when asked) ---------- */
  let asleep = false, sleepAsked = false, zzz = 0, lastActive = Date.now();
  function sleep(asked) {
    if (asleep) return;
    setMood('sleepy');
    asleep = true;
    sleepAsked = !!asked;
    ez.classList.add('sleeping');
    hideBubble();
    napOn();
    let n = 0;
    const z = () => { if (++n > 6) clearInterval(zzz); else puff(['z', 'Z'], 2, 'z'); };   // a few z's, then a still (and free) deep sleep
    z();
    zzz = setInterval(z, 3000);
  }
  // He summons a bed to sleep in at night, or a tree to nap under in the day (in his corner, not in his seat in the chat)
  function napOn() {
    if (!asleep || napProp || mode !== 'home' || anim || isOpen() || document.hidden) return;
    const h = new Date().getHours(), night = h >= 19 || h < 6;
    napProp = summon(night ? '🛏️' : '🌳', { at: night ? 'under' : 'behind' });
    if (!napProp) return;
    ez.classList.add(night ? 'in-bed' : 'by-tree');
    if (me.x + S / 2 > innerWidth / 2) napProp.classList.add('west');   // (it reaches toward the middle of the screen, not off it)
  }
  function napOff() {
    if (!napProp) return;
    unsummon(napProp);
    napProp = null;
    ez.classList.remove('in-bed', 'by-tree');
  }
  function wake(force) {
    if (!asleep || (sleepAsked && !force)) return;       // asked to nap: only a click or a message wakes him
    asleep = false;
    clearInterval(zzz);
    napOff();
    ez.classList.remove('sleeping');
    const first = force ? 'surprised' : 'yawn', ms = force ? 700 : 1200;   // woken up: startled; waking up: a big yawn
    setMood(first, ms);
    setTimeout(() => { if (!asleep && moodNow === first) setMood('happy', 1600); }, ms);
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
    if (!asleep && mode === 'home' && !isOpen() && !touring && !staging && !press && !document.hidden && Date.now() - lastActive > 45000) sleep(false);
    else if (asleep) napOn();                        // (asked to sleep on his way home: the bed comes once he's there)
  }, 5000);
  ['keydown', 'pointerdown', 'wheel', 'touchstart'].forEach((t) => addEventListener(t, activity, { passive: true }));

  ezBtn.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse' || asleep || mode === 'docked' || mode === 'play' || moodNow !== 'neutral') return;
    setMood('happy', 1600);
    setPose('wave', 1100);                            // a little wave hello
  });

  // Scrolling: he rides along on his broom (rideScroll); stays with what he's pointing at while perched; explains the
  // section the visitor stops on; a very fast fling makes him dizzy
  let lastSY = scrollY, lastST = performance.now(), dizzyAt = 0;
  const offScreen = (el) => { const r = el.getBoundingClientRect(); return r.bottom < navBottom() || r.top > innerHeight; };
  addEventListener('scroll', () => {
    const now = performance.now(), dy = scrollY - lastSY, dt = now - lastST, ours = now <= autoScrollUntil;
    lastSY = scrollY;
    lastST = now;
    if (!ours) lastScrollAt = now;                  // (no broom tricks while the visitor is scrolling)
    if (greeting && !ours && Math.abs(scrollY - greetY) > 120) greetOff();      // (…and they don't have to wait for his entrance)
    activity();
    if (!ours) rideScroll(dy, dt, now);
    if (stand && mode === 'home' && !anim) followStand();   // standing on something: he rides along on it
    if (perched() && !anim) {                      // ride along with what he's pointing at, until it's scrolled off screen
      if (!ours && offScreen(perchEl)) leavePerch();
      else { Object.assign(me, perchSpot(perchEl)); place(); }
    }
    if (staging && !touring && !ours && stage.dataset.mode === 'show' && stageAnchor) {   // scrolled far from what he showed: he's done
      const r = stageAnchor.getBoundingClientRect();
      if (r.bottom < -innerHeight * 0.6 || r.top > innerHeight * 1.6) stageHide();
    }
    if (!ours) narrateSoon();
    if (mode === 'home' && !asleep && !ours && dt > 0 && dt < 120 && Math.abs(dy) / dt > 3 && now - dizzyAt > 5000) {
      dizzyAt = now;
      setMood('dizzy', 1800);
    }
  }, { passive: true });

  /* ---------- Speech bubble ---------- */
  let bubbleTimer = 0, bubbleIsTip = false;
  function showBubble(text, ms, tip) {
    if (isOpen() || touring || staging || mode === 'docked' || mode === 'drag' || mode === 'fling') return;
    bubbleText.textContent = text;
    bubbleIsTip = !!tip;
    const left = me.x - 18, right = innerWidth - (me.x + S) - 18;
    const onRight = right > left;                                     // talk toward the roomier side
    ez.classList.toggle('bubble-right', onRight);
    ez.classList.toggle('bubble-down', me.y < 150);                  // (below: under his feet)
    ez.style.setProperty('--ez-bubble-max', Math.round(Math.max(150, Math.min(290, onRight ? right : left))) + 'px');
    root.classList.add('talking');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(hideBubble, ms || 7000);
    return true;                                     // (it's out: his voice can go with it)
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
      skills: ['Give the skills globe a spin — drag it! 🌐', 'Curious about any of these? Just ask me!'],
      projects: [p0 ? `Ask me about “${p0.title}” — I'll take you right to it.` : PROJECTS.length ? 'Projects are coming soon — check back! 🚧' : 'Ask me about any project!'],
      journey: [work && work.place ? `Curious about ${work.place.split(' — ')[0]}? Ask me!` : 'Ask me about any step of the journey!'],
      credentials: [`${Tap} the front card to see it full-size. 🔍`],
      contact: [EMAIL ? `I can copy ${FIRST}'s email for you — just ask! 📋` : `Ask me how to reach ${FIRST}!`]
    };
    return tips[id] ? pick(tips[id]) : null;
  }
  function scheduleRoam() { clearTimeout(roamTimer); roamTimer = setTimeout(roam, 35000 + Math.random() * 25000); }
  function roam() {
    if (roamOff || quiet || roams >= 4 || reduceMotion || sheet()) return;
    if (mode !== 'home' || isOpen() || touring || staging || asleep || document.hidden || root.classList.contains('talking') ||
      Date.now() - lastActive > 25000) { scheduleRoam(); return; }
    const el = current === 'home' ? $('.hero .eyebrow') : sectionTitle(current);
    const tip = tipFor(current), r = el && el.getBoundingClientRect();
    if (!tip || !r || r.bottom < 90 || r.top > innerHeight - 120) { scheduleRoam(); return; }
    roams++;
    perch(el, 8000).then(() => { if (mode === 'perched' && showBubble(tip, 7200, true)) utter(tip); });
    scheduleRoam();
  }

  /* ---------- Out and about: he doesn't just sit in his corner ----------
     Every few seconds, while the visitor is around and nothing else is going on, he does one small thing: strolls
     along the bottom of the screen (or runs), hops up onto a heading or a card and walks along it, hovers at one side
     for a while, comes over to see what the pointer is up to, looks around, or fidgets. After a few of those he heads
     back to his corner for a rest. He never stops on top of anything clickable. Phones: short strolls along the bottom
     and a look around, nothing more. Put somewhere by the visitor (dragged), he stays there a couple of minutes.
     "Stay still" (and ?still, and less motion) keeps him in his corner. */
  let wanderTimer = 0, wanderHops = 0, wanderMax = 4, wanderPauseUntil = 0, wBusy = false;
  const typing = () => { const a = document.activeElement; return !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable); };
  const wanderCan = () => flyOn && !reduceMotion && mode === 'home' && !anim && !press && !asleep && !isOpen() && !touring && !staging && !song &&
    root.classList.contains('ready') && !root.classList.contains('talking') && !document.hidden && !typing() &&
    !document.documentElement.classList.contains('menu-open') && !$('#lightbox.open') &&
    Date.now() > wanderPauseUntil && Date.now() - lastActive < 30000 && performance.now() - lastScrollAt > 1500;
  function scheduleWander(ms) {
    clearTimeout(wanderTimer);
    if (!flyOn || reduceMotion) return;
    wanderTimer = setTimeout(wanderTick, ms != null ? ms : sheet() ? rnd(9000, 16000) : rnd(4500, 9000));
  }
  async function wanderTick() {
    if (!flyOn || reduceMotion) return;
    if (!wanderCan()) { scheduleWander(rnd(2500, 5000)); return; }
    wBusy = true;
    let home = false;
    try {
      if (wanderHops >= wanderMax) {                 // out long enough: back to his corner for a rest
        home = true;
        wanderHops = 0;
        wanderMax = 3 + Math.floor(Math.random() * 3);
        await wanderHome();
      } else if (await wanderHop()) wanderHops++;
    } catch (err) { console.error('[chatbot]', err); } finally { wBusy = false; }
    scheduleWander(home ? rnd(14000, 24000) : undefined);
  }
  // One small thing (resolves true if he got to do it)
  async function wanderHop() {
    const tok = wTok, ok = () => tok === wTok && mode === 'home';
    const near = ptr && performance.now() - ptr.t < 4000;
    const w = sheet() ? [['walk', 0.6], ['look', 0.18], ['fidget', 0.22]]
      : [['walk', 0.24], ['run', 0.07], ['stand', 0.21], ['hover', 0.15], ['curious', near ? 0.11 : 0], ['look', 0.08], ['fidget', 0.2]];
    let r = Math.random() * w.reduce((s, k) => s + k[1], 0), kind = w[0][0];
    for (const [k, p] of w) { if ((r -= p) < 0) { kind = k; break; } }
    switch (kind) {
      case 'run': return floorHop(ok, true);
      case 'stand': return (await standHop(ok)) || (ok() && floorHop(ok, false));
      case 'hover': return hoverHop(ok);
      case 'curious': return curiousHop(ok);
      case 'look': return lookAround(ok);
      case 'fidget': return fidget(ok);
      default: return floorHop(ok, false);
    }
  }
  // A stroll (or a run) along the bottom of the screen, to somewhere he won't be in the way
  async function floorHop(ok, run) {
    const A = area(), fy = floorY(), lo = sheet() ? Math.max(A.l, innerWidth * 0.35) : A.l;
    if (A.r - lo < S * 2) return false;
    let x = null;
    for (let i = 0; i < 8 && x == null; i++) {
      const tx = rnd(lo, A.r);
      if (Math.abs(tx - me.x) > S * (run ? 4 : 1.5) && spotFree(tx, fy)) x = tx;
    }
    if (x == null) return false;
    if (!onFloor() && !(await toFloor(ok))) return false;
    if (!run && Math.random() < 0.2) shout(pick(['La la la… 🎵', '*strolls* 🚶', 'Stretching my legs! 🦵']), 1300);
    await walkTo(x, { run });
    if (!ok()) return false;
    hang = { x: me.x, y: fy, floor: true };
    if (run) moveFx(MOTIONS.huff[0], { duration: 650 });
    if (Math.random() < 0.5) setTimeout(() => { if (ok() && !anim) faceIn(); }, 700);
    return true;
  }
  // Up onto a heading or the top of a card, and a little walk along it (it scrolls with the page, and him on it)
  async function standHop(ok) {
    const el = pickSurface();
    if (!el) return false;
    if (!(await landOn(el, rnd(0, Math.max(0, anchorRect(el).width - S)), ok))) return false;
    stand = { el, dx: me.x - anchorRect(el).left };
    hang = { x: me.x, y: me.y };
    if (Math.random() < 0.3) shout(pick(['Nice view from up here! 👀', 'Hi from up here! 👋', 'King of the hill! 👑']), 1400);
    if (!(await hold(ok, rnd(700, 1500)))) return false;
    const r = anchorRect(el), lo = r.left - S * 0.15, hi = r.right - S * 0.85;
    if (hi - lo > S * 1.5) {
      await walkTo(rnd(lo, hi), { y: () => { const p = standSpot(); return p ? p.y : null; } });
      if (!ok()) return false;
      if (stand) stand.dx = me.x - anchorRect(stand.el).left;
    }
    const p = standSpot();
    if (!p) { goHome(); return false; }             // (it scrolled away under him)
    hang = p;
    return true;
  }
  // Over to a spot at one side of the screen, where he hovers for a while on his broom
  async function hoverHop(ok) {
    const A = area(), wd = A.r - A.l;
    let spot = null;
    for (let i = 0; i < 10 && !spot; i++) {
      const x = Math.random() < 0.5 ? rnd(A.r - wd * 0.22, A.r) : rnd(A.l, A.l + wd * 0.22), y = rnd(A.t + S * 0.3, A.b - S * 0.4);
      if (Math.hypot(x - me.x, y - me.y) > S * 2 && spotFree(x, y)) spot = { x, y };
    }
    if (!spot) return false;
    await flyTo(spot, { arc: 30 });
    if (!ok()) return false;
    hang = spot;
    faceIn();
    if (Math.random() < 0.3) emote(pick(['contentment', 'whimsy', 'curiosity']), 2200);
    return true;
  }
  // He comes over to see what the pointer is up to (beside it, never on it) and has a look
  async function curiousHop(ok) {
    if (!ptr || performance.now() - ptr.t > 4000) return false;
    const A = area(), p = { x: ptr.x, y: ptr.y }, side = p.x > innerWidth / 2 ? -1 : 1;
    const spot = { x: clamp(p.x - S / 2 + side * S * 1.5, A.l, A.r), y: clamp(p.y - S * 0.8, A.t, A.b) };
    if (Math.hypot(spot.x - me.x, spot.y - me.y) < S || !spotFree(spot.x, spot.y)) return false;
    await flyTo(spot, { arc: 30 });
    if (!ok()) return false;
    hang = spot;
    setFacing(me.x + S / 2 < p.x ? 'right' : 'left');
    lookAt(p.x, p.y, 1600);
    emote(pick(['curiosity', 'interest', 'intrigue']), 2400);
    if (Math.random() < 0.35) shout(pick(['Ooh, what’s this? 👀', 'Whatcha doing? 👀', 'Hmm? 👀']), 1300);
    return hold(ok, 1800);
  }
  // A look to one side, then the other
  async function lookAround(ok) {
    const y = me.y + S * 0.4, first = Math.random() < 0.5 ? 'left' : 'right';
    emote(pick(['curiosity', 'interest']), 2200);
    for (const side of [first, first === 'left' ? 'right' : 'left']) {
      setFacing(side);
      lookAt(side === 'left' ? 0 : innerWidth, y, 900);
      if (!(await hold(ok, 900))) { gazeHold = 0; return false; }
    }
    gazeHold = 0;
    if (!hang && mode === 'home') faceIn();
    return true;
  }
  /* A little something on the spot, never the same twice in a row: he whistles, stretches, hops, taps his foot, waves… or has
     a coffee, writes a bit of code on his mini laptop, blows soap bubbles, juggles, or nods along to a tune in his head */
  const FIDGETS = {
    whistle: () => { emote('innocence', 2600); },
    stretch: () => { emote('contentment', 2200); moveFx(MOTIONS.breathe[0], { duration: 1800, easing: 'ease-in-out' }); },
    hops: (ok) => { moveFx(MOTIONS.hop[0], { duration: 460 }); setTimeout(() => { if (ok()) moveFx(MOTIONS.hop[0], { duration: 460 }); }, 520); },
    tap: () => { emote('patience', 2000); moveFx(MOTIONS.tap[0], { duration: 900 }); },
    wave: () => { emote('friendliness', 2000); setPose('wave', 1500); },
    async coffee(ok) {
      summonFor('☕', 3900);
      emote('contentment', 1500);
      for (let i = 0; i < 2; i++) {                  // sip… sip…
        if (!(await hold(ok, 700))) return;
        moveFx([T('none'), T('translateY(-2px) rotate(-7deg)', 0.3), T('translateY(-2px) rotate(-7deg)', 0.7), T('none')], { duration: 900, easing: 'ease-in-out' });
      }
      if (!(await hold(ok, 1000))) return;
      emote('energy', 1800);
      moveFx(MOTIONS.shiver[0], { duration: 520 });
      if (Math.random() < 0.5) shout(pick(['Ahh… ☕', 'Coffee: loaded! ☕', 'That hits the spot! ☕']), 1300);
    },
    async code(ok) {
      holdTool('laptop');
      setPose('type');
      setMood('focused', 4200);
      for (let i = 0; i < 4; i++) { puff([pick(['{ }', '</>', ';', '( )', '=>', '0101'])], 1, 'code'); if (!(await hold(ok, 850))) return; }
      holdTool('');
      setPose('cheer', 900);
      emote('pride', 1800);
      if (Math.random() < 0.5) shout(pick(['Bug fixed! 🐛✅', 'Deployed! 🚀', '0 errors! ✨']), 1300);
    },
    async bubbles(ok) {
      emote('whimsy', 3600);
      for (let i = 0; i < 4; i++) {
        moveFx([T('none'), T('scale(1.07)', 0.35), T('scale(.97)', 0.65), T('none')], { duration: 620, easing: 'ease-in-out' });
        puff(['', '', ''], 3, 'soap');
        if (!(await hold(ok, 760))) return;
      }
    },
    async juggle(ok) {
      const balls = summon('●', { at: 'juggle', ms: 4300 });
      if (balls) balls.innerHTML = '<i><b></b></i>'.repeat(3);
      emote('concentration', 2400);
      setPose('juggle');
      for (let t = 0; t < 4100; t += 300) { lookAt(me.x + S * (0.5 + Math.sin(t / 190) * 0.3), me.y - S * 0.5, 400); if (!(await hold(ok, 300))) { unsummon(balls); return; } }
      gazeHold = 0;
      setPose('cheer', 900);
      emote('pride', 1800);
      if (Math.random() < 0.5) shout(pick(['Ta-da! 🤹', 'Did you see that? 🤹', 'Circus, here I come! 🎪']), 1300);
    },
    async tune(ok) {
      emote('happiness', 3400);
      for (let i = 0; i < 4; i++) {
        moveFx([T('none'), T(`rotate(${i % 2 ? 8 : -8}deg) translateY(3px)`, 0.45), T('none')], { duration: 620, easing: 'ease-in-out' });
        puff([i % 2 ? '🎶' : '🎵'], 1);
        if (!(await hold(ok, 640))) return;
      }
    }
  };
  let fidgetLast = '';
  async function fidget(ok) {
    fidgetLast = pick(Object.keys(FIDGETS).filter((n) => n !== fidgetLast));
    await FIDGETS[fidgetLast](ok);
    return hold(ok, 2000);
  }
  // Back to his corner: on foot if he's down on the floor, else on his broom
  async function wanderHome() {
    if (!hang) return;
    const tok = wTok, ok = () => tok === wTok && mode === 'home', h = homeBase();
    if (hang.floor && onFloor() && Math.abs(h.y - floorY()) < 3) {
      await walkTo(h.x);
      if (!ok()) return;
      offFloor();                                    // (back on his broom)
      place();
      land();
      faceIn();
      return;
    }
    await goHome();
  }

  function onResize() {
    measure();
    if (mode === 'docked') redock();
    else if (perched() && !anim) { Object.assign(me, perchSpot(perchEl)); place(); }   // (phones resize as their address bar slides)
    else if (mode === 'home' && !anim) { if (stand) followStand(); else { Object.assign(me, homeSpot()); place(); } }
    else if (mode === 'peek' && !anim) { me.x = innerWidth - S * 0.42; me.y = clampY(innerHeight * 0.55); place(); }
    sayW = 0;                                           // the bubble's width follows the screen's
    if (sayOn) sayPlace(true);
  }
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => redock()).observe(panel);  // his seat moves when the panel changes size
    new ResizeObserver(() => { sayW = 0; if (sayOn) sayPlace(false); }).observe(stageCard);   // new words, chips going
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
      case 'moods': playReel(); break;
      case 'sleep': sleep(true); break;
      case 'wake': wake(true); break;
      case 'home': homeAt = null; if (mode === 'docked') wave(); else await goHome(); break;
      case 'peek': await peek(); break;
      case 'trick': artWant = a.want || null; trick(a.name, a.line); break;    // (not awaited: the chat carries on while he flies)
      case 'poke': pokeWant = { fx: a.fx, thing: a.thing }; trick('poke'); break;
      case 'summon': summonFor(a.char, a.ms); break;
      case 'puff': puff(a.chars || ['✨'], a.n || 2); break;
      case 'sing': sing(a.def || a.song); break;              // (not awaited either: a song takes a while)
      case 'still': setFlyAround(false); break;
      case 'fly-on': setFlyAround(true); trick(); break;
      case 'hue': if (a.hue) holdHue(a.hue); else releaseHue(); break;
      case 'party': partyTime(); dance(); if (!a.quiet) found('party'); break;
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
  const clearChips = () => { $$('.chat-chips', log).forEach((c) => c.remove()); stageChips.textContent = ''; };
  function chipGroup(list) {
    list = (list || []).filter(Boolean).slice(0, 6);
    if (!list.length) return null;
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
        if (c.download) el.setAttribute('download', '');                  // a Word résumé: no empty tab
        else if (/^https?:/i.test(c.href) || /\.(pdf|png|jpe?g|webp|gif|avif|svg)$/i.test(c.href)) { el.target = '_blank'; el.rel = 'noopener'; el.classList.add('ext'); }
      } else {
        el = document.createElement('button');
        el.type = 'button';
        el.addEventListener('click', () => onChip(c));
      }
      el.classList.add('chat-chip');
      el.textContent = c.label;
      wrap.appendChild(el);
    });
    return wrap;
  }
  function addChips(list) {
    const wrap = chipGroup(list);
    if (!wrap) return;
    log.appendChild(wrap);
    scrollLog();
  }
  // All his faces in a little grid: tap one and he makes it
  function addGallery() {
    const wrap = document.createElement('div');
    wrap.className = 'chat-faces';
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', `${BOT_NAME}'s faces`);
    MOODS.forEach((m) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chat-face';
      b.title = FACE_FEEL[m] || 'just me';
      b.setAttribute('aria-label', FACE_FEEL[m] || 'just me');
      b.innerHTML = face(m);
      b.addEventListener('click', () => setMood(m, 4000));
      wrap.appendChild(b);
    });
    log.appendChild(wrap);
    scrollLog();
  }

  /* A message for the owner, written right here in the chat. One box at a time; an unsent draft is kept (Cancel or
     asking again brings it back). What's typed in the box goes to the Worker's Inbox (and from there to the owner's
     Gmail, if that's turned on), never to Claude. The box speaks English unless the visitor is writing in Filipino. */
  const MSG_UI = {
    en: { title: `Message for ${FIRST}`, ph: 'Write your message…', from: 'Your name or email (optional)', fromPh: 'Your name or email (optional)',
      note: `Add your email if you'd like a reply. Only ${FIRST} reads this, so please don't include passwords or other private info.`, cancel: 'Cancel', send: 'Send', sending: 'Sending…',
      sent: `Sent to ${FIRST}`, fromLine: 'From', empty: 'Write your message first. ✍️', or: 'or', mail: 'email it instead', mailAlt: 'Or email it instead.',
      clean: 'Please keep it family-friendly. 🙈', secret: 'That looks like a password or a key: please take it out before sending. 🔒' },
    fil: { title: `Mensahe para kay ${FIRST}`, ph: 'Isulat dito ang mensahe mo…', from: 'Pangalan o email mo (opsyonal)', fromPh: 'Pangalan o email mo (opsyonal)',
      note: `Ilagay ang email mo kung gusto mong masagot. Si ${FIRST} lang ang makakabasa nito, kaya huwag maglagay ng password o pribadong impormasyon.`, cancel: 'Huwag na', send: 'Ipadala', sending: 'Ipinapadala…',
      sent: `Naipadala kay ${FIRST}`, fromLine: 'Mula kay', empty: 'Sumulat ka muna ng mensahe. ✍️', or: 'o kaya', mail: 'i-email na lang', mailAlt: 'O kaya, i-email na lang.',
      clean: 'Pang-pamilya lang po ang mga mensahe dito. 🙈', secret: 'Mukhang may password o susi diyan: pakitanggal muna bago ipadala. 🔒' }
  };
  let draft = '', composeN = 0;
  function addComposer(prefill) {
    const old = $('.chat-compose:not(.sent)', log);
    if (old) { draft = $('textarea', old).value; old.remove(); }
    const lang = filAsked ? 'fil' : 'en', T = MSG_UI[lang], id = 'chat-msg-' + (++composeN);
    const box = document.createElement('form');
    box.className = 'chat-compose';
    box.noValidate = true;
    box.dataset.lang = lang;
    box.setAttribute('aria-label', T.title);
    box.innerHTML = `<label class="chat-compose-title" for="${id}-text"><span aria-hidden="true">✉️</span> ${esc(T.title)}</label>` +
      `<textarea id="${id}-text" rows="4" maxlength="${MSG_MAX}" placeholder="${esc(T.ph)}" aria-describedby="${id}-note"></textarea>` +
      `<span class="chat-compose-count" aria-hidden="true"></span>` +
      `<label class="chat-sr" for="${id}-from">${esc(T.from)}</label>` +
      `<input class="chat-compose-from" id="${id}-from" type="text" maxlength="120" autocomplete="email" spellcheck="false" placeholder="${esc(T.fromPh)}">` +
      `<div class="chat-hp" aria-hidden="true" inert><input type="text" name="ez-website" tabindex="-1" autocomplete="off"></div>` +
      `<p class="chat-compose-note" id="${id}-note">${esc(T.note)}</p>` +
      '<p class="chat-compose-err" role="alert" hidden></p>' +
      `<div class="chat-compose-row"><button type="button" class="chat-compose-cancel">${esc(T.cancel)}</button>` +
      `<button type="submit" class="chat-compose-send">${esc(T.send)} <span aria-hidden="true">➤</span></button></div>`;
    const ta = $('textarea', box), count = $('.chat-compose-count', box);
    const recount = () => { count.textContent = `${ta.value.length}/${MSG_MAX}`; count.classList.toggle('near', ta.value.length > MSG_MAX - 100); };
    ta.value = (prefill || draft || '').slice(0, MSG_MAX);
    recount();
    ta.addEventListener('input', () => { recount(); msgErr(box, ''); });
    ta.addEventListener('keydown', (e) => {                    // Ctrl/⌘ + Enter sends (Enter alone is a new line)
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendMessage(box); }
    });
    box.addEventListener('submit', (e) => { e.preventDefault(); sendMessage(box); });
    $('.chat-compose-cancel', box).addEventListener('click', () => {
      draft = ta.value;
      box.remove();
      const kept = draft.trim();
      botSay(R(lang === 'fil' ? (kept ? 'Sige! Itinabi ko ang naisulat mo, kung sakaling magbago ang isip mo. ✉️' : 'Sige, sa susunod na lang! 👋')
        : kept ? "No problem! I kept what you wrote, in case you change your mind. ✉️" : 'No problem! Maybe later. 👋',
      [sayChip(kept ? '✉️ Back to my message' : `✉️ Message ${FIRST}`, `Send ${FIRST} a message`), CHIP.projects, CHIP.contact], [], 'contentment'));
    });
    log.appendChild(box);
    scrollLog();
    // (phones: no keyboard popping up uninvited; they tap the box)
    if (!isTouch) setTimeout(() => { if (box.isConnected && isOpen()) { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); } }, 120);
  }
  function msgErr(box, html) {
    const p = $('.chat-compose-err', box);
    if (!p) return;
    p.innerHTML = html;
    p.hidden = !html;
  }
  async function sendMessage(box) {
    if (box.classList.contains('busy') || box.classList.contains('sent')) return;
    const T = MSG_UI[box.dataset.lang] || MSG_UI.en, fil = box.dataset.lang === 'fil';
    const ta = $('textarea', box), text = ta.value.trim(), from = $('.chat-compose-from', box).value.trim().replace(/\s+/g, ' ');
    if (text.length < 2) { msgErr(box, esc(T.empty)); ta.focus(); return; }
    if (explicitText(text) || explicitText(from)) { msgErr(box, esc(T.clean)); ta.focus(); return; }
    if (hasSecret(text) || hasSecret(from)) { msgErr(box, esc(T.secret)); ta.focus(); return; }   // (it never leaves the device)
    msgErr(box, '');
    const controls = $$('textarea, input, button', box), sendBtn = $('.chat-compose-send', box);
    box.classList.add('busy');
    box.setAttribute('aria-busy', 'true');
    controls.forEach((el) => { el.disabled = true; });
    sendBtn.textContent = T.sending;
    let status = 0;
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      if (navigator.onLine === false) throw new Error('offline');
      const res = await fetch(MSG_URL, {
        method: 'POST', credentials: 'omit', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, from, hp: $('.chat-hp input', box).value, lang: box.dataset.lang, page: current })
      });
      const j = await res.json().catch(() => null);
      status = res.ok ? (j && j.ok === true ? 200 : 502) : res.status;
    } catch (e) {
      status = 0;                                    // offline, blocked or timed out
    } finally {
      clearTimeout(timer);
    }
    box.classList.remove('busy');
    box.removeAttribute('aria-busy');
    if (status === 200) { messageSent(box, text, from); return; }
    controls.forEach((el) => { el.disabled = false; });
    sendBtn.innerHTML = `${esc(T.send)} <span aria-hidden="true">➤</span>`;
    const why = status === 429 ? (fil ? 'Ang dami nang mensahe! Maghintay ng isang minuto, tapos subukan ulit. ⏳' : "That's a lot of messages in a row! Wait a minute, then try again. ⏳")
      : status === 413 ? (fil ? `Medyo mahaba: hanggang ${MSG_MAX} na letra lang.` : `That's a bit long: please keep it under ${MSG_MAX} characters.`)
        : status === 422 ? T.clean
        : status === 503 ? (fil ? 'Hindi muna tumatanggap ng mensahe ngayon. 📪' : "The inbox isn't taking messages right now. 📪")
          : fil ? 'Hindi ko ito naipadala (walang internet?). Nandito pa ang mensahe mo: subukan ulit' : "I couldn't send it (no connection?). Your message is still here: try again";
    const mail = EMAIL ? `mailto:${EMAIL}?subject=${encodeURIComponent(fil ? 'Mensahe mula sa portfolio mo' : 'A message from your portfolio')}&body=${encodeURIComponent(text)}` : '';
    const link = (label) => `<a href="${esc(mail)}">${esc(label)}</a>`;
    msgErr(box, esc(why) + (!mail || status === 422 ? (status ? '' : '.') : status ? ` ${link(T.mailAlt)}` : `, ${esc(T.or)} ${link(T.mail)}.`));
    setMood(status === 429 ? 'patience' : 'awkwardness', 3000);
  }
  function messageSent(box, text, from) {
    const fil = box.dataset.lang === 'fil', T = MSG_UI[box.dataset.lang] || MSG_UI.en;
    const email = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(from);
    draft = '';
    box.className = 'chat-compose sent';
    box.setAttribute('aria-label', T.sent);
    box.innerHTML = `<p class="chat-compose-title"><span aria-hidden="true">✓</span> ${esc(T.sent)}</p><p class="chat-compose-sent">${esc(text)}</p>` +
      (from ? `<p class="chat-compose-by">${esc(T.fromLine)}: ${esc(from)}</p>` : '');
    track('feature', 'message-sent');
    // (what was written, and who by, stays out of his reply: replies are part of what Claude reads later)
    const said = fil
      ? `Naipadala na! 💌 Mababasa ito ni ${FIRST} sa lalong madaling panahon` + (email ? ', at puwede kang sagutin sa email na iniwan mo.'
        : from ? '.' : '. Wala kang iniwang email kaya hindi ka masasagot, pero siguradong mapapangiti si ' + FIRST + '!')
      : `Delivered! 💌 ${FIRST} will read it soon` + (email ? ', and can reply to the email you left.'
        : from ? '.' : `. You didn't leave an email, so there's no way to reply, but it'll still make ${FIRST}'s day!`);
    botSay(R(said, [sayChip('✉️ Send another', `Send ${FIRST} a message`), CHIP.projects, CHIP.skills], [EZ('summon', { char: '📮', ms: 2800 }), EZ('love')], 'delight'));
    if (!isTouch && isOpen()) input.focus({ preventScroll: true });
  }

  /* ---------- Claude brain: typed questions go through your own Worker (ai-proxy/worker.js) ---------- */
  let aiFails = 0, aiNoted = false, briefText = '';
  const aiReady = () => AI_ON && aiFails < 2 && navigator.onLine !== false;   // (offline: the built-in brain, at once)               // two failures in a row: built-in brain for the rest of the visit
  const talk = [];                                          // the conversation so far, as Claude sees it
  const plain = (s) => String(s || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1');
  function note(role, text) {
    if (!AI_ON || !text) return;
    talk.push({ role, content: clip(plain(text), role === 'user' ? 600 : 1000) });
    if (talk.length > 14) talk.splice(0, talk.length - 14);
  }
  // What the page says about you, in a compact form Claude answers from (all of it is public on the site anyway)
  function brief() {
    if (briefText) return briefText;
    const L = [];
    L.push(`OWNER: ${FULL} (first name: ${FIRST}). Role: ${ROLES.join(', ') || ROLE}.${LOCATION ? ` Based in ${LOCATION}.` : ''}${C.status ? ` Status: ${C.status}.` : ''}`);
    if (C.tagline) L.push(`TAGLINE: ${C.tagline}`);
    (C.about || []).forEach((p) => L.push(`ABOUT: ${p}`));
    Object.keys(INFO).forEach((k) => L.push(`${k.toUpperCase()}: ${INFO[k]}`));
    if (STATS.length) L.push('STATS: ' + STATS.map(statText).join('; '));
    groupMap().forEach((list, g) => L.push(`SKILLS (${g}): ${list.map((s) => s.name).join(', ')}`));
    L.push('HOW TO TALK ABOUT THE SKILLS: like a friend would, by what each one is good for. Never call one the strongest, best, top, main, core or favourite, never rate or compare them, ' +
      "and don't announce that you can't or that they are equal either. Asked which one is the best: \"Depends what you need!\", then one or two of them with what they're good for (\"For a website, …\"), " +
      'then ask what they\'re planning. In a summary the line is "• Skills: …", not "Top skills". The star on every tile is only decoration (say so only if they ask).');
    PROJECTS.forEach((p, i) => {
      if (p && p.title) L.push(`PROJECT ${i + 1}: ${p.title} — ${p.description || ''}${(p.tags || []).length ? ` [${p.tags.join(', ')}]` : ''}${p.link && p.link.charAt(0) !== '#' ? ` (${p.link})` : ''}`);
    });
    TIMELINE.forEach((t, i) => {
      if (t && t.title) L.push(`JOURNEY ${i + 1} (${t.type === 'work' ? 'work' : 'education'}): ${t.title}${t.place ? ', ' + t.place : ''}${t.year ? ', ' + t.year : ''}${t.description ? ' — ' + t.description : ''}`);
    });
    const n = credCounts(), titles = credItems('all').map((c) => c && (c.title || c.name)).filter(Boolean);
    L.push(`CREDENTIALS: ${plural(n.certificates, 'certificate')}, ${plural(n.diplomas, 'diploma')}${titles.length ? ' — ' + titles.join('; ') : ''}`);
    if (EMAIL) L.push(`EMAIL: ${EMAIL}`);
    if (PHONE) L.push(`PHONE: ${PHONE_SHOWN}`);
    SOCIALS.forEach((s) => L.push(`${platformName(s).toUpperCase()}: ${s.url || s.copy}`));
    const cv = cvInfo();
    if (cv) L.push(`RESUME: ${cv.href} (the Résumé button at the top of the page opens it; asking you for it opens it too)`);
    (BOT.faq || []).forEach((f) => { if (f && f.answer) L.push(`FAQ: ${[].concat(f.ask || []).join(' / ')} → ${f.answer}`); });
    L.push('THIS SITE: built with Three.js, custom GLSL shaders and plain JavaScript (no frameworks). The misty valley, waterfall, fireflies and floating laptop are generated in code; the skills globe places the skills on a Fibonacci sphere.');
    L.push('PAGE SECTIONS, top to bottom: ' + SECTIONS.map((id) => `${id} ("${headingOf(id)}")`).join(', '));
    briefText = L.join('\n').slice(0, 12000);
    return briefText;
  }
  async function callAI() {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, Number(AI.timeout) || 20000);
    try {
      const res = await fetch(String(AI.endpoint).trim(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: talk.slice(-14), profile: brief(), page: { section: current, seen: Array.from(viewed).slice(0, 12) } }),
        credentials: 'omit',
        signal: ctrl ? ctrl.signal : undefined
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const r = fromAI(await res.json());
      if (!r) throw new Error('unexpected reply');
      aiFails = 0;
      return r;
    } catch (err) {
      aiFails++;
      console.warn('[chatbot] Claude unavailable, the built-in brain answers instead:', err && err.message);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  const GAMES = { rps: () => startRps(), guess: () => startGuess(), trivia: () => startTrivia(), '8ball': () => start8Ball(), coin: () => hCoin(), dice: () => hDice('') };
  const TRICKS = { dance: [EZ('dance')], flip: [EZ('flip')], jump: [EZ('jump')], wave: [EZ('wave')], giggle: [EZ('giggle')], love: [EZ('love')],
    sleep: [EZ('sleep')], hide: [{ do: 'close' }, EZ('peek')], 'spin-laptop': [{ do: 'laptop' }], 'spin-globe': [{ do: 'section', id: 'skills' }, { do: 'globe' }] };
  Object.keys(TRICK_LINES).forEach((k) => { TRICKS[k] = [EZ('trick', { name: k })]; });    // broom tricks: loop, zoom, sweep, heart…
  TRICKS.party = [EZ('party')];
  // The visitor's last message, read the way understand() reads it
  const lastAsked = () => { const u = talk.slice().reverse().find((m) => m.role === 'user'); return u ? normalize(fromFilipino(u.content)) : ''; };
  // Claude's answer { reply, emotion, action, target, followUp, chips, song } → one of our replies
  function fromAI(d) {
    if (!d || typeof d.reply !== 'string' || !d.reply.trim()) return null;
    const word = String(d.emotion || '').toLowerCase();
    const mood = EMOTIONS[word] || FACES[word] ? word : 'happiness';
    const target = d.target == null ? '' : String(d.target).trim();
    const game = d.action === 'game' && GAMES[target.toLowerCase()];
    if (game) return Object.assign(game(), { why: 'ai' });     // games run here (they keep score), so start the real one
    const chips = (Array.isArray(d.chips) ? d.chips : []).filter((c) => typeof c === 'string' && c.trim()).slice(0, 3)
      .map((c) => ({ label: clip(c, 40), say: clip(c, 200), ai: true }));
    if (d.action === 'message' && !MSG_ON) return Object.assign(hMessage(''), { why: 'ai', topic: 'ai-message' });   // (messages turned off: the email)
    const own = d.action === 'sing' ? songDef(d.song) : null;    // a song Claude wrote for this visitor
    if (d.action === 'sing' && !own) {               // none came back (an older Worker, or lines that didn't pass): if a song about
      const asked = lastAsked();                     // something was asked for, he writes it here instead
      if (asked && songAsk(asked)) return Object.assign(hSingFor(asked), { why: 'ai', topic: 'ai-sing' });
    }
    const r = R(clip(d.reply.trim(), 1200), chips, own ? [EZ('sing', { def: own })] : aiActions(d.action, target), mood);
    // judging the photo: his verdict over his head is what Claude said (a copy: the trick actions are shared)
    r.actions = r.actions.map((a) => (a.do === 'ez' && a.act === 'trick' && a.name === 'judge-photo' ? Object.assign({}, a, { line: clip(plain(d.reply.trim()), 110) }) : a));
    r.lang = langCode(d.lang);                       // the language he answered in: his voice reads it in that language
    r.why = 'ai';
    r.topic = 'ai-' + (d.action && d.action !== 'none' ? d.action + (d.action === 'go' && target ? '-' + target : '') : 'chat');
    if (d.action === 'resume' && cvInfo() && !cvInfo().inViewer) r.chips.unshift(resumeChip());   // (phones: opened by a tap)
    if (typeof d.followUp === 'string' && d.followUp.trim()) r.ask = { text: clip(d.followUp.trim(), 240), yes: null };
    if (r.actions.some((a) => a.do === 'ez' && (a.act === 'trick' || a.act === 'sing'))) r.staged = true;   // (the show is the answer)
    ctx.last = { kind: 'ai' };
    return r;
  }
  // "doodle cat", "paint-photo neon crown", "code gravity": a thing to make, and how. The visitor's own words win, when they said how
  function artActions(k) {
    const [name, ...how] = k.split(/[\s:,/]+/), own = artAsk(lastAsked()), one = (list) => how.find((w) => (list || []).includes(w)), S0 = STUDIO || {};
    const want = own && own.name === name ? own.want : name === 'doodle' ? { air: how[0] } : name === 'code' ? { prog: how[0] }
      : { style: one(S0.STYLES), doodle: one(S0.DOODLES), what: one(['diploma']) };
    return [EZ('trick', { name, want })];
  }
  function aiActions(action, target) {
    const k = target.toLowerCase(), num = /^\d+$/.test(k) ? Number(k) - 1 : -1;
    const find = (list, prop) => {
      const name = (x) => String((x && x[prop]) || '').toLowerCase();
      if (num >= 0 && name(list[num])) return num;
      const i = list.findIndex((x) => name(x) && name(x) === k);
      return i >= 0 || !k ? i : list.findIndex((x) => name(x) && (name(x).includes(k) || k.includes(name(x))));
    };
    switch (action) {
      case 'go': return SECTIONS.includes(k) ? [{ do: 'section', id: k }] : [];
      case 'contact': return [{ do: 'section', id: 'contact' }];
      case 'project': { const i = find(PROJECTS, 'title'); return [i >= 0 ? { do: 'project', index: i } : { do: 'section', id: 'projects' }]; }
      case 'timeline': { const i = find(TIMELINE, 'title'); return [i >= 0 ? { do: 'timeline', index: i } : { do: 'section', id: 'journey' }]; }
      case 'skill': { const i = find(SKILLS, 'name'); return [i >= 0 ? { do: 'skill', name: SKILLS[i].name } : { do: 'section', id: 'skills' }]; }
      case 'credentials': {
        const filter = /diploma/.test(k) ? 'diplomas' : /certif/.test(k) ? 'certificates' : 'all';
        const list = credItems('all');
        const i = filter === 'all' && k.length > 3 ? list.findIndex((c) => c && String(c.title || '').toLowerCase().includes(k)) : -1;
        return [{ do: 'cred', filter, open: i }];
      }
      case 'tour': return [{ do: 'tour' }];
      case 'copy_email': return EMAIL ? [{ do: 'copy', text: EMAIL, what: 'email address' }] : [];
      case 'resume': { const cv = cvInfo(); return cv && cv.inViewer ? [{ do: 'resume' }] : []; }
      case 'listen': return canTalk ? [{ do: 'talk', on: true }] : [];
      case 'sing': return hSing().actions;
      case 'message': return MSG_ON ? [{ do: 'compose', text: target.slice(0, MSG_MAX) }] : [];
      case 'color': { if (/^(reset|normal|default)$/.test(k)) return hUncolor().actions; const r = hRecolor(normalize('turn ' + (k || 'colors'))); return r ? r.actions : []; }
      case 'trick': return KINDS.make.includes(k.split(/[\s:,/]+/)[0]) ? artActions(k) : k === 'dance' ? hDance().actions : k === 'meme' ? hMeme().actions : k === 'spin-laptop' ? hLaptop().actions
        : k === 'spin-globe' ? hGlobe().actions : TRICKS[k] || [];
      case 'poke': {                                 // "shake buttons": what to do, then to what
        const [fx, thing] = k.split(/[\s,:/-]+/);
        return POKE_FX.includes(fx) && POKE_THINGS.includes(thing) ? hPoke({ fx, thing }).actions : [];
      }
      default: return [];
    }
  }
  async function askAI() {
    const dots = addTyping(), cloud = summon('💭', { at: 'head' });   // (a thought bubble over his head while Claude thinks)
    setMood('thinking');
    let r = null;
    try { r = await callAI(); } finally { dots.remove(); unsummon(cloud); }
    if (r) r.instant = true;                         // we already waited for it
    else if (!aiReady() && !aiNoted) {
      aiNoted = true;
      addBot("My Claude brain isn't answering right now, so I'll use my built-in one. 🧠", 'awkwardness');
    }
    return r;
  }

  // One message at a time: replies (and their page actions) never overlap
  let queue = Promise.resolve();
  const enqueue = (fn) => (queue = queue.then(fn).catch((err) => console.error('[chatbot]', err)));
  const botSay = (r) => enqueue(() => render(r));
  /** Something the visitor said. With Claude set up, typed messages go to it unless they're a page command, a game
      move or an answer to our own question; `local` (our own suggestion buttons) always uses the built-in brain. */
  function converse(text, shown, local) {
    talkStop();
    if (slashText(text)) local = true;               // shortcuts always run here
    // Checked first, right here: explicit talk gets a polite no, and a password or a key never leaves this device
    const bad = explicitText(text), secret = !bad && hasSecret(text);
    if (bad || secret) {
      return enqueue(async () => {
        clearChips();
        filAsked = filWrites(normalize(text));
        const r = Object.assign(bad ? hKeepClean() : hSecretShared(), { why: bad ? 'nsfw' : 'secret' });
        addUser(hideSecretsHere(shown || text));
        note('user', bad ? '(a message that was not family-friendly)' : hideSecretsHere(text));
        wake(true);
        track('ask', r.why);
        await render(r);
      });
    }
    return enqueue(async () => {
      clearChips();
      addUser(shown || text);
      note('user', text);
      wake(true);
      const ai = !local && aiReady();
      let r = null;
      try { r = think(text, ai); } catch (err) { console.error('[chatbot]', err); }
      if (!r && ai) r = await askAI();
      if (!r) { try { r = think(text); } catch (err) { console.error('[chatbot]', err); } }
      track('ask', topicOf(r));                      // (the topic only: never what was typed)
      await render(r || hFallback(EMPTY));
    });
  }
  function onChip(c) {
    talkStop();
    if (c.sing || (c.say && SING_RE.test(normalize(c.say)))) { audioUnlock(); songAskedAt = performance.now(); }   // a song: sound on, right in the tap
    if (c.say) return converse(c.say, c.label, !c.ai);
    return enqueue(async () => {
      clearChips();
      addUser(c.label);
      note('user', c.label);
      wake(true);
      const r = c.reply ? c.reply() : R(null, [], [c.act]);
      track('ask', topicOf(r) === 'other' && c.act ? c.act.do : topicOf(r));
      await render(r);
    });
  }

  /* Show and tell: say it → go there and point at it → ask a follow-up question → offer next steps.
     When the chat has to fold away to show the thing, he keeps talking from the stage card. */
  let showing = null;                                // the reply whose page actions are running
  // What he holds up while he talks about something: a book for a story, a lightbulb for a fact, dice for dice…
  // (a joke gets its drum after the punchline; in his seat in the chat they pop up over his head)
  const HOLDS = { joke: '🥁', story: '📖', fact: '💡', food: '🍕', games: '🎮', rps: '✊', guess: '🔢', trivia: '🧠', '8ball': '🎱', coin: '🪙', dice: '🎲',
    recruiter: '💼', recommend: '⭐', 'talk-on': '🎧', thanks: '💐', 'copy-email': '📋', message: '✉️', secrets: '🥚', privacy: '🔒', help: '🗺️',
    'ai-listen': '🎧', 'ai-resume': '📄', 'ai-contact': '💌', 'ai-message': '✉️', 'ai-copy_email': '📋' };
  async function render(r) {
    if (!r) return;
    const lang = r.why === 'ai' ? r.lang : '';       // (his own lines: English, or Filipino when it's written in it)
    const holds = !touring && !r.staged && HOLDS[r.topic || r.why];
    if (r.text) {
      if (!r.instant) {
        const dots = addTyping();
        setMood('thinking');
        await wait(reduceMotion ? 150 : Math.min(950, 320 + r.text.length * 4));
        dots.remove();
      }
      addBot(r.text, r.mood);
      note('assistant', r.text);
      emote(r.mood);
      if (isOpen() && !r.hush) utter(r.text, r.hello, lang);   // (folded away: the bubble says it)
      if (holds && holds !== '🥁') summonFor(holds, 3400);
    }
    for (const m of r.more || []) {                  // follow-ups, e.g. a punchline after a pause
      const dots = addTyping();
      await wait(reduceMotion ? 300 : m.delay || 1600);
      dots.remove();
      addBot(m.text, m.mood || r.mood);
      if (isOpen()) utter(m.text, false, lang);
      note('assistant', m.text);
      emote(m.mood || r.mood);
    }
    if (holds === '🥁' && (r.more || []).length) summonFor('🥁', 2000);   // ba-dum-tss
    if (r.gallery) addGallery();
    showing = r;
    await run(r.actions);
    showing = null;
    ctx.pending = (r.ask && r.ask.yes) || null;      // "yes" now answers this question
    if (r.ask && r.ask.text) {
      if (isOpen() && r.text) {                      // a beat after arriving, then the question
        const dots = addTyping();
        await wait(reduceMotion ? 120 : 700);
        dots.remove();
      }
      addBot(r.ask.text, r.mood);
      note('assistant', r.ask.text);
      if (isOpen() && !r.hush) utter(r.ask.text, false, lang);
    }
    addChips(r.chips);
    // The chat is folded away (he talks from the stage card): show what he said there
    if (!isOpen() && !touring && !r.staged && (r.text || (r.ask && r.ask.text))) stageReply(r);
  }

  /* ---------- Moving around the page ---------- */
  function scrollToEl(el, block = 'start') {
    autoScrollUntil = performance.now() + 1500;
    return P.scrollTo ? P.scrollTo(el, block) : el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block });
  }
  // Scroll so `el` sits in the middle of the free space: under the nav bar (and on phones, above his speech bubble,
  // which sits over him in his corner there)
  function scrollIntoArea(el) {
    const r = el.getBoundingClientRect(), top = navBottom() + 12;
    if (staging && sheet() && !sayW) sayMeasure();
    const floor = staging && sheet() ? homeSpot().y - SAY_GAP - sayH - 12 : innerHeight - 12;
    const room = (floor - top > 120 ? floor : innerHeight - 12) - top;
    const y = scrollY + r.top - top - (r.height < room ? (room - r.height) / 2 : 0);
    autoScrollUntil = performance.now() + 1500;
    window.scrollTo({ top: Math.max(0, Math.round(y)), behavior: reduceMotion ? 'auto' : 'smooth' });
    return new Promise((resolve) => settle(resolve, y));
  }
  const textOf = (el) => (el ? el.textContent.trim().toLowerCase() : '');
  const sectionTitle = (id) => $(`#${id} .section-head h2`);
  const skillRow = (n) => $$('#skill-groups .skill-row').find((r) => textOf($('.skill-name', r)) === String(n).toLowerCase());
  const groupCard = (g) => $$('#skill-groups .skill-group').find((c) => textOf($('h3', c)) === String(g).toLowerCase());
  const projectCard = (i) => $$('#projects-grid .project-card')[i];
  const tlCard = (i) => { const it = $$('#timeline .tl-item')[i]; return it ? $('.tl-card', it) || it : null; };
  const infoRow = (key) => $$('#info-list li').find((li) => textOf(li.firstElementChild) === String(key).toLowerCase());

  // Resolves once smooth scrolling has come to rest. goal: where it's heading, give or take (a busy page starts a bit late)
  function settle(cb, goal, give = 2) {
    const t0 = performance.now(), y0 = window.scrollY, end = document.documentElement.scrollHeight - innerHeight;
    let last = -1, still = 0, off = goal == null || Math.abs(Math.min(Math.max(goal, 0), end) - y0) <= give;      // (off: on its way, or already there)
    (function check() {
      const y = window.scrollY, t = performance.now() - t0;
      if (Math.abs(y - y0) > 1) off = true;
      still = Math.abs(y - last) < 0.5 ? still + 1 : 0;
      last = y;
      autoScrollUntil = Math.max(autoScrollUntil, performance.now() + 150);   // our own scrolling, not the visitor's
      if ((t > 150 && still >= 5 && (off || t > 1000)) || t > 2400) cb();
      else requestAnimationFrame(check);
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
  /** Show something: scroll to it, light it up and send him over to point at it. Desktop with the chat open: he hops
      out to it and back to his seat. Otherwise (phones, tablets, or when the chat would cover it) the chat folds away
      and he explains it in his speech bubble, right beside it. */
  function fold() { stageReply(showing); close(false); }
  function showAt(target, spot) {
    sayHold(true);                                    // he says it once he's there
    return scrollIntoArea(spot || target).then(() => {
      stageAnchor = spot || target;
      let trip = null;
      if (spot) { spotlight(spot); trip = perch(spot, 60000); }
      sayHold(false);
      return trip;
    });
  }
  function go(target, spot, block) {
    if (!target) return Promise.resolve();
    if (touring) endTour(true);                       // asked about something mid-tour: the visitor took the wheel
    if (!isOpen() || collapsible()) {
      sayHold(true);
      if (isOpen()) fold(); else stageReply(showing);
      return showAt(target, spot);
    }
    const r = target.getBoundingClientRect(), goal = scrollY + (block === 'center' ? r.top + (r.height - innerHeight) / 2 : r.top);
    scrollToEl(target, block || 'start');
    return new Promise((resolve) => settle(() => {
      if (hiddenByPanel(spot)) { fold(); showAt(target, spot).then(resolve); return; }
      if (spot) spotlight(spot);
      if (spot && !reduceMotion) perch(spot, 2600).then(resolve);       // a quick visit, then back to his seat
      else resolve();
    }, goal, 160));
  }

  // Turning talk into action: each thing he does on the page leaves a little note in the chat ("⚡ Flew you to Skills")
  function did(text) {
    const el = document.createElement('div');
    el.className = 'chat-did';
    el.innerHTML = '<span aria-hidden="true">⚡</span> ' + esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    log.appendChild(el);
    scrollLog();
  }
  const DID = {
    section: (a) => `Flew you to **${navLabel(a.id)}**`,
    skill: (a) => `Showed you **${a.name}**${P.sphere ? ' and turned the globe to it' : ''}`,
    group: (a) => `Showed you the **${a.name}** skills`,
    project: (a) => `Showed you **${(PROJECTS[a.index] || {}).title || 'the project'}**`,
    timeline: (a) => `Showed you **${(TIMELINE[a.index] || {}).title || 'that step'}**`,
    info: (a) => `Pointed at **${a.key}**`,
    el: (a) => `Pointed it out in **${navLabel(a.section)}**`,
    cred: (a) => `Opened the **${a.filter === 'diplomas' ? 'diplomas' : a.filter === 'certificates' ? 'certificates' : 'credentials'}**`,
    globe: () => 'Spun the **skills globe**', laptop: () => 'Spun the **laptop**', resume: () => 'Opened the **résumé**',
    tour: () => 'Started the **guided tour**', talk: (a) => (a.on ? 'Turned on **Listen mode** 🎧' : 'Turned off **Listen mode**'),
    ez: (a) => (reduceMotion ? '' : a.act === 'trick' ? PAGE_DID[a.name] || ''      // (his own tricks need no note; playing with the page does)
      : a.act === 'poke' && POKE_DID[a.fx] && THING_LABEL[a.thing] ? `${POKE_DID[a.fx]} **${THING_LABEL[a.thing]}**` : '')
  };
  const PAGE_DID = { 'spin-name': `Spinning the letters of **${FULL}**`, 'spin-title': 'Spinning the **section title**', 'spin-laptop': 'Spinning the **laptop**',
    'spin-globe': 'Spinning the **skills globe**', 'flip-cards': 'Flipping the **cards** on screen', 'bounce-socials': 'Bouncing the **social links**',
    'page-party': 'Throwing a **page party**', 'prank-name': `Borrowing a letter from **${FULL}**`, 'hide-laptop': 'Hiding in the **laptop**',
    'judge-photo': `Judging **${FIRST}'s photo**`, 'spin-photo': `Spinning **${FIRST}'s photo**`, 'paint-photo': 'Painting a **masterpiece**', doodle: 'Drawing in **the air**',
    code: 'Writing some **code**', throw: 'Throwing **things around**', drag: 'Dragging **something away**', take: 'Borrowing **something**' };
  // Off to something in another part of the page (a skill, a project, the certificates…): he presses that part's link
  // in the menu on the way, like the visitor would, then shows it
  async function goVia(id, target, spot, block) {
    const t = id && id !== current ? await pressNav(id) : 0;
    await go(target, spot, block);
    if (t && t === anticTok && mode === 'play') rest();
  }
  async function run(actions) {
    for (const a of actions || []) {
      const done = DID[a.do] && DID[a.do](a);
      if (done) did(done);
      track('action', a.do === 'section' ? 'go-' + a.id : a.do === 'ez' ? 'ez-' + a.act : a.do);   // what visitors ask him to do
      switch (a.do) {
        case 'section': {                            // he presses its link in the menu on the way (desktop), then shows it
          const t = await pressNav(a.id);
          await go(byId(a.id), a.id === 'home' ? null : sectionTitle(a.id));
          if (t && t === anticTok && mode === 'play') rest();
          break;
        }
        case 'skill': {
          const row = skillRow(a.name);
          await goVia('skills', row || byId('skills'), row, 'center');
          if (P.sphere) P.sphere.focus(a.name);             // turn the globe so this skill faces you
          break;
        }
        case 'group': { const card = groupCard(a.name); await goVia('skills', card || byId('skills'), card, 'center'); break; }
        case 'project': { const card = projectCard(a.index); await goVia('projects', card || byId('projects'), card, 'center'); break; }
        case 'timeline': { const card = tlCard(a.index); await goVia('journey', card || byId('journey'), card, 'center'); break; }
        case 'info': { const row = infoRow(a.key); await goVia('about', row || byId('about'), row, 'center'); break; }
        case 'el': { const el = $(a.sel); await goVia(a.section, el || byId(a.section), el, 'center'); break; }
        case 'cred':
          if (P.credentials) P.credentials.select(a.filter || 'all');
          await goVia('credentials', byId('credentials'), $('#cred-tabs'));
          if (a.open >= 0 && P.credentials) P.credentials.open(a.open);
          break;
        case 'globe': if (P.sphere) P.sphere.kick(); break;
        case 'laptop': if (window.PortfolioScene) window.PortfolioScene.spin(); break;
        case 'copy': {
          const ok = a.text && P.copyText ? await P.copyText(a.text) : false;
          const said = ok ? `Copied ✓ **${a.text}** is on your clipboard.` : `Couldn't copy automatically — here it is: **${a.text}**`;
          addBot(said, ok ? 'delight' : 'awkwardness');
          note('assistant', said);
          emote(ok ? 'delight' : 'awkwardness');
          if (!isOpen() && !touring) stageShow({ mode: 'show', step: '📋 Copied', text: said, auto: true });
          break;
        }
        case 'resume': if (P.resume) P.resume.open(); break;
        case 'compose':                              // the message box (asked for from his speech bubble: the chat opens)
          if (!isOpen()) { welcomed = true; open(); }
          addComposer(a.text);
          break;
        case 'quiet': setQuiet(true); break;
        case 'unquiet': setQuiet(false); break;
        case 'voice': if (setVoice(a.on)) voiceHello(); break;
        case 'egg': found(a.id); break;
        case 'talk': if (setTalk(a.on) && a.say && isOpen()) talkLine(a.say); break;
        case 'ez': await ezDo(a); break;
        case 'tour': startTour(a.at); break;
        case 'tour-stop': endTour(true); break;
        case 'tour-pause': pauseTour('user'); break;
        case 'tour-resume': resumeTour(); break;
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
    const here = current !== 'home' ? `\n📍 You're on **${navLabel(current)}** right now.` : '';
    const hi = VISIT.back ? `${helloLine()} ${backLine()}` : `${helloLine()} I'm **${BOT_NAME}**, ${FIRST}'s portfolio guide.`;
    return Object.assign(withAsk(R(`${hi} Ask me about anything here and I'll fly you to it and explain it` +
      `${AI_ON ? ' — or ask me just about anything else' : ''}. I do jokes and games too!${here}`,
    [canTalk && !talkOn ? { label: '🎧 Read to me', reply: () => hTalk(true) } : null, CHIP.projects, CHIP.skills, CHIP.contact, funChip()], [], 'delight'),
    "Want the full tour? I'll do all the flying and explaining — you just sit back. 🧭", () => R(null, [], [{ do: 'tour' }]), '🧭 Yes, show me around'),
    { hello: true });                                // (his voice: a "hi-hi!" chirp instead of chatter)
  }
  function clearChat() {
    log.innerHTML = '';
    ctx.last = null;
    ctx.pending = null;
    game = null;
    talk.length = 0;
    botSay(welcomeReply());
  }

  function open() {
    if (touring && !tour.suspended) suspendTour();   // the tour waits while you chat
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
    if (staging) stageHide();                        // everything the stage card said is in the chat too
    dock(headSlot);                                  // he hops into the chat header
    if (!welcomed) { welcomed = true; botSay(welcomeReply()); }
    // phones: don't pop the keyboard up uninvited
    setTimeout(() => (isTouch ? panel : input).focus({ preventScroll: true }), 60);
    requestAnimationFrame(scrollLog);
  }
  function close(refocus = true) {
    const hadFocus = panel.contains(document.activeElement);
    if (talkBusy) talkStop();                        // (the chat's messages stop being read out)
    root.classList.remove('open');
    panel.inert = true;
    ezBtn.setAttribute('aria-expanded', 'false');
    ezBtn.setAttribute('aria-label', LABEL);
    document.documentElement.classList.remove('chat-lock');
    if (touring && tour.suspended) { tour.suspended = false; showBeat(true); }   // the paused tour comes back
    if (dockSlot === headSlot) { if (mode === 'docked') rest(); else dockSlot = null; }
    if (hadFocus && refocus) (staging ? stage : ezBtn).focus({ preventScroll: true });
  }

  ezBtn.addEventListener('click', () => {
    if (dragged) return;
    if (asleep) { wake(true); return; }              // napping: the first click just wakes him up
    if (mode === 'peek') { comeOut(); return; }
    if (isOpen()) {
      if (mode === 'docked') giggle();               // sitting in the header: tickle!
      else if (mode === 'perched') leavePerch();     // out showing something: come back
      else close();
      return;
    }
    open();                                          // from his corner, a perch or the stage card
  });
  ezBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) { e.stopPropagation(); close(); }
  });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-chat]');
    if (!b) return;
    if (b.dataset.chat === 'close') close();
    else if (b.dataset.chat === 'voice') toggleVoice();
    else if (b.dataset.chat === 'talk') toggleTalk('chat');
    else if (b.dataset.chat === 'reset') enqueue(() => run([{ do: 'clear' }]));
    else if (b.dataset.chat === 'tour') startTour();
  });
  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || $('#lightbox.open')) return;     // an open certificate closes first
    e.stopPropagation();
    close();
  });
  input.addEventListener('input', () => { sendBtn.disabled = !input.value.trim(); showCmds(); });
  cmdBox.className = 'chat-cmds';
  cmdBox.hidden = true;
  cmdBox.setAttribute('role', 'group');
  cmdBox.setAttribute('aria-label', 'Shortcuts');
  form.parentNode.insertBefore(cmdBox, form);       // just above the box you type in
  input.addEventListener('keydown', (e) => {         // Tab: finish the shortcut being typed
    if (e.key !== 'Tab' || cmdBox.hidden || !cmdBox.firstChild) return;
    e.preventDefault();
    input.value = cmdBox.firstChild.firstChild.textContent;
    showCmds();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    sendBtn.disabled = true;
    showCmds();
    if (SING_RE.test(normalize(text))) { audioUnlock(); songAskedAt = performance.now(); }   // asked for a song: sound on now, while it's the visitor's own key or tap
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
      if (!viewed.has(current)) { viewed.add(current); track('section', current); }
      // the visitor moved on to another section: he stops explaining the last one
      if (staging && stage.dataset.mode === 'narrate' && current !== saySec && performance.now() > autoScrollUntil) stageHide();
      welcomeBubble();
    }, { rootMargin: '-45% 0px -50% 0px' });
    SECTIONS.forEach((id) => io.observe(byId(id)));
  }

  // After his entrance (or, without one, a few seconds in) he says who he is. Phones wait until the visitor
  // scrolls past the hero, so the bubble never covers its buttons. (Past the hero he
  // says hi as he explains the section instead.)
  let welcomeDue = false;
  function welcomeBubble() {
    if (!welcomeDue || root.classList.contains('seen') || isOpen() || touring || staging || mode !== 'home') return;
    if (sheet() && current === 'home') return;
    if (!quiet && current !== 'home') return;
    welcomeDue = false;
    wave();
    setMood('happy', 3000);
    const Tap = tap.charAt(0).toUpperCase() + tap.slice(1);
    const hi = (greeted ? '' : helloLine() + ' ') + (VISIT.back ? `${backLine()} ${Tap} me anytime.` : `I'm ${BOT_NAME}, and I can show you around. ${Tap} me to chat!${greeted ? ' 😊' : ''}`);
    if (showBubble(hi, 9000)) { utter(hi, !greeted); greeted = met = true; }      // (heard only after a click, tap or key)
  }

  /* ---------- His speech bubble: where he explains things (show and tell, the tour, and as you scroll) ----------
     It hangs beside him with its tail pointing at him, on whichever side has room and doesn't cover what he's
     talking about. The words come out one at a time while his mouth moves. It waits while he flies somewhere
     and pops back out when he lands. */
  let stageAnchor = null;                            // what he's talking about: kept uncovered (scroll far from it and he's done)
  let flapA = null;
  const SAY_GAP = 14;                                // room for the tail
  // His broom sticks out behind him (and a little in front): the bubble leaves room for it
  const broomOut = (side) => S * me.s * ((side === 'right') === (facing === 'left') ? 0.32 : 0.13);
  const SIDES = ['right', 'left', 'above', 'above-r', 'below', 'below-r'];         // where it hangs, best first…
  const SIDES_PHONE = ['above', 'above-r', 'below', 'below-r', 'left', 'right'];   // …and on phones, where it's nearly full-width
  function sayMeasure() { sayW = stageCard.offsetWidth; sayH = stageCard.offsetHeight; }
  // The spot for the bubble on one side of him ({ x, y, tail, at, side }), or null if it doesn't fit on screen there
  function sayAt(side, b) {
    const top = navBottom() + 8, bottom = innerHeight - 8, cx = (b.l + b.r) / 2, cy = (b.t + b.b) / 2;
    const across = (toRight) => Math.max(8, Math.min(toRight ? cx - 40 : cx - sayW + 40, innerWidth - 8 - sayW));
    const beside = Math.max(top, Math.min(cy - 34, bottom - sayH));
    const p = side === 'right' ? { x: b.r + SAY_GAP + broomOut('right'), y: beside, tail: 'left' }
      : side === 'left' ? { x: b.l - SAY_GAP - broomOut('left') - sayW, y: beside, tail: 'right' }
        : side.startsWith('above') ? { x: across(side === 'above-r'), y: b.t - SAY_GAP - sayH, tail: 'bottom' }
          : { x: across(side === 'below-r'), y: b.b + SAY_GAP, tail: 'top' };
    if (p.x < 8 || p.x + sayW > innerWidth - 8 || p.y < top || p.y + sayH > bottom) return null;
    p.at = p.tail === 'left' || p.tail === 'right' ? Math.max(18, Math.min(sayH - 18, cy - p.y)) : Math.max(22, Math.min(sayW - 22, cx - p.x));
    p.side = side;
    return p;
  }
  // Nowhere fits (a tiny screen): above or below him, squeezed onto the screen
  function saySqueeze(b) {
    const top = navBottom() + 8, cx = (b.l + b.r) / 2, up = b.t - top > innerHeight - b.b;
    const x = Math.max(8, Math.min(cx - sayW / 2, innerWidth - 8 - sayW));
    const y = Math.max(top, up ? b.t - SAY_GAP - sayH : Math.min(b.b + SAY_GAP, innerHeight - 8 - sayH));
    return { x, y, tail: up ? 'bottom' : 'top', at: Math.max(22, Math.min(sayW - 22, cx - x)), side: '' };
  }
  /** Hang the bubble beside him. rechoose: pick the best side again (new words, or he landed somewhere new);
      otherwise it keeps its side while it follows him, so it doesn't flip around while the page scrolls. */
  function sayPlace(rechoose) {
    if (!sayW) sayMeasure();
    const s = S * (me.s || 1), cx = me.x + S / 2, cy = me.y + S / 2;
    const b = { l: cx - s / 2, t: cy - s / 2, r: cx + s / 2, b: cy + s / 2 + below() * (me.s || 1) };   // his head (and body) on screen
    let p = !rechoose && saySide ? sayAt(saySide, b) : null;
    if (!p) {
      const a = stageAnchor && stageAnchor.isConnected ? stageAnchor.getBoundingClientRect() : null;
      let cost = Infinity;
      (sheet() ? SIDES_PHONE : SIDES).forEach((side, i) => {
        const q = sayAt(side, b);
        if (!q) return;
        let c = i * 400 - (side === saySide ? 900 : 0);                              // the usual order, and no flipping around
        if (a) {                                                                     // don't cover what he's talking about
          const w = Math.min(q.x + sayW, a.right) - Math.max(q.x, a.left), h = Math.min(q.y + sayH, a.bottom) - Math.max(q.y, a.top);
          if (w > 0 && h > 0) c += (3000 * w * h) / (sayW * sayH);
        }
        if (c < cost) { cost = c; p = q; }
      });
      if (!p) p = saySqueeze(b);
      saySide = p.side;
    }
    stage.style.transform = `translate3d(${Math.round(p.x)}px, ${Math.round(p.y)}px, 0)`;
    if (stage.dataset.tail !== p.tail) stage.dataset.tail = p.tail;
    stage.style.setProperty('--tail', Math.round(p.at) + 'px');
  }
  // Out, or waiting: it waits while he flies off somewhere, is dragged or hides, and while we hold it back
  function sayCheck() {
    const show = staging && !sayHeld && !sayFar && !isOpen() && (mode === 'home' || mode === 'perched');
    if (show === sayOn) return;
    sayOn = show;
    if (show) {
      sayPlace(true);
      root.classList.add('saying');
      typeOn();
    } else {
      root.classList.remove('saying');
      typeStop();
    }
  }
  function sayHold(on) { sayHeld = on; sayCheck(); }

  // Talking: the words come out one at a time, and his mouth moves with each one
  const ASK = {};                                    // in the queue: a little pause, then his question
  function wordsIn(el) {                             // each word in a span that shows up when he says it
    const words = [], texts = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) texts.push(walk.currentNode);
    texts.forEach((t) => {
      const frag = document.createDocumentFragment();
      t.nodeValue.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (!part.trim()) { frag.appendChild(document.createTextNode(part)); return; }
        const w = document.createElement('span');
        w.className = 'w';
        w.textContent = part;
        frag.appendChild(w);
        words.push(w);
      });
      t.parentNode.replaceChild(frag, t);
    });
    return words;
  }
  // A word's turn: a beat after a sentence, a shorter one after a comma
  const wordMs = (w) => (/[.!?…]["”’)]*$/.test(w) ? 340 : /[,;:—–]["”’)]*$/.test(w) ? 170 : 64 + Math.min(70, w.length * 6));
  function sayPrep(instant) {
    typeStop();
    typeQ = wordsIn(stageText);
    sayWords = typeQ.length;
    if (!stageAsk.hidden) {
      const more = wordsIn(stageAsk);
      typeQ = typeQ.concat(ASK, more);
      sayWords += more.length;
    }
    typeI = 0;
    typeMs = typeQ.reduce((n, w) => n + (w === ASK ? 420 : wordMs(w.textContent)), 0);
    stage.classList.remove('asking', 'said');
    if (instant || reduceMotion) typeAll();
  }
  function typeOn() {                                // (re)start the words while the bubble is out
    if (!sayOn || typeTimer || song) return;         // (a song brings its words out on the beat: singFrame)
    if (typeI >= typeQ.length) typeEnd();
    else if (talking()) { if (!(touring && tour && tour.paused)) talkType(); }   // Listen mode: he reads it out loud (not while paused)
    else typeTimer = setTimeout(typeStep, typeI ? 60 : 160);    // the first word once the bubble has popped out
  }
  function typeStep() {
    typeTimer = 0;
    if (!sayOn) return;
    const w = typeQ[typeI++];
    if (!w) { typeEnd(); return; }
    let ms = 420;
    if (w === ASK) stage.classList.add('asking');
    else { w.classList.add('on'); ms = wordMs(w.textContent); flap(ms); voiceWord(w.textContent, ms); }
    typeTimer = setTimeout(typeStep, ms);
  }
  function typeStop() {
    clearTimeout(typeTimer);
    typeTimer = 0;
    if (talkReading) talkStop();                     // (it carries on from the same word next time)
    if (flapA) { flapA.cancel(); flapA = null; }
  }
  function typeAll() {                               // all of it at once: a click on the words, or reduced motion
    typeStop();
    typeQ.forEach((w) => { if (w !== ASK) w.classList.add('on'); });
    typeI = typeQ.length;
    stage.classList.add('asking', 'said');
    if (sayOn) typeEnd();
  }
  function typeEnd() {                               // he's said it all: out come the buttons; short notes go by themselves
    typeStop();
    stage.classList.add('asking', 'said');
    talkDone();                                      // the tour can move on
    if (sayAuto && !sayAutoTimer) sayAutoTimer = setTimeout(sayAutoHide, Math.min(9000, Math.max(3500, 1800 + sayWords * 140)));
  }
  function sayAutoHide() {
    sayAutoTimer = 0;
    if (!staging || !sayAuto) return;
    // not while the mouse is on it, or the keyboard is on one of its buttons (a click on the words focuses the
    // bubble itself, and a tap leaves :hover stuck on phones: neither should keep it up for good)
    const f = document.activeElement;
    if ((!isTouch && stage.matches(':hover')) || (f && f !== stage && stage.contains(f))) { sayAutoTimer = setTimeout(sayAutoHide, 2500); return; }
    stageHide();
  }
  function flap(ms) {                                // his mouth closes and opens again: one word
    const m = reduceMotion ? null : $('.ez-mouth', ezMood);
    if (!m || typeof m.animate !== 'function') return;
    if (flapA) flapA.cancel();
    flapA = m.animate([{ transform: 'none' }, { transform: 'scaleY(.35)', offset: 0.45 }, { transform: 'none' }],
      { duration: Math.max(90, Math.min(220, ms - 20)), easing: 'ease-in-out' });
  }

  /** Say something in the bubble. o: { mode: show | tour | narrate, step, title, text, ask, chips,
      sec (narrate: the section), auto (goes away by itself once read), instant (all at once) } */
  function stageShow(o) {
    talkStop();                                      // new words: whatever he was reading out loud stops
    if (song && o.mode !== 'sing') stopSong();       // something else to say: the song stops
    if (mode === 'play') rest();                     // explaining comes first: the trick stops
    stage.dataset.mode = o.mode;
    stageStep.textContent = o.step || '';
    stageTitle.textContent = o.title || '';
    stageTitle.hidden = !o.title;
    stageText.innerHTML = format(o.text || '');
    stageAsk.innerHTML = o.ask ? format(o.ask) : '';
    stageAsk.hidden = !o.ask;
    stageChips.textContent = '';
    const chips = chipGroup(o.chips);
    if (chips) stageChips.appendChild(chips);
    stageBody.scrollTop = 0;
    saySec = o.sec || '';
    sayLang = o.lang || '';
    sayAuto = o.mode === 'narrate' || !!o.auto;
    clearTimeout(sayAutoTimer);
    sayAutoTimer = 0;
    sayPrep(o.instant);
    sayMeasure();                                    // new words, new size (where he perches depends on it)
    hideBubble();
    if (!staging) {
      staging = true;
      root.classList.add('staging', 'seen');
      stage.inert = false;
      remember();
    }
    if (sayOn) {                                     // already out: the new words come out of the same bubble
      sayPlace(true);
      if (!reduceMotion && typeof stageCard.animate === 'function') {
        stageCard.animate([{ transform: 'scale(.95)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.3, 1.4, .5, 1)' });
      }
      typeOn();
    } else requestAnimationFrame(sayCheck);          // out on the next frame, unless he's flying off somewhere first
  }
  const SECTION_OF = { skill: 'skills', group: 'skills', project: 'projects', timeline: 'journey', info: 'about', cred: 'credentials' };
  function stageReply(r) {
    if (!r || touring || !(r.text || (r.ask && r.ask.text))) return;
    r.staged = true;
    const a = (r.actions || []).find((x) => x.do === 'section' || x.do === 'el' || SECTION_OF[x.do]);
    const id = !a ? current : a.do === 'section' ? a.id : a.do === 'el' ? a.section : SECTION_OF[a.do];
    stageShow({ mode: 'show', step: r.brief ? '💬 ' + BOT_NAME : '📍 ' + navLabel(id), text: r.text, ask: r.ask && r.ask.text, lang: r.why === 'ai' ? r.lang : '',
      chips: r.chips, auto: r.brief });
  }
  function stageHide() {
    if (song) stopSong();                            // (× on his bubble, the chat opening…: the song stops)
    talkStop();
    if (!staging) return;
    const hadFocus = stage.contains(document.activeElement);
    staging = false;
    sayHeld = false;
    stageAnchor = null;
    saySec = '';
    clearTimeout(sayAutoTimer);
    sayAutoTimer = 0;
    sayCheck();                                      // the bubble goes
    root.classList.remove('staging');
    stage.inert = true;
    if (mode === 'perched') leavePerch();
    if (hadFocus) ezBtn.focus({ preventScroll: true });
  }
  stage.addEventListener('click', (e) => {
    const b = e.target.closest('[data-stage]');
    if (!b) {                                        // a click on the words: say it all at once (not a song's)
      if (!song && typeI < typeQ.length && !e.target.closest('a, button')) typeAll();
      return;
    }
    const k = b.dataset.stage;
    if (k === 'chat') open();
    else if (k === 'voice') toggleVoice();
    else if (k === 'talk') toggleTalk('stage');
    else if (k === 'close') { if (touring) endTour(true); else stageHide(); }
    else if (k === 'toggle') toggleTour();
    else if (k === 'next') tourGo(1);
    else if (k === 'prev') tourGo(-1);
  });

  /* ---------- Explaining each section as the visitor scrolls to it ----------
     Once they stop on a section he hasn't explained yet, he flies to its title and says what it is (once each per
     visit). "Be quiet" (or 🤫 in the bubble) turns it off and "talk to me again" back on; the choice is remembered. */
  const QUIET_KEY = 'portfolio-chat-quiet';
  const narrated = new Set();
  let narrateTimer = 0;
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const yearOf = (y) => { const m = String(y || '').match(/\b(?:19|20)\d{2}\b(?:.*\b(?:19|20)\d{2}\b)?/); return m ? m[0] : ''; };
  // What he says about each section (short: it comes out word by word)
  const SAY_ABOUT = {
    about: () => {
      const bits = [INFO.Education && `studying **${INFO.Education}**`, INFO.Focus && `focused on **${INFO.Focus}**`,
        LOCATION && `based in ${LOCATION.split(',')[0]}`].filter(Boolean);
      const nums = STATS.slice(0, 3).map((s) => `**${s.value}${s.suffix || ''}** ${String(s.label).toLowerCase()}`);
      return { mood: 'fondness', text: `This is **${headingOf('about')}**, where you meet ${FIRST}!` +
        (bits.length ? ` ${cap(joinList(bits))}.` : '') + (nums.length ? ` So far: ${joinList(nums)}.` : '') };
    },
    skills: () => {
      const all = SKILLS.filter((s) => s && s.name);
      if (!all.length) return null;
      return { mood: 'enthusiasm', text: `Here's what ${FIRST} works with: **${plural(all.length, 'skill')} & tools**, ${skillSpan()}.` +
        (P.sphere ? ' Every word on that spinning globe is one of them, so give it a drag!' : '') };
    },
    projects: () => {
      const real = PROJECTS.filter((p) => p && p.title), st = statFind(/project/i), p0 = real[0];
      if (!p0) return PROJECTS.length ? { mood: 'anticipation', text: `${FIRST}'s **${headingOf('projects')}** are on the way 🚧 — ` +
        `${plural(PROJECTS.length, 'numbered slot')} ready and waiting for them.` } : null;
      return { mood: 'excitement', text: `${FIRST}'s **${headingOf('projects')}**: ${plural(real.length, 'project')} here` +
        `${st ? `, out of **${statText(st)}**` : ''}. First up, **${p0.title}**${p0.description ? `: ${clip(p0.description, 140)}` : '.'}` };
    },
    journey: () => {
      const steps = TIMELINE.filter((t) => t && t.title).slice(0, 4);
      if (!steps.length) return null;
      const one = (t) => `**${t.title}${t.type === 'work' && t.place ? ` at ${t.place.split(' — ')[0]}` : ''}**` +
        `${yearOf(t.year) ? ` (${yearOf(t.year)})` : ''}`;
      return { mood: 'happy nostalgia', text: `**${headingOf('journey')}**, newest first: ${joinList(steps.map(one))}. Each card has the details.` };
    },
    credentials: () => {
      const n = credCounts(), total = n.certificates + n.diplomas, cst = statFind(/certif/i);
      const have = joinList([n.certificates ? plural(n.certificates, 'certificate') : '', n.diplomas ? plural(n.diplomas, 'diploma') : ''].filter(Boolean));
      return { mood: 'pride', text: `**${headingOf('credentials')}**: ` + (total
        ? `${have} so far. ${cap(tap)} the front card to see one full-size, or drag to browse.`
        : `${cst ? `**${statText(cst)}** earned — ` : ''}the gallery is still being filled in.`) };
    },
    contact: () => ({ mood: 'hope',
      text: `Like what you see? ${EMAIL ? `Reach ${FIRST} at **${EMAIL}**` : `Reach ${FIRST} through the links here`}` +
        `${SOCIALS.length ? ` or on ${joinList(SOCIALS.map(platformName))}` : ''}.${C.status ? ` ${FIRST} is **${lowerFirst(C.status)}**!` : ''}`,
      ask: EMAIL ? 'Want me to copy the email for you? 📋' : '' })
  };
  function sayAbout(id) {
    const make = SAY_ABOUT[id], said = make && make();
    if (!said) return false;
    narrated.add(id);
    const p = dayPart();                             // his first words on this visit: hello (or welcome back)
    const hello = root.classList.contains('seen') || met ? '' : VISIT.back ? (greeted ? '' : `${helloLine(p)} `) : greeted ? `I'm **${BOT_NAME}**! ` : `${p.hello}! I'm **${BOT_NAME}** ${p.emoji} `;
    const title = sectionTitle(id), r = title && title.getBoundingClientRect();
    const chips = id === 'contact' ? [copyChip(EMAIL, 'email address', '📋 Copy the email'), resumeChip('📄 Résumé')] : [{ label: '🧭 Walk me through it', act: { do: 'tour', at: id } }];
    chips.push({ label: '🤫 Quiet please', reply: hQuiet });
    stageAnchor = title || byId(id);
    stageShow({ mode: 'narrate', sec: id, step: '📍 ' + navLabel(id), text: hello + said.text, ask: said.ask, chips });
    emote(said.mood, Math.max(5000, typeMs + 2000));
    if (r && r.top > navBottom() && r.bottom < innerHeight - S) { spotlight(title); perch(title, 60000); }   // over to its title
    return true;
  }
  const inView = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.bottom > navBottom() && r.top < innerHeight; };
  function narrate() {
    // jumped there from the menu: that section (the last one may never reach the middle of the screen)
    const asked = navAsk && performance.now() - navAsk.t < 8000 && inView(sectionTitle(navAsk.id) || byId(navAsk.id)) ? navAsk.id : '';
    const id = asked || current;
    if (quiet || touring || isOpen() || asleep || (narrated.has(id) && !asked) || !SAY_ABOUT[id]) return;
    if (!root.classList.contains('ready') || performance.now() < autoScrollUntil) { narrateSoon(); return; }   // not yet
    if ($('#lightbox.open') || document.documentElement.classList.contains('menu-open')) return;
    if (staging && stage.dataset.mode !== 'narrate') return;      // he's busy answering a question
    if (staging && saySec === id) return;                          // already explaining this one
    if (mode !== 'home' && mode !== 'perched' && mode !== 'play') return;   // being dragged, hiding… (a trick stops for it)
    navAsk = null;
    sayAbout(id);
  }
  // A link to a section (the menu, the hero's buttons, the logo): once the page gets there he explains it, even if
  // he already did on this visit (scrolling there by hand explains each part once)
  let navAsk = null;
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || root.contains(a) || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const id = a.getAttribute('href').slice(1);
    if (!SECTIONS.includes(id)) return;
    navAsk = { id, t: performance.now() };
    if (touring && !tour.paused) pauseTour('scroll');              // the visitor took the wheel
    narrateSoon();
  });
  // The visitor scrolled: once they stop for a moment, explain where they stopped
  function narrateSoon() {
    clearTimeout(narrateTimer);
    if (!quiet && !touring) narrateTimer = setTimeout(narrate, 700);
  }
  function setQuiet(on) {
    quiet = !!on;
    try { if (quiet) localStorage.setItem(QUIET_KEY, '1'); else localStorage.removeItem(QUIET_KEY); } catch (e) { /* private mode */ }
    clearTimeout(narrateTimer);
    if (quiet && staging && stage.dataset.mode === 'narrate') stageHide();
  }
  function hQuiet() {
    return Object.assign(R(`Okay, I'll stay quiet while you scroll. 🤫 I'm right here — ${tap} me anytime, or say “talk to me again”.`,
      [], [{ do: 'quiet' }], 'contentment'), { brief: true });
  }
  function hVoice(on) {                              // (hush: no chirps for the reply itself; "on" ends with his hello)
    const text = on
      ? (voiceOn ? 'My voice is already on! 🔊 Hear that?' : 'Yay, my voice is back! 🔊')
      : (voiceOn ? `Okay, no more sounds from me. 🔇 Say “unmute”, or ${tap} 🔊, to hear me again.` : "I'm already silent. 🔇 Say “unmute” to hear me again.");
    return Object.assign(R(text, [], [{ do: 'voice', on }], on ? 'delight' : 'contentment'), { brief: true, hush: true });
  }
  function hTalk(on) {                               // Listen mode: he says the "on" reply out loud, as a sample
    if (!canTalk) return Object.assign(R("Sorry, this browser can't read out loud. 😔 I'll keep chirping along instead!", [], [], 'sadness'), { brief: true });
    const text = on
      ? (talkOn ? "I'm already reading everything out loud! 🎧" : "Okay! 🎧 I'll read everything out loud for you. Just sit back and listen.")
      : (talkOn ? 'Okay, no more reading out loud. 🎧 Say “read it to me” anytime.' : "I'm not reading out loud right now. Say “read it to me” if you'd like me to! 🎧");
    return Object.assign(R(text, [], [{ do: 'talk', on, say: on && !talkOn ? text : '' }], on ? 'delight' : 'contentment'), { brief: true, hush: true });
  }
  function hUnquiet() {
    return Object.assign(R(quiet ? "Yay! 😄 I'll explain each part as you scroll to it." : "I'm already explaining each part as you scroll to it! 😄 Say “be quiet” if it's too much.",
      [], [{ do: 'unquiet' }], 'delight'), { brief: true });
  }

  /* ---------- The guided tour: it plays by itself ----------
     He flies from one thing to the next and explains each one; a bar shows how long until he moves on.
     Pause / back / next on the card (or Space and the arrow keys); scrolling yourself pauses it, and so does
     opening the chat (it offers to carry on afterwards). */
  function tourBeats() {
    const B = [];
    let sec = 'home';                                // the section each stop is in ("walk me through it" starts there)
    const beat = (el, title, text, emotion, extra) => { if (text) B.push(Object.assign({ el: typeof el === 'function' ? el : () => $(el), title, text, emotion, sec }, extra)); };
    const real = PROJECTS.map((p, i) => [p, i]).filter(([p]) => p && p.title);
    const steps = TIMELINE.map((t, i) => [t, i]).filter(([t]) => t && t.title);
    const some = someSkills(4), n = credCounts();
    const p = dayPart();
    beat('#home .hero-title', 'Welcome 👋', `${p.hello}! ${p.emoji} This is the portfolio of **${FULL}** — ${ROLE}${LOCATION ? ` from ${LOCATION}` : ''}. ` +
      "Sit back: I'll fly you through everything and explain as we go. No clicking needed!", 'excitement',
    { after: () => window.PortfolioScene && window.PortfolioScene.spin(5) });
    if (C.tagline) beat('#hero-tagline', 'In one line', `“${C.tagline}”${C.status ? `\nAnd right now ${FIRST} is **${lowerFirst(C.status)}**.` : ''}`, 'admiration');
    const cv = cvInfo();
    if (cv) beat('.hero-cta .btn-cv', 'The résumé 📄', `Want everything on one page? This button ${cv.type === 'doc' ? 'downloads' : 'opens'} ` +
      `${FIRST}'s **résumé**${cv.inViewer ? ' right here' : ''} — and it's up in the menu too.`, 'pride');
    sec = 'about';
    const intro = (C.about || [])[0];
    beat(() => sectionTitle('about'), headingOf('about'), intro ? `In ${FIRST}'s own words: “${clip(intro, 190)}”` : `Here's who ${FIRST} is.`, 'fondness');
    if (STATS.length) beat('#stats', 'By the numbers', STATS.map((s) => `**${s.value}${s.suffix || ''}** ${String(s.label).toLowerCase()}`).join(' · '), 'pride');
    const facts = ['Education', 'Focus', 'Languages'].filter((k) => INFO[k]).map((k) => `• **${k}:** ${INFO[k]}`);
    if (facts.length) beat('#info-list', 'Quick facts', facts.join('\n'), 'interest');
    sec = 'skills';
    if (some.length) {
      beat(() => sectionTitle('skills'), headingOf('skills'), `**${plural(SKILLS.filter((s) => s && s.name).length, 'skill')} & tools** across ` +
        `${joinList(Array.from(groupMap().keys()))}. See that spinning globe? Every word on it is a skill — give it a drag later!`, 'enthusiasm',
      { after: () => P.sphere && P.sphere.kick(5) });
      beat(() => skillRow(some[0].name), 'A few of them', `Things like ${joinList(some.map((s) => `**${s.name}**`))}. ` +
        'The whole list is right here in these boxes!', 'confidence', { after: () => P.sphere && P.sphere.focus(some[0].name) });
    }
    sec = 'projects';
    if (real.length) {
      const st = statFind(/project/i);
      beat(() => sectionTitle('projects'), headingOf('projects'), `${plural(real.length, 'featured project')}${st ? ` (${statText(st)} overall)` : ''}. Let's look at them up close.`, 'excitement');
      real.slice(0, 3).forEach(([p, i], k) => beat(() => projectCard(i), p.title,
        `${clip(p.description, 170)}${(p.tags || []).length ? `\nBuilt with ${joinList(p.tags.map((x) => `**${x}**`))}.` : ''}`, ['fascination', 'pride', 'enthusiasm'][k % 3]));
    } else if (PROJECTS.length) {
      beat(() => sectionTitle('projects'), headingOf('projects'), `${plural(PROJECTS.length, 'numbered slot')} ready and waiting — ` +
        `${FIRST}'s featured projects are coming soon. 🚧`, 'anticipation');
    }
    sec = 'journey';
    if (steps.length) {
      beat(() => sectionTitle('journey'), headingOf('journey'), `The road so far — ${plural(steps.length, 'milestone')}. Let's walk it together.`, 'happy nostalgia');
      steps.slice(0, 4).forEach(([t, i]) => beat(() => tlCard(i), t.title,
        `${[t.place, t.year].filter(Boolean).join(' · ')}${t.description ? `\n${clip(t.description, 150)}` : ''}`, t.type === 'work' ? 'pride' : 'nostalgia'));
    }
    sec = 'credentials';
    const total = n.certificates + n.diplomas, cst = statFind(/certif/i);
    beat(() => sectionTitle('credentials'), headingOf('credentials'), total
      ? `${joinList([n.certificates ? plural(n.certificates, 'certificate') : '', n.diplomas ? plural(n.diplomas, 'diploma') : ''].filter(Boolean))} so far — ${tap} the front card to see one full-size, or drag to browse.`
      : `${cst ? `**${statText(cst)}** earned — ` : ''}the gallery is still being filled in.`, 'pride');
    sec = 'contact';
    beat(() => $('#contact-email') || sectionTitle('contact'), headingOf('contact'),
      `Like what you see? Reach ${FIRST} at **${EMAIL || 'the contact section'}**${SOCIALS.length ? ` or on ${joinList(SOCIALS.map(platformName))}` : ''}.` +
      `${C.status ? ` ${FIRST} is ${lowerFirst(C.status)}!` : ''}`, 'hope');
    return B.filter((b) => b.el());
  }
  // Long enough to read it while looking at the page
  const readMs = (b) => Math.min(12000, Math.max(4200, 1400 + (b.title + ' ' + b.text).split(/\s+/).length * 260));
  function barAnim(ms) {
    if (typeof stageBar.animate === 'function') {
      return stageBar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: ms, easing: 'linear', fill: 'forwards' });
    }
    let id = 0, left = ms, t0 = 0;                   // no Web Animations: a timer that can pause
    const a = {
      onfinish: null,
      play() { t0 = Date.now(); clearTimeout(id); id = setTimeout(() => a.onfinish && a.onfinish(), left); },
      pause() { clearTimeout(id); left -= Date.now() - t0; },
      cancel() { clearTimeout(id); }
    };
    a.play();
    return a;
  }
  const tourStep = (t) => `Tour · ${t.i + 1}/${t.beats.length}${t.paused ? ' · paused' : ''}`;
  function setPlaying(on) {
    stagePlay.innerHTML = on ? ICON.pause : ICON.play;
    stagePlay.setAttribute('aria-label', on ? 'Pause the tour' : 'Continue the tour');
    stagePlay.title = on ? 'Pause' : 'Play';
    stage.classList.toggle('paused', !on);
    if (tour) stageStep.textContent = tourStep(tour);
  }
  function showBeat(instant) {
    const t = tour, b = t.beats[t.i];
    stageShow({ mode: 'tour', step: tourStep(t), title: b.title, text: b.text, instant });
    stagePrev.disabled = t.i === 0;
    setPlaying(!t.paused);
  }
  async function playBeat() {
    const t = tour;
    if (!t) return;
    const b = t.beats[t.i], token = ++t.token;
    if (t.bar) { t.bar.cancel(); t.bar = null; }
    t.paused = false;
    t.why = '';
    sayHold(true);                                   // he says it once he's there
    showBeat();
    const said = talking() ? (b.title + ' ' + b.text).split(/\s+/).length * 360 + 1800 : 0;   // out loud, it takes longer
    const ms = Math.max(readMs(b), typeMs + 2400, said);   // time to say it all, and for you to take it in
    emote(b.emotion, ms + 2500);                     // he feels it for the whole stop
    if (b.sec !== t.sec) {                           // a new section: he presses its link in the menu first, like you would
      const from = t.sec;
      t.sec = b.sec;
      if (from && b.sec !== 'home') {
        await pressNav(b.sec, true);
        if (tour !== t || token !== t.token) return;
      }
    }
    const el = b.el();
    stageAnchor = el;
    if (el) {
      perch(el, 120000);                             // he flies along while the page scrolls there
      await scrollIntoArea(el);
    }
    if (tour !== t || token !== t.token) return;     // skipped ahead or ended meanwhile
    sayHold(false);
    if (el) spotlight(el);
    if (b.after) b.after();
    t.wait = false;
    t.bar = barAnim(ms);
    t.bar.onfinish = () => {                         // time's up: on to the next stop once he has finished speaking
      if (tour !== t || token !== t.token || t.paused) return;
      t.wait = true;
      whenQuiet(() => { if (tour === t && token === t.token && !t.paused) tourGo(1); });
    };
    if (t.paused) t.bar.pause();                     // paused while we were on our way
  }
  function pauseTour(why) {
    const t = tour;
    if (!t || t.paused) return;
    t.paused = true;
    t.why = why || 'user';
    if (t.bar && !t.wait) t.bar.pause();
    if (talkReading) talkStop();                     // he stops talking too (and picks up from that word)
    setPlaying(false);
  }
  function resumeTour() {
    const t = tour;
    if (!t) return;
    if (isOpen()) close(false);                      // brings the tour back
    const el = t.beats[t.i].el(), r = el && el.getBoundingClientRect();
    const inView = r && r.bottom > navBottom() && r.top < innerHeight;
    if (t.bar && t.paused && inView && (perched() || sheet())) {   // still right there: carry on
      t.paused = false;
      t.why = '';
      setPlaying(true);
      typeOn();                                      // he carries on talking where he stopped
      const token = t.token;
      if (t.wait) whenQuiet(() => { if (tour === t && token === t.token && !t.paused) tourGo(1); });
      else t.bar.play();
    } else playBeat();                               // the visitor wandered off: take them back to it
  }
  const toggleTour = () => { if (tour && tour.paused) resumeTour(); else pauseTour('user'); };
  function tourGo(d) {
    const t = tour;
    if (!t) return;
    const i = t.i + d;
    if (i < 0) return;
    if (i >= t.beats.length) { endTour(false); return; }
    t.i = i;
    playBeat();
  }
  function startTour(at) {
    if (!SECTIONS.length) return;
    const beats = tourBeats();
    if (!beats.length) return;
    if (tour) endTour(true);
    welcomed = true;
    hideBubble();
    remember();
    if (isOpen()) close(false);
    touring = true;
    clearTimeout(narrateTimer);
    const from = SECTIONS.indexOf(at);               // a section ("walk me through it") or a stop number
    const k = from >= 0 ? beats.findIndex((b) => SECTIONS.indexOf(b.sec) >= from) : Number(at) || 0;
    tour = { beats, i: Math.max(0, Math.min(beats.length - 1, k)), paused: false, why: '', token: 0, bar: null, suspended: false };
    root.classList.add('touring', 'seen');
    track('feature', 'tour-start');
    playBeat();
    setTimeout(() => { if (touring && staging) stagePlay.focus({ preventScroll: true }); }, 80);
  }
  function suspendTour() {
    pauseTour('chat');
    tour.suspended = true;
    stageHide();
    botSay(R('Tour paused ⏸ — ask me anything about what you just saw.', [{ label: '▶ Continue the tour', act: { do: 'tour-resume' } },
      { label: 'End the tour', reply: () => R('Tour ended — ask me anything! 🙂', mainChips(), [{ do: 'tour-stop' }], 'contentment') }], [], 'patience'));
  }
  function endTour(silent) {
    const t = tour;
    if (!t) return;
    touring = false;
    tour = null;
    t.token++;
    if (t.bar) t.bar.cancel();
    root.classList.remove('touring');
    stage.classList.remove('paused');
    stageHide();
    if (mode === 'perched') leavePerch();
    if (silent) return;
    track('feature', 'tour-finished');
    open();                                          // the grand finale
    puff(['🎉', '🎊', '✨'], 6);
    botSay(withAsk(R(`That's the tour! 🎉 Thanks for flying with me — now you've seen all of ${FIRST}'s portfolio.`,
      [CHIP.projects, CHIP.skills, emailChip(), funChip()], [], 'triumph'), 'Which part caught your eye? Ask me anything about it! 👀', null));
  }
  document.addEventListener('keydown', (e) => {
    if (!staging || isOpen() || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target, inside = (sel) => t && t.closest && t.closest(sel);
    if (inside('input, textarea, select, [contenteditable], .carousel, .lightbox') || $('#lightbox.open')) return;
    if (e.key === 'Escape') { if (touring) endTour(true); else stageHide(); return; }
    if (!touring) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); tourGo(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); tourGo(-1); }
    else if (e.key === ' ' && !inside('button, a')) { e.preventDefault(); toggleTour(); }
    else if (/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End)$/.test(e.key)) pauseTour('scroll');
  });
  // The visitor scrolls the page themselves: pause (▶ takes them back to where we were)
  const tookOver = (e) => {
    if (!touring || tour.paused || performance.now() < autoScrollUntil) return;
    if (e.target && e.target.closest && e.target.closest('.chat')) return;       // scrolling the card itself is fine
    pauseTour('scroll');
  };
  addEventListener('wheel', tookOver, { passive: true });
  addEventListener('touchmove', tookOver, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!touring) return;
    if (document.hidden) { if (!tour.paused) pauseTour('hidden'); } else if (tour.paused && tour.why === 'hidden' && !tour.suspended) resumeTour();
  });

  /* ---------- Singing: little songs of his own, on a tiny synth (Web Audio), the words in his speech bubble ----------
     One note per word: each word lights up in his bubble as he sings it and his mouth moves with it, while he sways
     to the beat, changes colour line by line and puffs out music notes. A browser only lets a page make a sound
     right after a click, tap or key, so the sound is switched on the moment the visitor asks (audioUnlock); without
     that he still sings, silently. The × on his bubble, opening the chat or leaving the tab stops the song. */
  const F1 = String(FIRST).split(/\s+/)[0], B1 = BOT_NAME.split(/\s+/)[0];      // one word each, so they fit one note
  // [the words, the tune: a note and its length in beats for each word]; one chord per bar of 4 beats
  const SONGS = [
    { title: 'Broom Ride', emoji: '🧹', bpm: 126, chords: 'C G Am F C G F C', lines: [
      ['Up on my broom, I zoom through the sky,', 'E4/.5 G4/.5 A4/1 C5/2 B4/.5 D5/1 B4/.5 A4/.5 G4/1.5'],
      ['Over the pixels, waving hi!', 'A4/1 C5/.5 E5/2.5 D5/1.5 C5/2.5'],
      ['Loop-de-loop and round I go,', 'E5/1.5 D5/.5 C5/2 B4/1 D5/3'],
      ['Thanks for watching my little show!', 'A4/.5 A4/.5 C5/1.5 D5/.5 E5/1 C5/4']] },
    { title: 'Scroll On Down', emoji: '📜', bpm: 116, chords: 'G D Em C G D C G', lines: [
      ['Scroll on down and take a look,', 'B4/.5 B4/.5 D5/1 B4/.5 A4/.5 G4/1 A4/4'],
      [`${F1}'s work is an open book!`, 'B4/1.5 G4/.5 E4/.5 G4/.5 B4/1 C5/4'],
      ['Skills and projects, side by side,', 'D5/1 B4/.5 D5/2.5 F#5/1 E5/1 D5/2'],
      ["Hop on board, I'll be your guide!", 'E5/.5 E5/.5 E5/1 D5/.5 C5/.5 B4/1 G4/4']] },
    { title: 'Kumusta Ka', emoji: '👋', bpm: 112, chords: 'F C Dm Bb F C Bb F', lines: [
      ['Kumusta ka, kaibigan ko?', 'A4/1.5 C5/.5 F5/2 E5/4'],
      [`Ako si ${B1}, gabay mo!`, 'D5/1 C5/.5 A4/2.5 Bb4/1.5 D5/2.5'],
      ["Tara na't libutin natin", 'C5/1 A4/1 C5/2 G4/4'],
      [`Ang portfolio ni ${F1}!`, 'F4/1 Bb4/2 D5/1 F5/4']] },
    { title: 'Bug Blues', emoji: '🐛', bpm: 104, chords: 'Am Dm Am E Am Dm E Am', lines: [
      ['I wrote some code, it ran just fine,', 'E4/.5 A4/.5 A4/.5 C5/1.5 B4/.5 A4/.5 C5/1 A4/3'],
      ['Then came a bug on line ninety-nine…', 'E5/.5 E5/.5 D5/.5 C5/1.5 B4/.5 A4/.5 G#4/4'],
      ['I fixed it once, I fixed it twice,', 'A4/.5 C5/.5 A4/.5 E5/1.5 D5/.5 C5/.5 A4/.5 D5/3.5'],
      ["Now it compiles, oh, that's nice!", 'E5/1 D5/.5 B4/1.5 G#4/1 C5/1 A4/3']] }
  ];
  const PITCH = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const acc = (s) => (s === '#' ? 1 : s === 'b' ? -1 : 0);
  const midiOf = (n) => { const m = /^([A-G])([#b]?)(\d)$/.exec(n || ''); return m ? 12 * (+m[3] + 1) + PITCH[m[1]] + acc(m[2]) : 72; };
  const mhz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  function chordOf(name) {                           // 'Am' → a bass note and three notes to strum
    const m = /^([A-G])([#b]?)(m?)/.exec(name || 'C') || ['', 'C', '', ''];
    const pc = (PITCH[m[1]] + acc(m[2]) + 12) % 12;
    const bass = 48 + pc > 56 ? 36 + pc : 48 + pc;   // A2…G#3: low, but a phone speaker still plays it
    const root = 55 + ((pc + 5) % 12);               // G3…F#4: the middle of the keyboard
    return { bass, pad: [root, root + (m[3] ? 3 : 4), root + 7] };
  }
  function buildSong(def) {
    const spb = 60 / def.bpm, words = [];
    let beat = 4;                                    // a bar of music before he starts
    def.lines.forEach(([text, tune], line) => {
      const ns = tune.split(/\s+/).map((x) => x.split('/'));
      text.split(/\s+/).filter(Boolean).forEach((w, k) => {
        const n = ns[k] || ns[ns.length - 1], beats = ns[k] ? Number(n[1]) || 1 : 0.5;   // (a longer name: quick extra notes)
        words.push({ at: beat * spb, dur: beats * spb, midi: midiOf(n[0]), line, first: k === 0 });
        beat += beats;
      });
    });
    const bars = Math.ceil(beat / 4) + 1;            // and a last chord to end on
    return { spb, words, bars, chords: def.chords.split(' '), end: bars * 4 * spb + 0.2, lyrics: def.lines.map((l) => l[0]).join('\n') };
  }

  /* Songs written on the spot: words (from Claude, or his own fill-in-the-blank lyrics below) and a tune he composes
     for them. Each mood has a key, a tempo and chords; the tune has one note per word, two bars a line, a chord note on
     the strong beats, little steps between, and it ends back home on the key note. All of it original. */
  const SONG_KEYS = {
    happy: { bpm: 124, chords: 'C G Am F C F G C', tonic: 'C', emoji: '😄' }, love: { bpm: 96, chords: 'F Dm Bb C F Dm Bb F', tonic: 'F', emoji: '💚' },
    sad: { bpm: 84, chords: 'Am F C G Am Dm E Am', tonic: 'A', minor: true, emoji: '🥺' }, hype: { bpm: 138, chords: 'Em C G D Em C D Em', tonic: 'E', minor: true, emoji: '🔥' },
    rock: { bpm: 144, chords: 'A D E A A D E A', tonic: 'A', emoji: '🎸' }, chill: { bpm: 90, chords: 'D Bm G A D Bm G D', tonic: 'D', emoji: '😎' },
    lullaby: { bpm: 72, chords: 'F Bb F C F Bb C F', tonic: 'F', emoji: '🌙' }, funny: { bpm: 132, chords: 'C F G C C F G C', tonic: 'C', emoji: '🤪' },
    birthday: { bpm: 120, chords: 'G C D G G C D G', tonic: 'G', emoji: '🎂' }
  };
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const nameOf = (m) => NOTE_NAMES[m % 12] + (Math.floor(m / 12) - 1);
  function rhythm(n) {                               // beats for n words: about two bars, the last word held
    if (n <= 1) return [4];
    let last = Math.min(4, Math.max(1.5, 8 - (n - 1)));
    const k = n - 1, halves = Math.max(k, Math.round((8 - last) * 2)), base = Math.floor(halves / k), extra = halves - base * k;
    const d = Array.from({ length: k }, (_, i) => (base + Math.floor(((i + 1) * extra) / k) - Math.floor((i * extra) / k)) / 2);
    const sum = d.reduce((a, b) => a + b, 0) + last;
    last += (4 - (sum % 4)) % 4;                     // (every line fills whole bars)
    return d.concat(last);
  }
  function composeSong(song) {
    const mood = SONG_KEYS[song.mood] ? song.mood : 'happy', K = SONG_KEYS[mood], chords = K.chords.split(' ');
    const home = (PITCH[K.tonic[0]] + acc(K.tonic[1] || '') + 12) % 12, steps = K.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
    const scale = [];
    for (let m = 62; m <= 79; m++) if (steps.includes((m - home + 120) % 12)) scale.push(m);      // D4…G5: his range
    const near = (list, to) => list.reduce((b, m) => (Math.abs(m - to) < Math.abs(b - to) || (Math.abs(m - to) === Math.abs(b - to) && Math.random() < 0.5) ? m : b), list[0]);
    let beat = 4, prev = near(scale, 69);
    const lines = song.lines.map((text, li) => {
      const words = text.split(/\s+/).filter(Boolean), durs = rhythm(words.length), end = li === song.lines.length - 1;
      const tune = durs.map((d, k) => {
        const bar = Math.floor(beat / 4), pcs = chordOf(chords[(bar - 1 + chords.length) % chords.length]).pad.map((m) => m % 12);
        const tones = scale.filter((m) => pcs.includes(m % 12));
        let m;
        if (k === durs.length - 1) m = near(end ? scale.filter((x) => (x - home + 120) % 12 === 0) : tones, prev);   // the end of a line
        else if (beat % 2 === 0) m = near(tones.filter((x) => x !== prev).length ? tones.filter((x) => x !== prev) : tones, prev);   // strong beats
        else {                                       // in between: a step or two, up in the first half of the line, down after
          const i = scale.indexOf(near(scale, prev)), dir = (k < durs.length / 2 ? 1 : -1) * (Math.random() < 0.25 ? -1 : 1);
          m = scale[clamp(i + dir * (Math.random() < 0.7 ? 1 : 2), 0, scale.length - 1)];
        }
        prev = m;
        beat += d;
        return nameOf(m) + '/' + d;
      });
      return [words.join(' '), tune.join(' ')];
    });
    return { title: song.title, emoji: K.emoji, bpm: K.bpm, chords: K.chords, lines, own: true };
  }
  // A song from Claude ({ title, mood, lines }) → one he can sing, or null if it isn't one
  function songDef(s) {
    if (!s || typeof s !== 'object' || typeof s.title !== 'string' || !Array.isArray(s.lines)) return null;
    const lines = s.lines.filter((l) => typeof l === 'string' && l.trim()).slice(0, 6).map((l) => clip(l.replace(/\s+/g, ' '), 80));
    return lines.length >= 2 ? composeSong({ title: clip(s.title, 40) || 'A Little Song', mood: String(s.mood || '').toLowerCase(), lines }) : null;
  }
  // His own lyrics when Claude isn't there: a few lines per mood with the topic filled in (original, all of them)
  const LYRICS = {
    happy: [['Oh {T}, you make my circuits glow,', 'Every day with you is a happy show!', 'Beep boop, I sing it loud and clear,', "{T}, {T}, I'm so glad you're here!"],
      ["Wake up, wake up, it's a {T} kind of day,", 'Bright and shiny in every way,', 'I spin my broom and I twirl around,', '{T} is the best thing I have found!']],
    love: [['Every little beep is a song for {T},', 'You light up my screen like a sunny beam,', 'If I had a heart, it would glow bright green,', "{T}, you're the sweetest thing I've seen!"]],
    sad: [['Rainy pixels falling down,', 'Thinking of {T} all over town,', 'My little lights are dim and blue,', 'But {T}, I still sing it through.']],
    hype: [['Turn it up, here comes {T}!', 'Hands in the air, now jump with me!', 'Beep beep boom, we light the floor,', '{T}, {T}, we want more!']],
    rock: [['Plug me in and crank it high,', "{T}, we're gonna touch the sky!", 'Strum my broom like a big guitar,', "{T}, you're a rock and roll star!"]],
    chill: [['Kick back slow, no need to rush,', 'Thinking of {T}, soft and hushed,', 'Floating on my broom so free,', 'Just {T}, the breeze and me.']],
    lullaby: [['Close your eyes, the stars are bright,', 'Dream of {T} all through the night,', 'I will hum a soft beep-boo,', "Sleep tight now, I'll watch over you."]],
    funny: [['I tried to dance with {T} today,', 'My circuits sparked and ran away!', 'Beep boop bop, what a silly scene,', 'The goofiest robot you have ever seen!']],
    birthday: [["Beep beep hooray, it's a special day,", 'Happy birthday, {T}, hip hip hooray!', 'Candles glowing, make a wish come true,', 'This little robot sings just for you!']]
  };
  const LYRICS_FIL = {
    happy: [['Ang saya-saya, {T} ang dala,', 'Para kang araw sa umaga!', 'Beep boop, kumakanta ako,', '{T}, {T}, ikaw ang gusto ko!']],
    love: [['Bawat beep ko ay para sa {T},', 'Puso kong robot ay sumasaya,', 'Lilipad ako sa langit na bughaw,', '{T}, ikaw ang aking sinta.']],
    sad: [['Umuulan sa aking screen,', 'Naaalala ko ang {T},', 'Malungkot man ang ilaw ko,', 'Kakanta pa rin ako, {T}.']],
    hype: [['Lakasan mo, eto na ang {T}!', 'Itaas ang kamay, sabay-sabay tayo!', 'Beep beep boom, sayaw sa sahig,', '{T}, {T}, ang ingay ng daigdig!']],
    rock: [['Isaksak mo at lakasan pa,', '{T}, abot natin ang tala!', 'Gitara ko ay walis ko,', '{T}, rock star ka sa puso ko!']],
    chill: [['Dahan-dahan lang, chill lang tayo,', 'Kasama ang {T}, ang saya ko,', 'Lumulutang sa walis ko,', '{T}, hangin, at ako.']],
    lullaby: [['Pikit na ang mata, bituin ay maliwanag,', 'Mangarap ng {T} buong magdamag,', 'Hihimig ako ng beep-boo,', 'Tulog na, nandito lang ako.']],
    funny: [['Sinayaw ko ang {T} kanina,', 'Nag-spark ang circuits, nagwala!', 'Beep boop bop, nakakatawa,', 'Ang kulit kong robot, ha-ha-ha!']],
    birthday: [['Beep beep hooray, espesyal na araw,', 'Maligayang kaarawan, {T}, ikaw!', 'Hipan ang kandila, humiling ka,', 'Kumakanta ang robot para sa iyo talaga!']]
  };
  const SONG_TOPIC = { happy: 'sunshine', love: 'you', sad: 'the rain', hype: 'the party', rock: 'world', chill: 'you', lullaby: 'sweet things', funny: 'a sandwich', birthday: 'friend' };
  const SONG_TOPIC_FIL = { happy: 'araw', love: 'mahal ko', sad: 'ulan', hype: 'party', rock: 'mundo', chill: 'barkada', lullaby: 'buwan', funny: 'sandwich', birthday: 'kaibigan' };
  const SONG_TITLE = { happy: 'A Song for', love: 'Beeps for', sad: 'Blues for', hype: 'Hype for', rock: 'Rockin’ for', chill: 'Chillin’ with',
    lullaby: 'Lullaby for', funny: 'Silly Song for', birthday: 'Birthday Beeps for' };
  function writeSong(topic, mood, fil) {
    const m = SONG_KEYS[mood] ? mood : 'happy', T = topic || (fil ? SONG_TOPIC_FIL : SONG_TOPIC)[m];
    const lines = pick((fil ? LYRICS_FIL : LYRICS)[m]).map((l) => { const s = l.split('{T}').join(T); return s.charAt(0).toUpperCase() + s.slice(1); });
    const name = T.replace(/\b\w/g, (c) => c.toUpperCase());
    return { title: fil ? `Awit para sa ${name}` : `${SONG_TITLE[m]} ${name}`, mood: m, lines };
  }

  let actx = null, noiseBuf = null, audioRestTimer = 0, songTok = 0;
  function audioUnlock() {                           // inside the visitor's click, tap or key press
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!actx) actx = new AC();
      clearTimeout(audioRestTimer);
      if (actx.state !== 'running' && actx.resume) actx.resume().catch(() => {});
      const b = actx.createBuffer(1, 1, 22050), s = actx.createBufferSource();   // older iPhones: a silent blip unmutes it
      s.buffer = b;
      s.connect(actx.destination);
      s.start(0);
    } catch (e) { actx = null; }
  }
  // The sound engine sleeps a little after the song, so an idle page keeps no audio running
  // (not while a dance beat plays, nor while a song he was asked for is still being written)
  let songAskedAt = -1e9;
  const audioRest = () => {
    clearTimeout(audioRestTimer);
    audioRestTimer = setTimeout(() => {
      if (!song && !beat && performance.now() - songAskedAt > 20000 && actx && actx.state === 'running') actx.suspend().catch(() => {});
    }, 2500);
  };
  function tone(s, at, f, dur, type, vol, dest, o = {}) {
    const osc = actx.createOscillator(), g = actx.createGain(), a = o.attack || 0.012, rel = Math.min(o.release || 0.07, dur * 0.5);
    osc.type = type;
    osc.frequency.setValueAtTime(f, at);
    if (o.vibrato) {                                 // a little wobble on his longer notes
      const lfo = actx.createOscillator(), depth = actx.createGain();
      lfo.frequency.value = 5.5;
      depth.gain.value = f * 0.007;
      lfo.connect(depth);
      depth.connect(osc.frequency);
      lfo.start(at + Math.min(0.15, dur * 0.4));
      lfo.stop(at + dur + 0.05);
      s.nodes.push(lfo);
    }
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + a);
    g.gain.setValueAtTime(vol, Math.max(at + a, at + dur - rel));
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(at);
    osc.stop(at + dur + 0.03);
    s.nodes.push(osc);
  }
  function hat(s, at, dest) {                        // a soft tick of noise on the off-beats
    if (!noiseBuf) {
      noiseBuf = actx.createBuffer(1, Math.floor(actx.sampleRate * 0.05), actx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = actx.createBufferSource(), hp = actx.createBiquadFilter(), g = actx.createGain();
    src.buffer = noiseBuf;
    hp.type = 'highpass';
    hp.frequency.value = 7000;
    g.gain.setValueAtTime(0.028, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.045);
    src.connect(hp);
    hp.connect(g);
    g.connect(dest);
    src.start(at);
    src.stop(at + 0.05);
    s.nodes.push(src);
  }
  // The whole song is scheduled at once on the audio clock: his voice (a soft square wave), an oom-pah bass,
  // chord stabs on beats 2 and 4, and a tick on every off-beat
  function playSong(s, t0) {
    const sg = s.sg, spb = sg.spb;
    s.master = actx.createGain();
    s.master.gain.value = 0.42;
    s.master.connect(actx.destination);
    const voice = actx.createGain(), wob = actx.createOscillator(), depth = actx.createGain(), lp = actx.createBiquadFilter();
    voice.gain.value = 0.8;                          // his singing voice has the same little robot warble as his beeps
    wob.frequency.value = WARBLE_HZ;
    depth.gain.value = 0.2;
    wob.connect(depth);
    depth.connect(voice.gain);
    lp.type = 'lowpass';
    lp.frequency.value = 2300;
    voice.connect(lp);
    lp.connect(s.master);
    wob.start(t0);
    wob.stop(t0 + sg.end + 0.3);
    s.nodes.push(wob);
    sg.words.forEach((w) => tone(s, t0 + w.at, mhz(w.midi), Math.max(0.09, w.dur * 0.9), 'square', 0.075, voice, { vibrato: w.dur > 0.45 }));
    for (let k = 0; k < sg.bars; k++) {
      const last = k === sg.bars - 1, c = chordOf(last ? sg.chords[sg.chords.length - 1] : sg.chords[Math.max(0, k - 1) % sg.chords.length]);
      const at = t0 + k * 4 * spb, fifth = c.bass + 7 > 57 ? c.bass - 5 : c.bass + 7;
      if (last) {                                    // the big finish: one long chord
        tone(s, at, mhz(c.bass), 3 * spb, 'triangle', 0.2, s.master, { release: 0.6 });
        c.pad.forEach((m) => tone(s, at, mhz(m), 3.4 * spb, 'triangle', 0.05, s.master, { attack: 0.03, release: 1 }));
        break;
      }
      tone(s, at, mhz(c.bass), 1.4 * spb, 'triangle', 0.2, s.master);
      tone(s, at + 2 * spb, mhz(fifth), 0.9 * spb, 'triangle', 0.15, s.master);
      [1, 3].forEach((b) => c.pad.forEach((m) => tone(s, at + b * spb, mhz(m), 0.45 * spb, 'triangle', 0.04, s.master)));
      [0.5, 1.5, 2.5, 3.5].forEach((b) => hat(s, at + b * spb, s.master));
    }
  }
  const SING_FEEL = ['happiness', 'delight', 'excitement', 'affection'];
  const SING_POSE = ['', 'wave', 'cheer', 'hug'];
  const SING_HUE = ['sun', 'pink', 'sky', 'lime'];
  const songClock = (s) => (s.audio ? actx.currentTime - s.t0 : (performance.now() - s.p0) / 1000);
  async function sing(k) {
    const tok = ++songTok;
    stopSong();
    if (touring) endTour(true);                      // asked for a song mid-tour: the song wins
    if (isOpen()) {                                  // he comes out of the chat to sing
      await wait(sheet() ? 700 : 450);
      if (tok !== songTok) return;
      if (isOpen()) close(false);
    }
    if (asleep) wake(true);
    if (mode === 'play' || mode === 'peek' || mode === 'perched') { clearPerch(); goHome(); }
    for (let i = 0; i < 30 && (anim || mode === 'docked'); i++) {      // until he's back in his corner
      await wait(60);
      if (tok !== songTok) return;
    }
    if (tok !== songTok || mode === 'drag' || mode === 'fling') return;
    let def = k && typeof k === 'object' ? k : null;  // a song written just now (by Claude or his composer)…
    if (!def) { songAt = (k >= 0 ? k : 0) % SONGS.length; def = SONGS[songAt]; }   // …or one of his own ("another song" goes on from it)
    const sg = buildSong(def);
    const s = { tok, sg, def, i: 0, bar: -1, raf: 0, cur: null, nodes: [], audio: false };
    song = s;                                        // (first: his bubble leaves a song's words to singFrame)
    stageShow({ mode: 'sing', step: `🎤 ${BOT_NAME} sings`, title: `${def.emoji} ${def.title}`, text: sg.lyrics, instant: reduceMotion,
      chips: def.own ? [{ label: '🔁 Sing it again', reply: () => hSingDef(def), sing: true }, sayChip('🎵 Another song', 'Sing another song'), sayChip('💃 Dance!', 'Dance')]
        : [{ label: '🎵 Another song', reply: () => hSing(), sing: true }, sayChip('💃 Dance!', 'Dance'), sayChip('😄 Tell me a joke', 'Tell me a joke')] });
    root.classList.add('singing');
    s.mic = summon('🎤');                            // a microphone for the show
    clearTimeout(audioRestTimer);
    await wait(380);                                 // his bubble pops out first
    if (song !== s) return;
    if (actx && actx.state === 'suspended') await Promise.race([actx.resume().catch(() => {}), wait(300)]);   // (it dozed off while Claude wrote)
    if (song !== s) return;
    s.audio = !!actx && actx.state === 'running';    // no sound allowed (yet): he sings silently
    if (s.audio) {
      s.t0 = actx.currentTime + 0.08;
      try { playSong(s, s.t0); } catch (err) { console.error('[chatbot]', err); s.audio = false; }
    }
    if (!s.audio) s.p0 = performance.now();
    singFrame();
  }
  function singFrame() {
    const s = song;
    if (!s) return;
    s.raf = 0;
    const t = songClock(s), W = s.sg.words;
    while (s.i < W.length && t >= W[s.i].at) {      // the words he's got to: each lights up as he sings it
      const w = W[s.i], el = typeQ[s.i];
      if (s.cur) s.cur.classList.remove('now');
      if (el && el !== ASK) {
        el.classList.add('on', 'now');
        s.cur = el;
        const b = stageBody.getBoundingClientRect(), r = el.getBoundingClientRect();   // keep the line he's on in view
        if (r.bottom > b.bottom - 4) stageBody.scrollTop += r.bottom - b.bottom + 8;
      }
      flap(w.dur * 1000);
      if (w.first) {                                 // a new line: a new feeling, pose and colour
        const ms = (((W.find((x) => x.line === w.line + 1) || { at: s.sg.end }).at) - w.at) * 1000;
        emote(SING_FEEL[w.line % 4], ms + 400);
        setPose(SING_POSE[w.line % 4], ms);
        holdHue(SING_HUE[w.line % 4], 60000);
      }
      typeI = ++s.i;
    }
    const bar = Math.floor(t / (4 * s.sg.spb));
    if (bar !== s.bar && bar >= 0 && bar < s.sg.bars - 1) {   // every bar: a sway to the beat and a note in the air
      s.bar = bar;
      const d = bar % 2 ? 7 : -7;
      moveFx([{ transform: 'none' }, { transform: `rotate(${d}deg) translateY(-3px)` }, { transform: 'none' }],
        { duration: 4 * s.sg.spb * 1000, easing: 'ease-in-out' });
      puff(['🎵', '🎶', '♪'], 2);
    }
    if (t >= s.sg.end) { singDone(s); return; }
    s.raf = requestAnimationFrame(singFrame);
  }
  function singDone(s) {                             // the end: a bow, applause, and what next
    if (song !== s) return;
    song = null;
    root.classList.remove('singing');
    unsummon(s.mic);
    if (s.cur) s.cur.classList.remove('now');
    typeQ.forEach((w) => { if (w !== ASK) w.classList.add('on'); });
    typeI = typeQ.length;
    setPose('');
    setMood('gratitude', 3500);
    moveFx(MOTIONS.bow[0], { duration: MOTIONS.bow[1], easing: 'ease-in-out' });
    puff(['👏', '💚', '✨'], 4);
    shout(pick(['Thank you, thank you! 🙇', 'Encore? 🎤', "You've been a great audience! 💚"]), 1800);
    stageStep.textContent = '🎤 Thank you!';
    sayAuto = true;                                  // the bubble goes by itself once you've had a look
    typeEnd();
    setTimeout(() => { if (!song) releaseHue(); }, 1500);
    audioRest();
  }
  function stopSong() {
    const s = song;
    if (!s) return;
    song = null;
    cancelAnimationFrame(s.raf);
    root.classList.remove('singing');
    unsummon(s.mic);
    if (s.cur) s.cur.classList.remove('now');
    if (s.master && actx) {                          // a quick fade, then everything still to come is called off
      const now = actx.currentTime;
      try {
        s.master.gain.cancelScheduledValues(now);
        s.master.gain.setValueAtTime(s.master.gain.value, now);
        s.master.gain.linearRampToValueAtTime(0.0001, now + 0.12);
      } catch (e) { /* already gone */ }
      s.nodes.forEach((n) => { try { n.stop(now + 0.15); } catch (e) { /* already stopped */ } });
      setTimeout(() => { try { s.master.disconnect(); } catch (e) { /* already gone */ } }, 400);
    }
    setPose('');
    releaseHue();
    audioRest();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && song) stageHide(); });

  /* ---------- His voice: a cute little robot's beeps and boops ----------
     Each word is one soft beep that hops between notes of a happy scale (no sliding, like a tiny robot), with a gentle
     robotic warble on top: one per word in his speech bubble, a short burst for a chat message, a rising "bee-boo-bip!"
     when he says hello and a "bip-bip-bip" giggle when he's tickled. Questions hop up at the end, full stops hop down.
     A few sound effects go with his tricks (sfx: a glitch, a boost, a boing, a ta-da…). A browser only lets a page make
     a sound after the visitor's first click, tap or key, so until then he talks silently. 🔊 in the chat or his bubble
     (or "mute" / "unmute") switches it, and the choice is remembered on this device. No beeps while he sings (that's
     his voice already) or while the tab is hidden. */
  const VOICE_KEY = 'portfolio-chat-voice';
  let voiceOn = (() => { try { return localStorage.getItem(VOICE_KEY) !== 'off'; } catch (e) { return true; } })();
  let voiceOut = null, voiceStep = 2;
  const VOICE_GAIN = 0.036;                          // (measured: about 1 dB softer than his old chirps; a song plays at 0.42)
  const HEAR = ['pointerdown', 'pointerup', 'touchend', 'keydown'];
  function hear() {                                  // the visitor's first click, tap or key: sound is allowed from now on
    if (!voiceOn) return;
    audioUnlock();
    if (!actx) return;
    const ok = () => { HEAR.forEach((t) => removeEventListener(t, hear, true)); audioRest(); };
    if (actx.state === 'running') ok();
    else actx.resume().then(() => { if (actx && actx.state === 'running') ok(); }).catch(() => {});
  }
  HEAR.forEach((t) => addEventListener(t, hear, true));
  // His beeps → a robotic warble (the level wobbles 62 times a second) → a low-pass that keeps it soft → the speakers
  const WARBLE_HZ = 62;
  function voiceBus() {
    if (voiceOut && voiceOut.ctx === actx) return voiceOut.inp;
    const ring = actx.createGain(), wob = actx.createOscillator(), depth = actx.createGain();
    const lp = actx.createBiquadFilter(), g = actx.createGain();
    ring.gain.value = 0.72;                          // 0.72 ± 0.28: a light robot buzz, not a harsh one
    wob.frequency.value = WARBLE_HZ;
    depth.gain.value = 0.28;
    wob.connect(depth);
    depth.connect(ring.gain);
    lp.type = 'lowpass';
    lp.frequency.value = 2000;
    g.gain.value = VOICE_GAIN;
    ring.connect(lp);
    lp.connect(g);
    g.connect(actx.destination);
    wob.start();
    voiceOut = { ctx: actx, inp: ring, out: g, wob };
    return ring;
  }
  // A soft, round wave with a hint of buzz (odd harmonics, like a little square wave with its edges sanded off)
  let beepWave = null;
  function beepTone() {
    if (!beepWave || beepWave.ctx !== actx) beepWave = { ctx: actx, w: actx.createPeriodicWave(new Float32Array([0, 0, 0, 0, 0, 0]), new Float32Array([0, 1, 0, 0.2, 0, 0.07])) };
    return beepWave.w;
  }
  /** One beep: f Hz for dur s; with step it hops to f × step a little over halfway through (a robot's "boo-BIP"). */
  function beep(at, f, dur, vol, step, dest) {
    const o = actx.createOscillator(), g = actx.createGain();
    try { o.setPeriodicWave(beepTone()); } catch (e) { o.type = 'triangle'; }
    o.frequency.setValueAtTime(f, at);
    if (step && step !== 1) o.frequency.setValueAtTime(f * step, at + dur * 0.55);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.006);
    g.gain.setValueAtTime(vol, at + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, at + dur);
    o.connect(g);
    g.connect(dest || voiceBus());
    o.start(at);
    o.stop(at + dur + 0.02);
  }
  // A breath of noise that slides from one pitch to another: a brush on canvas, water, something flying past
  let hiss = null;
  function noise(at, dur, vol, f0, f1, q) {
    if (!hiss || hiss.sampleRate !== actx.sampleRate) {
      hiss = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
      const d = hiss.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = actx.createBufferSource(), bp = actx.createBiquadFilter(), g = actx.createGain();
    src.buffer = hiss;
    bp.type = 'bandpass';
    bp.Q.value = q || 1;
    bp.frequency.setValueAtTime(f0, at);
    bp.frequency.exponentialRampToValueAtTime(f1, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(actx.destination);
    src.start(at, Math.random() * 0.5);
    src.stop(at + dur + 0.02);
  }
  function glide(at, f0, f1, dur, vol, type) {       // a note that slides: a whistle, a thud
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g);
    g.connect(actx.destination);
    o.start(at);
    o.stop(at + dur + 0.02);
  }
  // Sound effects for his tricks: a list of [delay s, Hz, length s, volume, hop] beeps, or (for the odd ones) a function
  // of the audio time that makes its own sound and may give back some beeps too
  const SFX = {
    key: (t) => { noise(t, 0.03, 0.05, rnd(2600, 3600), 1700, 1.5); glide(t, rnd(900, 1200), 420, 0.025, 0.02); },
    swish: (t) => { noise(t, 0.2, 0.05, 1300, 3400, 1.2); },
    whoosh: (t) => { noise(t, 0.36, 0.09, 420, 2600, 1.4); },
    splash: (t) => { noise(t, 1.1, 0.09, 3000, 420, 0.7); [0.1, 0.24, 0.42, 0.66].forEach((d) => glide(t + d, rnd(420, 700), rnd(900, 1500), 0.07, 0.03)); },
    thud: (t) => { glide(t, 165, 48, 0.17, 0.2); noise(t, 0.05, 0.04, 700, 200, 0.8); },
    tock: (t) => { glide(t, 640, 260, 0.05, 0.07); },
    creak: (t) => { glide(t, 150, 215, 0.2, 0.05, 'triangle'); glide(t + 0.22, 190, 280, 0.2, 0.05, 'triangle'); },
    whistle: (t) => { glide(t, 1300, 2300, 0.24, 0.05); glide(t + 0.28, 2300, 1250, 0.36, 0.05); },
    beepboop: [[0, 880, 0.07, 0.06], [0.09, 659, 0.1, 0.06, 1.335]],
    glitch: () => [0, 1, 2, 3, 4, 5].map((i) => [i * 0.045, 300 + Math.random() * 1400, 0.035, 0.05]),
    boost: [[0, 523, 0.06, 0.05], [0.06, 659, 0.06, 0.05], [0.12, 784, 0.06, 0.055], [0.18, 1047, 0.16, 0.06, 1.335]],
    boing: [[0, 392, 0.09, 0.06, 2], [0.12, 523, 0.09, 0.05, 2]],
    tada: [[0, 784, 0.08, 0.055], [0.1, 1047, 0.08, 0.055], [0.2, 1319, 0.24, 0.06, 1.335]],
    purr: () => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i * 0.06, i % 2 ? 330 : 349, 0.055, 0.035]),
    sad: [[0, 659, 0.14, 0.05, 0.94], [0.17, 523, 0.14, 0.05, 0.94], [0.34, 392, 0.3, 0.05, 0.89]],
    pop: [[0, 1175, 0.05, 0.05, 1.5]],
    error: [[0, 220, 0.16, 0.055], [0.2, 185, 0.26, 0.055]],
    bwomp: [[0, 294, 0.12, 0.06, 0.75], [0.14, 220, 0.3, 0.06, 0.75]]
  };
  function sfx(name) {
    const f = SFX[name];
    if (!f) return;
    voiceGo((t) => (typeof f === 'function' ? f(t) || [] : f).forEach(([d, hz, dur, vol, step]) => beep(t + d, hz, dur, vol, step)));
  }
  function voiceGo(play) {                           // play(t): his sounds, scheduled from audio time t
    if (!voiceOn || !actx || song || document.hidden) return;
    const go = () => {
      if (!voiceOn || song || !actx || actx.state !== 'running') return;
      try { play(actx.currentTime + 0.02); } catch (e) { return; }
      audioRest();                                   // (the sound engine sleeps again once he's quiet)
    };
    if (actx.state === 'running') go();
    else actx.resume().then(go).catch(() => {});
  }
  const voiced = (w) => /[\p{L}\p{N}]/u.test(w);       // an emoji or a dash on its own: no sound (any language's letters: a sound)
  // The end of a sentence: the last beep hops up a fourth for ?, up a fifth for !, down a fourth for .
  const endOf = (s) => (/[?？][^\p{L}\p{N}]*$/u.test(s) ? 1.335 : /[!！][^\p{L}\p{N}]*$/u.test(s) ? 1.5 : /[.…。][^\p{L}\p{N}]*$/u.test(s) ? 0.75 : 0);
  const BEEPS = [587, 659, 784, 880, 1047, 1175];   // D5 E5 G5 A5 C6 D6: a happy five-note scale, so it always sounds sweet
  function nextPitch() {                             // he hops around the scale from word to word, like talking
    voiceStep = Math.max(0, Math.min(BEEPS.length - 1, voiceStep + Math.round(Math.random() * 2.6 - 1.3)));
    return BEEPS[voiceStep];
  }
  function voiceWord(word, ms) {                     // one word in his speech bubble
    if (!voiced(word)) return;
    const end = endOf(word);
    voiceGo((t) => beep(t, nextPitch(), end ? 0.12 : Math.max(0.05, Math.min(0.08, ms / 2000)), 0.07, end || 1));
  }
  function voiceTalk(text) {                         // a chat message or a quick bubble: a short burst of beeps
    const words = String(text || '').split(/\s+/).filter(voiced);
    if (!words.length) return;
    const end = endOf(String(text).trim()) || 0.75;
    voiceGo((t) => {
      const n = Math.max(2, Math.min(7, Math.round(words.length / 2.5)));
      for (let i = 0; i < n; i++) {
        const last = i === n - 1, dur = last ? 0.12 : 0.06;
        beep(t, nextPitch(), dur, 0.07, last ? end : 1);
        t += dur + 0.045;                            // (an even rhythm: a robot keeps time)
      }
    });
  }
  function voiceHello() {                            // "bee-boo-bip!"
    voiceGo((t) => { beep(t, 784, 0.07, 0.065); beep(t + 0.1, 1047, 0.07, 0.065); beep(t + 0.2, 1175, 0.16, 0.07, 1.335); });
  }
  function voiceGiggle() {                           // "bip-bip-bip-bip"
    voiceGo((t) => [1319, 1175, 1047, 880].forEach((f, i) => beep(t + i * 0.075, f, 0.05, 0.06)));
  }
  function setVoice(on) {
    voiceOn = !!on;
    try { if (voiceOn) localStorage.removeItem(VOICE_KEY); else localStorage.setItem(VOICE_KEY, 'off'); } catch (e) { /* private mode */ }
    if (!voiceOn && voiceOut) {                      // hush now, mid-word too
      try { voiceOut.out.disconnect(); voiceOut.wob.stop(); } catch (e) { /* already gone */ }
      voiceOut = null;
    }
    if (!voiceOn && (talkReading || talkBusy)) { talkStop(); typeOn(); }   // no reading out loud either
    paintVoice();
    return voiceOn;
  }
  function paintVoice() {                            // the 🔊 / 🔇 buttons in the chat header and on his speech bubble
    $$('[data-chat="voice"], [data-stage="voice"]', root).forEach((b) => {
      b.innerHTML = voiceOn ? ICON.sound : ICON.muted;
      b.setAttribute('aria-pressed', String(voiceOn));
      b.title = voiceOn ? 'Sound on (click to mute)' : 'Sound off (click to unmute)';
    });
  }
  function toggleVoice() {                           // inside the click, so the sound can start right away
    track('feature', voiceOn ? 'mute' : 'unmute');
    if (setVoice(!voiceOn)) { audioUnlock(); voiceHello(); }
  }
  paintVoice();

  /* ---------- Listen mode: he reads everything out loud ----------
     🎧 on his speech bubble or in the chat (or "read it to me" / "stop reading") and he speaks instead of chirping:
     the tour, the section explanations and chat replies. It's the browser's own text-to-speech (free, and it runs on
     the device), in a boy's voice where the device has one, pitched up a little. The words in his bubble come out as
     he says them, and the tour waits until he has finished each stop. Off by default; the choice is remembered on
     this device, and 🔊 mute silences him altogether. Like any sound, it starts after the visitor's first click. */
  const TALK_KEY = 'portfolio-chat-talk';
  const synth = window.speechSynthesis || null;
  const canTalk = !!(synth && typeof window.SpeechSynthesisUtterance === 'function');
  const TONE = { pitch: 1.5, rate: 1.07, volume: 0.6 };    // his tone: a small, cute robot, soft and a touch quick
  let talkOn = canTalk && (() => { try { return localStorage.getItem(TALK_KEY) === 'on'; } catch (e) { return false; } })();
  let talkVoices = {}, talkTok = 0, talkU = null, talkFailed = false, talkCutAt = 0;
  let talkReading = null, talkAfter = null, talkLines = [], talkBusy = false;
  const talking = () => talkOn && voiceOn && !talkFailed && !document.hidden &&
    (!navigator.userActivation || navigator.userActivation.hasBeenActive);   // (no speech before a click: browsers refuse it)
  // His voice: an English one, natural-sounding and male if the device has one (Andrew, Brian… in Edge), never a novelty voice
  const BOYS = ['andrew', 'brian', 'guy', 'eric', 'christopher', 'roger', 'steffan', 'ryan', 'thomas', 'liam', 'william', 'davis',
    'tony', 'jason', 'alex', 'aaron', 'arthur', 'daniel', 'evan', 'nathan', 'tom', 'oliver', 'gordon', 'lee', 'rishi', 'david', 'mark', 'george', 'james', 'male'];
  const GIRLS = /female|zira|aria|jenny|ava|emma|michelle|samantha|karen|moira|tessa|fiona|victoria|susan|hazel|libby|sonia|natasha|clara|\bana\b|allison|nicky|martha|catherine|serena/;
  const ODD_VOICE = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|fred|good news|jester|junior|organ|superstar|trinoids|whisper|wobble|zarvox|ralph|kathy|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/;
  // Filipino (or Taglish) words: read with a Filipino voice where the device has one (Angelo in Edge)
  const FIL_WORDS = /\b(ang|ng|mga|sa|ay|ko|mo|niya|nya|siya|sya|ako|ikaw|hindi|naman|po|opo|na|din|rin|lang|ba|kasi|yung|talaga|para|kung|pero|dahil|ito|nito|natin|tayo|kayo|salamat|maganda|magaling|kaya|gusto|wala|meron|dito|diyan)\b/gi;
  const isFil = (s) => { const n = (String(s).match(FIL_WORDS) || []).length; return n >= 2 && n / String(s).split(/\s+/).length >= 0.18; };
  /* Other languages: a reply Claude wrote in Spanish is read with a Spanish voice, Japanese with a Japanese one…
     The script tells most of them (kana: Japanese, Hangul: Korean…); Latin-script ones come from the reply's language. */
  const SCRIPTS = [[/[\u3040-\u30ff]/, 'ja', 'ja'], [/[\uac00-\ud7af\u1100-\u11ff]/, 'ko', 'ko'], [/[\u4e00-\u9fff]/, 'zh', 'zh|ja'],
    [/[\u0400-\u04ff]/, 'ru', 'ru|uk|bg|sr|mk|be|kk'], [/[\u0600-\u06ff]/, 'ar', 'ar|fa|ur'], [/[\u0e00-\u0e7f]/, 'th', 'th'],
    [/[\u0900-\u097f]/, 'hi', 'hi|mr|ne'], [/[\u0370-\u03ff]/, 'el', 'el'], [/[\u0590-\u05ff]/, 'he', 'he|iw']];
  const LATIN = /^(en|fil|tl|es|pt|fr|de|it|nl|id|ms|vi|tr|pl|sv|no|nb|da|fi|ro|cs|sk|hu|hr|sl|ca|eu|gl|et|lv|lt|sq|sw|af|ga|cy|is|mt|ceb|haw|la|eo)\b/;
  function langOf(text, hint) {                      // which voice reads this: a language code ('en', 'fil', 'es', 'ja'…)
    const s = String(text || '');
    hint = String(hint || '').toLowerCase();
    for (const [re, code, fam] of SCRIPTS) if (re.test(s)) return new RegExp(`^(${fam})\\b`).test(hint) ? hint : code;
    if (isFil(s) || /^(fil|tl)\b/.test(hint)) return 'fil';
    return hint && LATIN.test(hint) ? hint : 'en';
  }
  // The language code Claude gave ('es', 'pt-BR', or a name): a plain code, 'fil' for Filipino and Taglish, else English
  function langCode(v) {
    const s = String(v || '').trim().toLowerCase();
    if (/^(fil|tl|tgl)\b|tagalog|filipino|taglish/.test(s)) return 'fil';
    return /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(s) ? s : 'en';
  }
  function pickVoice(want) {
    want = String(want || 'en').toLowerCase();
    if (talkVoices[want] !== undefined) return talkVoices[want];
    const list = synth.getVoices() || [];
    const base = want === 'fil' ? '(fil|tl)' : want.split('-')[0], fits = new RegExp(`^${base}\\b`);
    let best = null, top = -Infinity;
    list.forEach((v) => {
      const lang = String(v.lang || '').toLowerCase().replace('_', '-'), name = String(v.name || '').toLowerCase();
      if (!fits.test(lang)) return;
      let s = want === 'fil' ? (/angelo/.test(name) ? 3 : 1) : want === 'en' ? (lang === 'en-us' ? 1 : /^en-(gb|au|ca|ie|nz)/.test(lang) ? 0.6 : 0.4)
        : lang === want ? 1.5 : 1;
      if (/natural|neural|premium|enhanced|wavenet/.test(name)) s += 4;
      if (/google/.test(name)) s += 1;
      const k = BOYS.findIndex((b) => new RegExp(`(^|[^a-z])${b}([^a-z]|$)`).test(name));
      if (k >= 0) s += 3 - k * 0.02;
      if (GIRLS.test(name)) s -= 2;
      if (ODD_VOICE.test(name)) s -= 9;
      if (s > top) { top = s; best = v; }
    });
    // none for this language here: Filipino and other Latin-script ones are read by his English voice; for any other
    // script there's no voice at all (then the browser picks one for the language, if it has one)
    if (!best && want !== 'en' && LATIN.test(want)) best = pickVoice('en');
    if (list.length) talkVoices[want] = best;        // (none yet: the voices are still loading)
    return best;
  }
  if (canTalk && synth.addEventListener) synth.addEventListener('voiceschanged', () => { talkVoices = {}; });
  // What he says out loud: no emoji, markup or addresses read letter by letter
  function speechText(s) {
    return String(s || '')
      .replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1')
      .replace(/\*\*|__|`/g, '')
      .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, 'the email address shown')
      .replace(/\bhttps?:\/\/\S+|\b(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|org|net|io|dev|ph|me|app|co)(\/\S*)?/gi, 'the link')
      .replace(/\bJhon(?=[a-z])/g, 'John ')
      .replace(/\s[—–-]\s|[—–]/g, ', ')
      .replace(/[•·|]/g, ', ')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}]/gu, '')
      .replace(/\n+/g, '. ')
      .replace(/\s+/g, ' ').replace(/\s+([,.!?;:])/g, '$1').replace(/([.!?…])[.,]+/g, '$1').replace(/,+/g, ',')
      .replace(/^[\s,.;:]+|[\s,;:]+$/g, '');
  }
  const spoken = (s) => /[\p{L}\p{N}]/u.test(s);
  const sentencesOf = (text) => (speechText(text).match(/[^.!?…。！？]+(?:[.!?…。！？]+["”’)」]*|$)/g) || []).map((x) => x.trim()).filter(spoken);
  /** One sentence out loud. o: { start(), word(k), end(ok) }; ok is null when something newer cut it off. */
  function speakOne(text, tok, o, hint) {
    const want = langOf(text, hint), u = new SpeechSynthesisUtterance(text), v = pickVoice(want);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = want === 'en' ? 'en-US' : want === 'fil' ? 'fil-PH' : want;
    Object.assign(u, TONE);
    let started = false, done = false, k = 0;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(w1);
      clearTimeout(w2);
      if (talkU === u) talkU = null;
      o.end(tok === talkTok ? ok : null);
    };
    u.onstart = () => { started = true; if (tok === talkTok && o.start) o.start(); };
    u.onboundary = (e) => { if ((!e.name || e.name === 'word') && tok === talkTok && o.word) o.word(k++); };
    u.onend = () => finish(true);
    u.onerror = (e) => finish(e && /interrupted|canceled/.test(e.error) ? null : false);
    // It never started (speech blocked or broken here), or it never says it's done (a known browser hiccup)
    const w1 = setTimeout(() => { if (!started) finish(false); }, 4500);
    const w2 = setTimeout(() => finish(true), 5000 + Math.max(text.split(/\s+/).length * 650, (text.match(/[^\x00-\u02ff\s]/g) || []).length * 280));
    talkU = u;                                       // (kept, or some browsers drop it mid-sentence)
    const go = () => {
      if (tok !== talkTok) { finish(null); return; }
      if (synth.paused) synth.resume();
      synth.speak(u);
    };
    const gap = 160 - (Date.now() - talkCutAt);      // straight after a cancel, some browsers ignore the next sentence
    if (gap > 0) setTimeout(go, gap); else go();
  }
  function talkStop() {                              // quiet now: whatever he was reading out loud
    talkTok++;
    talkReading = null;
    talkAfter = null;
    talkLines = [];
    talkBusy = false;
    if (canTalk && (synth.speaking || synth.pending || talkU)) { synth.cancel(); talkCutAt = Date.now(); }
  }
  function talkBroke() {                             // speech doesn't work here: back to chirps and words on a timer
    talkStop();
    talkFailed = true;                               // (tried again after the visitor's next click or tap)
    typeOn();
  }
  const whenQuiet = (cb) => { if (talkReading || talkBusy) talkAfter = cb; else cb(); };
  function talkDone() {
    const cb = talkAfter;
    talkAfter = null;
    if (cb) setTimeout(cb, 700);                     // a breath before the tour moves on
  }
  // His speech bubble, out loud: line by line, each word showing up as he says it
  function talkType() {
    if (talkReading === typeQ) return;
    talkStop();
    const q = typeQ, tok = talkTok, lines = [];
    talkReading = q;
    if (typeI === 0 && !stageTitle.hidden && spoken(stageTitle.textContent)) lines.push({ say: speechText(stageTitle.textContent), items: [] });
    let cur = null, n = 0;
    const block = (w) => w && w.closest && w.closest('p, li, h3');
    for (let i = typeI; i < q.length; i++) {
      const w = q[i];
      if (w === ASK) { lines.push({ ask: i, items: [] }); cur = null; continue; }
      if (!cur) { cur = { say: '', items: [] }; lines.push(cur); n = 0; }
      const said = speechText(w.textContent);
      cur.items.push({ el: w, i, at: n });
      if (spoken(said)) { cur.say += (cur.say ? ' ' : '') + said; n += said.split(/\s+/).length; }
      const nx = q[i + 1];
      if (/[.!?…]["”’)]*$/.test(w.textContent) || !nx || nx === ASK || block(nx) !== block(w)) cur = null;
    }
    let li = 0;
    const next = () => {
      if (tok !== talkTok) return;
      const line = lines[li++];
      if (!line) {                                   // all said
        talkReading = null;
        typeI = q.length;
        typeEnd();
        talkDone();
        return;
      }
      if (line.ask !== undefined) { stage.classList.add('asking'); typeI = line.ask + 1; next(); return; }
      let shown = 0, heard = false, est = 0, guess = 0;
      const reveal = (upto) => {
        while (shown < line.items.length && line.items[shown].at <= upto) {
          const it = line.items[shown++];
          it.el.classList.add('on');
          typeI = it.i + 1;
          const b = stageBody.getBoundingClientRect(), r = it.el.getBoundingClientRect();   // keep the word he's on in view
          if (r.bottom > b.bottom - 4) stageBody.scrollTop += r.bottom - b.bottom + 8;
        }
      };
      if (!spoken(line.say)) { reveal(Infinity); next(); return; }
      if (/[\p{L}\p{N}]$/u.test(line.say)) line.say += '.';   // (a pause at the end of a line)
      speakOne(line.say, tok, {
        start: () => {
          reveal(0);
          flap(200);
          est = setInterval(() => { if (!heard) { reveal(++guess); flap(240); } }, 330);   // no word timing from this voice: a guess
        },
        word: (k) => { heard = true; reveal(k); flap(200); },
        end: (ok) => {
          clearInterval(est);
          if (ok === null) return;
          if (!ok) { talkBroke(); return; }
          reveal(Infinity);
          next();
        }
      }, sayLang);
    };
    next();
  }
  // A chat message (or a quick bubble) out loud: one sentence at a time, after anything he's still saying
  function talkLine(text, lang) {
    const parts = sentencesOf(text);
    if (!parts.length) return;
    talkLines = talkLines.concat(parts.map((p) => ({ say: p, lang })));
    if (!talkBusy) talkNext(talkTok);
  }
  function talkNext(tok) {
    if (tok !== talkTok) return;
    const line = talkLines.shift();
    if (!line) { talkBusy = false; talkDone(); return; }
    talkBusy = true;
    let est = 0, heard = false;
    speakOne(line.say, tok, {
      start: () => { flap(200); est = setInterval(() => { if (!heard) flap(240); }, 330); },
      word: () => { heard = true; flap(200); },
      end: (ok) => {
        clearInterval(est);
        if (ok === null) return;
        if (!ok) { talkStop(); talkFailed = true; return; }
        talkNext(tok);
      }
    }, line.lang);
  }
  // A chat message or a quick bubble: read out loud in Listen mode, otherwise a few chirps (hello: his "hi-hi!")
  let bootAt = -1e9;
  function utter(text, hello, lang) {
    if (talking()) {                                 // reading out loud: a little robot "beep-boop" first (now and then)
      if (performance.now() - bootAt > 5000) sfx('beepboop');
      bootAt = performance.now();
      talkLine(text, lang);
    } else if (hello) voiceHello();
    else voiceTalk(text);
  }
  function unlockSpeech() {                          // inside a click or tap: some phones only allow speech after one
    if (!canTalk) return;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      synth.speak(u);
    } catch (e) { /* no speech here */ }
  }
  function sayAgain() {                              // his speech bubble from the top again, out loud this time
    if (!staging || song) return;
    talkStop();
    typeStop();
    typeQ.forEach((w) => { if (w !== ASK) w.classList.remove('on'); });
    typeI = 0;
    clearTimeout(sayAutoTimer);
    sayAutoTimer = 0;
    stage.classList.remove('asking', 'said');
    stageBody.scrollTop = 0;
    typeOn();
  }
  function setTalk(on) {
    talkOn = canTalk && !!on;
    try { if (talkOn) localStorage.setItem(TALK_KEY, 'on'); else localStorage.removeItem(TALK_KEY); } catch (e) { /* private mode */ }
    if (talkOn) {
      talkFailed = false;
      if (!voiceOn) setVoice(true);                  // listening needs his voice on
    } else if (talkReading || talkBusy) {
      talkStop();
      typeOn();                                      // the rest of his bubble comes out as usual
    }
    paintTalk();
    return talkOn;
  }
  function toggleTalk(where) {                       // inside the click, so he can start speaking right away
    track('feature', talkOn ? 'listen-off' : 'listen-on');
    if (!setTalk(!talkOn)) return;
    unlockSpeech();
    audioUnlock();
    if (where === 'stage' && staging && !song) sayAgain();
    else talkLine("Okay! I'll read everything out loud for you.");
  }
  function paintTalk() {                             // the 🎧 buttons in the chat header and on his speech bubble
    $$('[data-chat="talk"], [data-stage="talk"]', root).forEach((b) => {
      b.hidden = !canTalk;
      b.setAttribute('aria-pressed', String(talkOn));
      b.title = talkOn ? 'Reading out loud (click to stop)' : 'Listen: he reads it out loud';
    });
  }
  paintTalk();
  let talkUnlocked = false;
  ['pointerup', 'keydown'].forEach((t) => addEventListener(t, () => {   // each click or key: speech may work now
    talkFailed = false;
    if (talkOn && !talkUnlocked) { talkUnlocked = true; unlockSpeech(); }
  }, true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (talkReading || talkBusy) talkStop(); }
    else if (staging) typeOn();                      // back on the tab: he carries on where he stopped
  });

  /* ---------- Hello! Every visit starts with an entrance ----------
     One of his eight shows: HELLO on little flags, bonk into the screen, out of a present, written on foggy glass, out of a
     magic hat, down on a parachute, on a hello machine (in the visitor's own language), or on the red carpet. Which ones this
     visitor has had is remembered on their device, so they see all eight before one comes back (small phones: the four that
     stay at the bottom, off the name). A reload in the same tab gets a quick "hi again" instead.
     It never holds anybody up: the page can be clicked and scrolled all along, and the show is over as soon as the visitor
     wants something (scrolls on, follows a link, opens the chat, grabs him, presses Esc).
     Only a wave, as before: "stay still", "be quiet", ?still, less motion, or a link to another part of the page.
     ?hello=gift (flags, bonk, gift, fog, magic, drop, slot, carpet) picks one, to look at it. */
  const HELLO_KEY = 'portfolio-chat-hello', LOW_SHOWS = ['hello-gift', 'hello-magic', 'hello-drop', 'hello-carpet'];
  const lowSky = () => { const el = byId('hero-first'); return sheet() && !!el && el.getBoundingClientRect().top - navBottom() < 170; };
  function nextHello() {
    const want = 'hello-' + ((/[?&]hello=([a-z]+)/.exec(location.search) || [])[1] || '');
    if (!flyOn || reduceMotion || quiet || !STUDIO) return '';
    if (KINDS.hello.includes(want)) return want;
    if (VISIT.same || current !== 'home' || scrollY > innerHeight * 0.4 || document.documentElement.classList.contains('menu-open')) return '';
    let had = [];
    try { had = [].concat(JSON.parse(localStorage.getItem(HELLO_KEY) || '[]')); } catch (e) { /* private mode */ }
    const all = lowSky() ? LOW_SHOWS : KINDS.hello, last = had[had.length - 1];
    let left = all.filter((n) => !had.includes(n));
    if (!left.length) { had = had.filter((n) => n === last || !all.includes(n)); left = all.filter((n) => n !== last); }
    const name = pick(left);
    try { localStorage.setItem(HELLO_KEY, JSON.stringify(had.concat(name))); } catch (e) { /* private mode */ }
    return name;
  }
  let greeting = false, greetY = 0;                  // the entrance is on / how far down the page was when it started
  function greetOff() {                              // the visitor wants to get on: straight back to his corner
    if (!greeting) return;
    greeting = false;
    if (mode === 'play') rest();
  }
  document.addEventListener('click', (e) => { if (greeting && !root.contains(e.target) && e.target.closest && e.target.closest(BUSY)) greetOff(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') greetOff(); });
  const onTab = () => new Promise((go) => {          // (opened in the background: he waits until somebody's looking)
    if (!document.hidden) { go(); return; }
    document.addEventListener('visibilitychange', function seen() {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', seen);
      setTimeout(go, 400);
    });
  });
  async function arrive() {
    await onTab();
    activity();
    onResize();
    const show = nextHello(), lively = flyOn && !reduceMotion && !quiet;
    let done = false;
    if (show) {
      greeting = true;
      greetY = scrollY;
      done = await playAntic(show, true);
      greeting = false;
      root.classList.add('ready');
    } else {
      root.classList.add('ready');
      appear();
      if (lively && VISIT.same) {                    // only a reload: a quick hi
        setTimeout(() => {
          if (!idleHere()) return;
          greeted = met = true;
          shout(pick(['Hi again! 👋', 'Hello again! 👋', 'Me again! 👋']), 1800, 'big');
          voiceHello();
        }, 750);
      }
    }
    if (remembered()) { root.classList.add('seen'); return; }
    if (lively && VISIT.same && !show) return;
    if (!done) await wait(3400);
    do await wait(200); while (mode === 'home' && anim);      // (once he's back in his corner)
    welcomeDue = !met;
    welcomeBubble();
  }

  /* ---------- He comes in once the intro loader is gone ---------- */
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
    track('visit', VISIT.back ? 'returning' : 'new');
    setTimeout(arrive, reduceMotion ? 0 : 600);
    scheduleRoam();
    scheduleAntic(true);                             // his first broom trick, a little while in
    scheduleWander(12000);                           // …and out and about before that
  });

  // Control the bot from other scripts or the browser console
  window.PortfolioBot = {
    open,
    close: () => close(),
    ask: (text) => think(text),                   // what the built-in brain would answer (no page actions)
    say: (text) => { open(); return converse(text); },
    tour: (at) => startTour(at),                  // from the start, a stop number or a section, e.g. 'skills'
    narrate: (id) => sayAbout(id || current),     // explain a section now, e.g. PortfolioBot.narrate('skills')
    quiet: (on) => setQuiet(on !== false),        // no explaining as you scroll (false: back on)
    voice: (on) => (on === undefined ? voiceOn : setVoice(on !== false)),   // his chirps: off with false, on with true; no argument: is it on?
    talk: (on) => (on === undefined ? talkOn : setTalk(on !== false)),      // Listen mode (he reads out loud): on / off; no argument: is it on?
    visit: () => Object.assign({ part: dayPart().key }, VISIT),   // { back, n, away (ms), part of the day }
    mood: (m) => setMood(m, 6000),                // a face or an emotion, e.g. PortfolioBot.mood('nostalgia')
    act: (act, extra) => ezDo(EZ(act, extra)),    // e.g. PortfolioBot.act('dance')
    trick: (name) => playAntic(name),             // a broom trick, e.g. PortfolioBot.trick('loop'); resolves true if he finished it
    tricks: ANTIC_NAMES.slice(),                  // loop, zoom, sweep, heart… and his entrances: hello-flags, hello-gift…
    flyAround: (on) => setFlyAround(on !== false),   // tricks by himself now and then, and riding along as you scroll (false: he stays put)
    riding: () => !!ride,                         // is he riding along with the scroll right now?
    sing: (i) => { audioUnlock(); return sing(i >= 0 ? i : 0); },   // a song by number, e.g. PortfolioBot.sing(2) (sound needs a click first)
    singing: () => (song ? { title: song.def.title, word: song.i, of: song.sg.words.length, sound: song.audio } : null),
    songs: SONGS.map((s) => s.title),
    color: (hue) => (hue ? holdHue(hue) : releaseHue()),   // e.g. PortfolioBot.color('blue'); no name: his mood's colour
    moods: MOODS.slice(),                         // his 52 faces
    emotions: Object.keys(EMOTIONS),              // the 130+ emotions they express
    ai: () => ({ on: AI_ON, ready: aiReady() })   // is the AI brain set up / answering?
  };
})();
