/* =====================================================================
   YOUR PORTFOLIO CONTENT
   ---------------------------------------------------------------------
   Edit the text below, save, and refresh the browser.
   - Profile picture  -> put it in  assets/profile/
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
    "Aspiring Software Developer",
    "Web Developer",
    "Creative Problem Solver",
    "Lifelong Learner"
  ],

  tagline: "I turn ideas into interactive, thoughtful digital experiences — blending clean code with creative design.",

  about: [
    "Hi! I'm a passionate developer who loves building things for the web. I enjoy crafting interfaces that feel alive — where design, motion and code meet.",
    "I'm always learning new technologies, collecting certifications, and taking on projects that push me outside my comfort zone."
  ],

  // Animated counters. value = number, suffix = text after the number
  stats: [
    { value: 10, suffix: "+", label: "Projects built" },
    { value: 5,  suffix: "+", label: "Certificates" },
    { value: 3,  suffix: "",  label: "Years learning" }
  ],

  // Shown in the About section (leave a value "" to hide that row)
  info: {
    "Email": "Jhoncarloastilleroagripa028@gmail.com",
    "Phone": "0954 230 7099",
    "Location": "Daet, Camarines Norte, Philippines",
    "Education": "BS Computer Science",
    "Languages": "English, Filipino",
    "Focus": "Web & Software Development"
  },

  // Skills: shown on the 3D globe AND in grouped bars. level = 0–100
  skills: [
    { name: "HTML",        level: 90, group: "Frontend" },
    { name: "CSS",         level: 85, group: "Frontend" },
    { name: "JavaScript",  level: 80, group: "Frontend" },
    { name: "React",       level: 65, group: "Frontend" },
    { name: "Three.js",    level: 55, group: "Frontend" },
    { name: "Python",      level: 75, group: "Backend" },
    { name: "Java",        level: 70, group: "Backend" },
    { name: "PHP",         level: 60, group: "Backend" },
    { name: "MySQL",       level: 70, group: "Backend" },
    { name: "Git",         level: 75, group: "Tools" },
    { name: "Figma",       level: 65, group: "Tools" },
    { name: "VS Code",     level: 90, group: "Tools" },
    { name: "Linux",       level: 55, group: "Tools" },
    { name: "Algorithms",  level: 70, group: "Concepts" },
    { name: "OOP",         level: 75, group: "Concepts" },
    { name: "UI/UX",       level: 70, group: "Concepts" }
  ],

  // Projects. image is optional (e.g. "assets/projects/my-app.png"), link is optional
  projects: [
    {
      title: "3D Portfolio",
      description: "This website — an interactive 3D portfolio with a shader-driven network globe, particle physics and a Fibonacci-sphere skills globe.",
      tags: ["Three.js", "GLSL", "JavaScript"],
      link: "#home"
    },
    {
      title: "Project Two",
      description: "Describe what you built, the problem it solves and what you learned along the way.",
      tags: ["Python", "MySQL"],
      link: ""
    },
    {
      title: "Project Three",
      description: "A short, punchy summary. Mention your role and the impact of the project.",
      tags: ["React", "API"],
      link: ""
    },
    {
      title: "Project Four",
      description: "Add as many projects as you like — the grid adapts automatically.",
      tags: ["Java", "OOP"],
      link: ""
    }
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
     He runs in the visitor's browser and only answers from the content
     in this file (nothing is sent to any server). Visitors can chat with
     him, drag him around, and he tells jokes, fun facts and plays games.
     ================================================================== */
  chatbot: {
    enabled: true,          // false = hide the chatbot
    name: "Ezeekiel",       // the bot's name
    resume: "",             // optional, e.g. "assets/resume.pdf" (adds a "download résumé" answer)

    // Your own answers. "ask" = words or phrases that trigger it, "answer" = what the bot replies.
    // You can use **bold** and [link text](https://...) in answers.
    faq: [
      // { ask: ["hobby", "hobbies", "free time"], answer: "When I'm not coding, I love ..." },
    ]
  }
};
