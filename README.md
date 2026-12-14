# Portfolio System Design

Architecture of the personal portfolio of Jhoncarlo Astillero Agripa, live at [jhoncarloagripa.github.io/Agripa_Personal_Portfolio](https://jhoncarloagripa.github.io/Agripa_Personal_Portfolio/).

<p align="center">
  <img src="docs/system-design.svg" alt="System design diagram. Content files are published with deploy.ps1 to GitHub and served by GitHub Pages. The browser loads the page scripts in order. The assistant sends typed questions to a Cloudflare Worker, which calls the Anthropic API, and sends anonymous usage counts that the Worker stores in Cloudflare D1." width="880">
</p>

## Overview

The site is built with plain HTML, CSS and JavaScript, with no framework, build step or application server. All text content is defined in one data file and rendered in the browser. The only server-side component is a Cloudflare Worker. It relays the assistant's questions to the Claude API, so the API key never reaches the browser, and stores anonymous usage counts in a Cloudflare D1 database.

## Components

| Component | Files | Responsibility |
| --- | --- | --- |
| Content | `config/profile.js`, `assets/` | Profile data (skills, projects, journey, contact) and media |
| Asset list | `assets/manifest.js` | Index of the files in `assets/`, generated because a static site cannot list a folder |
| Page | `index.html`, `css/`, `js/app.js` | Section layout, rendering and interactions |
| 3D scene | `js/scene.js` | Animated background built with Three.js |
| Algorithms | `js/algorithms.js` | Shared math and text algorithms |
| Assistant (Ezeekiel) | `js/chatbot.js` | Built-in engine (spell-check, intent matching, TF-IDF search, Filipino and Taglish phrase mapping), guided tours, section explanations, recruiter summary, project recommendations, slash commands and a read-aloud mode (Web Speech API). Character animation (flying, walking, dances, page interactions such as spinning headings, the 3D laptop and the skills globe) and Web Audio sound: a synthesized robot voice and songs composed in the browser from lyrics |
| AI proxy | Cloudflare Worker | Holds the API key, allows only the site's origin, applies a rate limit, calls Claude Haiku 5.5 and returns structured JSON; also receives usage counts (`/event`) and shows them (`/stats`) |
| Analytics store | Cloudflare D1 | Daily counts of question topics, sections viewed and features used, with no message text or personal data |
| Hosting | GitHub Pages | Serves the `main` branch as static files |

## Request flow

1. The browser loads the static files from GitHub Pages, and Three.js and web fonts from CDNs.
2. `js/app.js` renders each section from `config/profile.js`, and `js/scene.js` starts the 3D background.
3. Typed questions are sent to the Worker together with the site's public content. Page commands, game moves and answers to the assistant's own questions are handled locally.
4. The Worker validates the request and calls the Claude Messages API. The site content is prompt-cached to reduce cost.
5. The assistant renders the reply: text, an emotion, an optional page action, optional song lyrics (set to a melody in the browser) and suggested follow-ups. When the browser is offline, or after two failed requests, the built-in engine answers instead.
6. When the visitor leaves, the page sends one batch of anonymous counts to the Worker, which adds them to D1. Nothing is sent when the browser asks not to be tracked.

## Deployment

- `deploy.ps1` (local, not in this repository) refreshes the asset list, commits and pushes to `main`. GitHub Pages republishes the site within a few minutes.
- `update-gallery.ps1` rebuilds `assets/manifest.js` from the `assets/` folders.
- `update-social-card.ps1` renders the link-preview image, `assets/social/og-image.jpg`.
- `serve.ps1` (local, not in this repository) serves the site on the local network for testing on a phone.

The Worker and its D1 binding are deployed separately with Wrangler, and the API key is stored as a Worker secret. The Worker's source code is not included in this repository.

## Design decisions

- **No build step:** every file is served as is, which keeps hosting free and changes simple.
- **Server-side secrets:** the API key exists only in the Worker.
- **Cost control:** the lowest-cost Claude model, low reasoning effort, prompt caching and a per-visitor rate limit.
- **Graceful degradation:** the site and the built-in assistant work fully without the AI service, and read-aloud falls back to on-screen text where speech is unavailable.
- **Privacy:** analytics stores aggregate counts only, with no message text, IP addresses, cookies or identifiers.
