# Portfolio System Design

Architecture of the personal portfolio of Jhoncarlo Astillero Agripa, live at [jhoncarloagripa.github.io](https://jhoncarloagripa.github.io/).

<p align="center">
  <img src="docs/system-design.svg" alt="System design diagram. Content files are published with deploy.ps1 to GitHub and served by GitHub Pages. The browser loads the page scripts in order. The assistant sends typed questions to a Cloudflare Worker, which calls the Anthropic API. It also sends anonymous usage counts and visitor messages, which the Worker stores in Cloudflare D1, with an optional Discord notice for each new message." width="880">
</p>

## Overview

The site is built with plain HTML, CSS and JavaScript, with no framework, build step or application server. All text content is defined in one data file and rendered in the browser. The only server-side component is a Cloudflare Worker. It relays the assistant's questions to the Claude API, so the API key never reaches the browser. It also stores anonymous usage counts and the messages visitors send the owner in a Cloudflare D1 database.

## Components

| Component | Files | Responsibility |
| --- | --- | --- |
| Content | `config/profile.js`, `assets/` | Profile data (skills, projects, journey, contact) and media |
| Asset list | `assets/manifest.js` | Index of the files in `assets/`, generated because a static site cannot list a folder |
| Page | `index.html`, `css/`, `js/app.js` | Section layout, rendering and interactions |
| 3D scene | `js/scene.js` | Animated background built with Three.js |
| Algorithms | `js/algorithms.js` | Shared math and text algorithms |
| Assistant (Ezeekiel) | `js/chatbot.js` | Built-in engine (spell-check, intent matching, TF-IDF search, Filipino and Taglish phrase mapping), guided tours, section explanations, recruiter summary, project recommendations, slash commands, a message box for writing to the owner and a read-aloud mode (Web Speech API). Character animation (flying, walking, dances, page interactions such as spinning headings, the 3D laptop and the skills globe) and Web Audio sound: a synthesized robot voice and songs composed in the browser from lyrics |
| AI proxy | Cloudflare Worker | Holds the API key, allows only the site's origin, applies a rate limit, calls Claude Haiku 5.5 and returns structured JSON; also receives usage counts (`/event`) and visitor messages (`/message`), and shows both on a password-protected page (`/stats`) |
| Data store | Cloudflare D1 | Daily counts of question topics, sections viewed and features used (no question text or personal data), and the messages visitors choose to send |
| Notifications (optional) | Discord webhook | A short notice in a private Discord channel for each new message |
| Hosting | GitHub Pages | Serves the `main` branch as static files |

## Request flow

1. The browser loads the static files from GitHub Pages, and Three.js and web fonts from CDNs.
2. `js/app.js` renders each section from `config/profile.js`, and `js/scene.js` starts the 3D background.
3. Typed questions are sent to the Worker together with the site's public content. Page commands, game moves and answers to the assistant's own questions are handled locally.
4. The Worker validates the request and calls the Claude Messages API. The site content is prompt-cached to reduce cost.
5. The assistant renders the reply: text, an emotion, an optional page action, optional song lyrics (set to a melody in the browser) and suggested follow-ups. When the browser is offline, or after two failed requests, the built-in engine answers instead.
6. When the visitor leaves, the page sends one batch of anonymous counts to the Worker, which adds them to D1. Nothing is sent when the browser asks not to be tracked.
7. A visitor can write to the owner in the assistant's message box. The page posts the message to the Worker (`/message`), which checks the origin, a hidden spam field, the length and the rate limits, stores it in D1 and, if configured, posts a notice to Discord. Messages are never sent to Claude. The owner reads them in the inbox on the stats page.

## Deployment

- `deploy.ps1` (local, not in this repository) refreshes the asset list, commits and pushes to `main`. GitHub Pages republishes the site within a few minutes.
- `update-gallery.ps1` rebuilds `assets/manifest.js` from the `assets/` folders.
- `update-social-card.ps1` renders the link-preview image, `assets/social/og-image.jpg`.
- `serve.ps1` (local, not in this repository) serves the site on the local network for testing on a phone.

The Worker and its D1 binding are deployed separately with Wrangler. The API key, the stats password and the optional Discord webhook address are stored as Worker secrets. The Worker's source code is not included in this repository.

## Design decisions

- **No build step:** every file is served as is, which keeps hosting free and changes simple.
- **Server-side secrets:** the API key and the Discord webhook address exist only in the Worker.
- **Cost control:** the lowest-cost Claude model, low reasoning effort, prompt caching and a per-visitor rate limit.
- **Graceful degradation:** the site and the built-in assistant work fully without the AI service, and read-aloud falls back to on-screen text where speech is unavailable.
- **Spam protection without sign-ups:** an origin check, a hidden honeypot field, per-visitor limits (3 messages a minute, 10 an hour) and a daily cap of 100 messages.
- **Privacy:** analytics stores aggregate counts only, with no question text, IP addresses, cookies or identifiers. A visitor message is stored with only the name or email the visitor chooses to add; IP addresses are used for rate limits in memory and are never stored.
