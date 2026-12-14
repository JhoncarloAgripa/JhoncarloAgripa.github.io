/* =====================================================================
   YOUR PORTFOLIO CONTENT
   ---------------------------------------------------------------------
   Edit the text below, save, and refresh the browser.
   - Profile picture  -> put it in  assets/profile/
   - Resume (PDF)     -> put it in  assets/resume/
   - Certificates     -> put them in assets/certificates/
   - Diplomas         -> put them in assets/diplomas/
   Then double-click  update-gallery.bat  so the site finds the files.
   Changed your name, status, role or photo? Also double-click
   update-social-card.bat to redraw the picture shown in link previews.
   ===================================================================== */
window.PORTFOLIO_CONFIG = {
  firstName: "Jhoncarlo",
  lastName: "Astillero Agripa",
  status: "Available for opportunities",
  location: "Daet, Camarines Norte",

  // Rotating lines in the hero (typewriter effect)
  roles: [
    "Aspiring AI Engineer",
    "Web Developer",
    "Creative Problem Solver",
    "Lifelong Learner"
  ],

  tagline: "I turn ideas into interactive, thoughtful digital experiences — blending clean code with creative design.",

  about: [
    "I am a motivated and detail-oriented individual with a passion for AI engineering and technology. I enjoy building AI-powered tools and websites, learning new skills, and improving my work.",
    "I am also capable of handling administrative tasks such as data entry, document management, basic troubleshooting, and general office support. I am always willing to learn, adapt, and take on new challenges."
  ],

  // Animated counters in the About section. Empty = no boxes. To show some, add lines like:
  //   { value: 10, suffix: "+", label: "Projects built" },
  // (value = number, suffix = text after the number)
  stats: [],

  // Shown in the About section (leave a value "" to hide that row)
  info: {
    "Email": "Jhoncarloastilleroagripa028@gmail.com",
    "Phone": "0954 230 7099",
    "Location": "Daet, Camarines Norte, Philippines",
    "Education": "BS Computer Science",
    "Languages": "English, Filipino",
    "Focus": "AI Engineering"
  },

  // Skills: shown on the 3D globe AND as icon tiles in grouped boxes (each gets a fitting icon by its name).
  // level (0–100) is never shown as a number: 85 or more makes it a core skill (its tile glows and gets
  // a ★), and Ezeekiel names the highest ones when asked for the strongest skills.
  skills: [
    { name: "AI-Assisted Development",          level: 90, group: "AI" },
    { name: "Prompt Engineering",               level: 85, group: "AI" },
    { name: "AI Integration & Automation",      level: 75, group: "AI" },
    { name: "Web Development",                  level: 85, group: "Development" },
    { name: "Backend & API Integration",        level: 70, group: "Development" },
    { name: "AI-Assisted Full-Stack Developer", level: 80, group: "Development" },
    { name: "Basic Editing",                    level: 65, group: "Tools & Support" },
    { name: "Basic Troubleshooting",            level: 70, group: "Tools & Support" },
    { name: "Canva",                            level: 65, group: "Tools & Support" },
    { name: "Data Entry",                       level: 80, group: "Office & Admin" },
    { name: "Administrative Tasks",             level: 75, group: "Office & Admin" },
    { name: "Microsoft Office",                 level: 80, group: "Office & Admin" }
  ],

  // Projects. image is optional (e.g. "assets/projects/my-app.png"), link is optional.
  // A project with no title and no description shows only its number (a slot for later).
  // For now every card shows just its number. To fill one in, give it a title, description,
  // tags and link, e.g. (the text that was here before):
  //   { title: "3D Portfolio",
  //     description: "This website — an interactive 3D portfolio with a shader-driven network globe, particle physics and a Fibonacci-sphere skills globe.",
  //     tags: ["Three.js", "GLSL", "JavaScript"], link: "#home" },
  //   { title: "Project Two", description: "Describe what you built, the problem it solves and what you learned along the way.",
  //     tags: ["Python", "MySQL"], link: "" },
  //   { title: "Project Three", description: "A short, punchy summary. Mention your role and the impact of the project.",
  //     tags: ["React", "API"], link: "" },
  projects: [
    { title: "", description: "", tags: [], link: "" },
    { title: "", description: "", tags: [], link: "" },
    { title: "", description: "", tags: [], link: "" },
    { title: "", description: "", tags: [], link: "" }
  ],

  // Timeline: education & experience (newest first)
  timeline: [
    {
      year: "2026 — 2027",
      title: "Bachelor of Science in Computer Science",
      place: "College",
      description: "Studying algorithms, software development, data structures and computer systems.",
      type: "education"
    },
    {
      year: "Jun 15 — Aug 15, 2025",
      title: "Intern",
      place: "TESDA — Iberica, Labo, Camarines Norte",
      description: "Hands-on technical training and real-world work experience.",
      type: "work"
    },
    {
      year: "2022 — 2023",
      title: "Senior High School",
      place: "Mabini Colleges, Inc.",
      description: "Graduated in June 2023 from the Academic Track, Humanities and Social Sciences (HUMSS) strand.",
      type: "education"
    }
  ],

  // Optional: nicer titles / extra details for files in certificates/ and diplomas/.
  // Key = exact file name. Anything you leave out is generated from the file name.
  credentialDetails: {
    // "aws-cloud-practitioner.jpg": { title: "AWS Cloud Practitioner", issuer: "Amazon Web Services", date: "2025" },
    "01_senior-high-school-diploma.jpg": { title: "Senior High School Diploma (Academic Track, HUMSS)", issuer: "Mabini Colleges, Inc.", date: "June 2023" },
  },

  // Résumé: put the file in assets/resume/ (a PDF works best) and double-click update-gallery.bat.
  // A "Résumé" button then appears in the hero and the menu, and Ezeekiel opens it when asked.
  // Prefer a link instead (e.g. Google Drive)? Paste it here; it's used instead of the file.
  resume: "",

  contact: {
    lead: "Have a project, an opportunity, or just want to say hi? My inbox is always open.",
    email: "Jhoncarloastilleroagripa028@gmail.com",
    phone: "09542307099",

    /* ==================================================================
       ★★★  PUT YOUR SOCIAL LINKS HERE  ★★★
       Replace each url between the quotes with your own profile link.
       Leave a url as "" to hide that button.
       ================================================================== */
    socials: [
      // ▼▼▼ GITHUB — paste your link, e.g. "https://github.com/your-username"
      { label: "GitHub",   icon: "github",   url: "https://github.com/JhoncarloAgripa" },

      // ▼▼▼ LINKEDIN — paste your link, e.g. "https://www.linkedin.com/in/your-name"
      { label: "LinkedIn", icon: "linkedin", url: "https://www.linkedin.com/in/jhoncarlo-agripa-7a9552450" },

      // ▼▼▼ DISCORD — clicking the button copies your username (Discord has no username links)
      { label: "@Ezeekez", icon: "discord",  copy: "Ezeekez" }
    ]
    /* ================================================================== */
  },

  /* ==================================================================
     CHATBOT — Ezeekiel, the little round guide in the bottom-right corner
     Visitors ask him about anything on the page and he flies there,
     explains it and asks a follow-up question; "give me the tour" makes
     him explain the whole portfolio by himself. He rides along on his
     broom while visitors scroll, explains each part they jump to,
     tells jokes, plays games, sings little songs, shows over a hundred
     emotions (his colour changes with his mood) and does broom tricks.
     His built-in brain answers from the content in this file, right in
     the visitor's browser. To make Claude his brain for typed questions,
     set ai.endpoint below (setup steps: ai-proxy/worker.js).
     ================================================================== */
  chatbot: {
    enabled: true,          // false = hide the chatbot
    name: "Ezeekiel",       // the bot's name
    flyAround: true,        // he rides his broom: tricks now and then, and along with the page as visitors scroll (false = only when asked)

    // Claude brain (optional). Paste the address of your Cloudflare Worker here, e.g.
    // "https://ezeekiel-brain.yourname.workers.dev". Empty = built-in brain only.
    // When set, typed questions — plus the public content of this file, so he can answer
    // about you — go to Anthropic's Claude through the Worker. Your API key stays in the Worker.
    ai: {
      endpoint: "https://ezeekiel-brain.ezeekiel-brain.workers.dev"
    },

    // Anonymous visitor counts: the topic of each question (never the text), sections viewed and features used,
    // kept by the same Worker. See them at the Worker's address + /stats. false = count nothing.
    analytics: true,

    // Your own answers. "ask" = words or phrases that trigger it, "answer" = what the bot replies.
    // You can use **bold** and [link text](https://...) in answers.
    faq: [
      // { ask: ["hobby", "hobbies", "free time"], answer: "When I'm not coding, I love ..." },
    ]
  }
};
