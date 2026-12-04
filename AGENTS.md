# AGENTS.md

Instructions for AI coding assistants working on this repository.

## Project

CineLingo — an educational web app for learning English through movies and series (PED 379, Midterm 2, Section 02-P).  
Team: Ernar Usnatdinov (240116088), Zhieney Anuar (240116081), Nur Dossymbek (240116067).  
This is a student project that will be defended orally, so the code must stay **clean, readable, and easy to explain** by every team member.

## Stack and structure

- `index.html`, `styles.css`, `app.js` — front end. **React 18 + htm** loaded locally from `assets/vendor/`. No build step, no bundler, no JSX, no Babel. Use only core React hooks (`useState`, `useEffect`, `useRef`).
- `server.js` — Express server: serves a fixed list of front-end files, proxies OMDb (`/api/...`), and mounts JSON Server (`/db`) backed by `db.json`.
- Run with `npm install` then `npm start` (`http://localhost:3000`).

## Rules

1. **Never commit secrets.** `OMDB_API_KEY` lives only in `.env` (listed in `.gitignore`). Use `.env.example` for placeholders. The browser must never see the key.
2. **Do not serve the project root.** `server.js` exposes only `index.html`, `styles.css`, `app.js`, and `assets/`. Keep it that way.
3. **File header.** Every source file (`index.html`, `styles.css`, `app.js`, `server.js`) begins with a comment listing all student names, student IDs, course, section (`02-P`), and assignment.
4. **Keep it simple and framework-free on CSS.** Do not add Tailwind, Bootstrap, jQuery, TypeScript, or a bundler. Keep all styling in `styles.css`.
5. **Semantic and accessible HTML.** Use `<header>`, `<nav>`, `<main>`, `<section>`, `<article>`, `<figure>`, `<footer>`. Every form control has an explicit `<label for>`. Maintain descriptive `alt` text and ARIA attributes.
6. **Every data view handles four states:** `loading`, `success`, `empty`, and `error` (with retry when appropriate).
7. **Forms:** call `event.preventDefault()`, validate on the client, display custom per-field messages plus a summary, block invalid submissions, and display a clear success state.
8. **Network code:** use `fetch()` with `async/await` and `try/catch` through the `request()` helper in `app.js`.
9. **Styling:** use the Apple-inspired CSS variables in `:root` (pure `Inter` / SF Pro optical grotesk, seamless dark hero to `#F7F6F3` light canvas, adaptive translucent nav, semantic CEFR tokens); Flexbox/Grid; keep WCAG AA contrast (≥4.5:1), responsive breakpoints (`960px`, `720px`), and `prefers-reduced-motion` / `prefers-reduced-transparency` support.
10. **Be honest about estimates.** The English level (A2–C1) is a plot-based heuristic, not a certified CEFR test; the UI must state this clearly.

## Testing checklist before packaging

- `node --check app.js server.js`
- Start with `npm start`, test search, filters, interactive Hero preview, title page, all three tabs, and live dictionary lookup.
- Add, toggle watched, and remove a watchlist item; save and remove a vocabulary word.
- Submit the study plan form empty, with invalid inputs, and with valid data.
- Check responsive layout at desktop (`1280px+`) and mobile (`390px`) widths with zero console errors.
- Reset `db.json` to `{ "watchlist": [], "words": [], "plans": [] }` before packaging `.zip` (never include `node_modules/` or `.env`).

## Out of scope

Authentication, user accounts, payments, and scraping third-party sites.
