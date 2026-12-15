# Portfolio System Design

Architecture of the personal portfolio of Jhoncarlo Astillero Agripa, live at [jhoncarloagripa.github.io](https://jhoncarloagripa.github.io/).

<p align="center">
  <img src="docs/system-design.svg" alt="System design diagram. Content files are published with deploy.ps1 to GitHub and served by GitHub Pages. The browser loads the page scripts in order. The assistant sends typed questions to a Cloudflare Worker, which calls the Anthropic API. It also sends anonymous usage counts and visitor messages, which the Worker stores in Cloudflare D1, with an optional email notice to the owner's Gmail for each new message. The owner's scripts can add messages through the Worker's developer API with an API key." width="880">
</p>

## Overview

The site is built with plain HTML, CSS and JavaScript, with no framework, build step or application server. All text content is defined in one data file and rendered in the browser. The only server-side component is a Cloudflare Worker. It relays the assistant's questions to the Claude API, so the API key never reaches the browser, and keeps the daily AI spend under a budget. It also stores anonymous usage counts and the messages visitors send the owner in a Cloudflare D1 database, and offers a small developer API for the owner's own scripts.

## Components

| Component | Files | Responsibility |
| --- | --- | --- |
| Content | `config/profile.js`, `assets/` | Profile data (skills, projects, journey, contact) and media |
| Asset list | `assets/manifest.js` | Index of the files in `assets/`, generated because a static site cannot list a folder |
| Page | `index.html`, `css/`, `js/app.js` | Section layout, rendering and interactions |
| 3D scene | `js/scene.js` | Animated background built with Three.js |
| Algorithms | `js/algorithms.js` | Shared math and text algorithms |
| Studio | `js/studio.js` | The assistant's art and code tools: six painting styles drawn on a canvas laid over a picture (the picture itself is never changed), doodles, line drawings, the drawings used in the greeting and a small code editor |
| Assistant (Ezeekiel) | `js/chatbot.js` | Built-in engine (spell-check, intent matching, TF-IDF search, Filipino and Taglish phrase mapping), guided tours, section explanations, recruiter summary, project recommendations, slash commands, a message box for writing to the owner and a read-aloud mode (Web Speech API) that picks a voice for the reply's language. A safety filter keeps explicit messages and anything that looks like a password or key in the page. Character animation (flying, walking, dances, and a different animated greeting on each visit), page interactions (pressing the menu on the way to a section; spinning, shaking, throwing, dragging or carrying page elements, which always return to their place; the 3D laptop and the skills globe), activities (painting the profile photo, drawing, writing short programs that act on the page), props summoned for each activity (a bed or a tree for naps, a microphone for songs) and Web Audio sound: a synthesized robot voice and songs composed in the browser from lyrics |
| AI proxy | Cloudflare Worker | Holds the API key, allows only the site's origin, applies rate limits and a daily AI budget, refuses explicit questions and removes secrets, calls Claude Haiku 5.5 and returns structured JSON (including the reply's language); also receives usage counts (`/event`) and visitor messages (`/message`), and shows them with the AI token use and its estimated cost on a password-protected page (`/stats`) |
| Developer API | Cloudflare Worker (`/api/messages`, `/api/usage`, `/docs`) | Lets the owner's scripts and automation tools add messages to the Inbox with an API key made and revoked on the stats page. Does not call Claude |
| Data store | Cloudflare D1 | Daily counts of question topics, sections viewed and features used (no question text or personal data), the messages visitors choose to send, daily AI token counts, and a SHA-256 fingerprint of each developer API key |
| Notifications (optional) | Gmail, through a Google Apps Script web app | An email in the owner's own mailbox for each new message |
| Hosting | GitHub Pages | Serves the `main` branch as static files |

## Request flow

1. The browser loads the static files from GitHub Pages, and Three.js and web fonts from CDNs.
2. `js/app.js` renders each section from `config/profile.js`, and `js/scene.js` starts the 3D background.
3. Typed questions are sent to the Worker together with the site's public content and the sections the visitor has seen. Page commands, game moves and answers to the assistant's own questions are handled locally. Explicit messages are answered locally, and passwords or keys are masked and never sent.
4. The Worker validates the request, checks the daily AI budget and calls the Claude Messages API. The site content is prompt-cached to reduce cost, and the tokens of each answer are added to the day's usage.
5. The assistant renders the reply: text, an emotion, the reply's language, an optional page action (moving to a section through the menu, playing with an element on the page, or an activity such as painting), optional song lyrics (set to a melody in the browser) and suggested follow-ups. When the browser is offline, after two failed requests, or once the day's budget is spent, the built-in engine answers instead.
6. When the visitor leaves, the page sends one batch of anonymous counts to the Worker, which adds them to D1. Nothing is sent when the browser asks not to be tracked.
7. A visitor can write to the owner in the assistant's message box. The page posts the message to the Worker (`/message`), which checks the origin, a hidden spam field, the length and the rate limits, stores it in D1 and, if configured, calls the owner's Apps Script web app, which emails the owner a copy. Messages are never sent to Claude. The owner reads them in the inbox on the stats page.
8. The owner's scripts can add messages too: they send `POST /api/messages` with an API key in the `Authorization` header. The Worker matches the key's fingerprint, applies per-key limits (10 messages a minute, 60 an hour) and the same daily cap, and stores the message with the key's name. `GET /api/usage` reports a key's own use, and `/docs` describes both.

## Deployment

The helper scripts are kept locally and are not part of this repository:

- `deploy.ps1` refreshes the asset list, commits and pushes to `main`. GitHub Pages republishes the site within a few minutes.
- `update-gallery.ps1` rebuilds `assets/manifest.js` from the `assets/` folders.
- `update-social-card.ps1` renders the link-preview image, `assets/social/og-image.jpg`.
- `serve.ps1` serves the site on the local network for testing on a phone.

The Worker and its D1 binding are deployed separately with Wrangler. The API key, the stats password and the optional Apps Script address for email notices are stored as Worker secrets, and the daily AI budget is a Worker variable. Developer API keys are created and revoked on the stats page; each key is shown once and only its fingerprint is stored. The Worker's source code is not included in this repository.

## Design decisions

- **No build step:** every file is served as is, which keeps hosting free and changes simple.
- **Server-side secrets:** the API key and the Apps Script address exist only in the Worker. The script runs in the owner's Google account and only ever writes to that account's own mailbox.
- **Cost control:** the lowest-cost Claude model, low reasoning effort, prompt caching, a per-visitor rate limit and a daily budget; the stats page shows the estimated cost per day.
- **Content safety:** explicit messages are refused and anything that looks like a password or key is masked, first in the browser and again in the Worker, which also checks Claude's replies for secrets.
- **Graceful degradation:** the site and the built-in assistant work fully without the AI service, and read-aloud falls back to on-screen text where speech is unavailable.
- **Spam protection without sign-ups:** an origin check, a hidden honeypot field, per-visitor limits (3 messages a minute, 10 an hour) and a daily cap of 100 messages. Developer API keys have their own limits, and repeated wrong keys are slowed down.
- **Privacy:** analytics stores aggregate counts only, with no question text, IP addresses, cookies or identifiers. A visitor message is stored with only the name or email the visitor chooses to add; IP addresses are used for rate limits in memory and are never stored.
