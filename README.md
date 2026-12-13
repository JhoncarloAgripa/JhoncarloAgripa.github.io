<p align="center">
  <img src="docs/folder-structure.svg" alt="Portfolio folder structure" width="720">
</p>

## System design

<p align="center">
  <img src="docs/system-design.svg" alt="System design: content files are published with deploy.ps1 to GitHub Pages; the visitor's browser loads profile.js, algorithms.js, scene.js, app.js and chatbot.js" width="720">
</p>

A static site: plain HTML, CSS and JavaScript, with no framework, no build step and no server. GitHub Pages just serves the files.

- **Content:** all the text (name, skills, projects, journey, contact) lives in `config/profile.js`. Photos, certificates and the résumé go in `assets/`. A browser can't list a folder, so `update-gallery.bat` writes the file list to `assets/manifest.js`.
- **Page:** `index.html` holds the section shells. `app.js` fills them from that data, and `scene.js` draws the 3D background with Three.js.
- **Ezeekiel:** the guide in `chatbot.js`, with a built-in brain. He spell-checks a question, works out what it's about, and answers from the content above. He also gives tours and explains each section as you scroll. Nothing you type leaves the browser; only visit counts and settings are kept, in `localStorage`.
- **Publish:** `deploy.ps1` refreshes the file list, commits, and pushes to GitHub, and GitHub Pages serves it at [jhoncarloagripa.github.io](https://jhoncarloagripa.github.io/).
