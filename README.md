# CineLingo - Learn English with Movies

**Course:** PED 379 — Web Programming · **Assignment:** Midterm 2 Project · **Section:** 02-P  
**Group Members:** Ernar Usnatdinov (240116088), Zhieney Anuar (240116081), Nur Dossymbek (240116067)  
**GitHub Repository:** *(add public repo URL before submission)*  
**Canva Design Reference:** *(add Canva link or exported image reference before submission)*

## 1. Concept

CineLingo is an educational web application for students who want to improve their English by watching movies and series.

A student can:

1. **Discover** curated titles on the home page (an interactive Hero preview window plus two shelves: "Easy to start" and "Challenge yourself"), or **search** any movie or series via the OMDb database.
2. Open a title and see an **estimated English difficulty level** (A2–C1) calculated from its plot text and genre.
3. Click **"words to watch for"** extracted from the plot, read live dictionary definitions from the Free Dictionary API, and **save words** to a personal vocabulary list.
4. Maintain a **watchlist** (add titles, mark them as watched, or remove them) with live progress counters.
5. Create a **weekly study plan** using a custom client-side validated form (name, email, level, target title, weekly pace, start date, goal length, and confirmation checkbox).

**Target users:** university and high-school learners who prefer improving English vocabulary and comprehension through cinema rather than textbooks.

## 2. Tech stack

| Part | Technology |
|---|---|
| Front end | Semantic HTML5, external CSS3 (Flexbox + Grid, media queries), ES6+ JavaScript |
| UI library | React 18 loaded locally from `assets/vendor/` + `htm` (HTML-like template literals in JS, no build step or JSX compiler needed) |
| Server | Node.js + Express (`server.js` — serves front-end files and proxies OMDb so the API key stays secret) |
| Local database | JSON Server (`db.json`) mounted on the same Express server under `/db` |
| REST APIs | OMDb API (movies/series search & details) and Free Dictionary API (word definitions & phonetics) |

## 3. Installation and run

Requirements: **Node.js 18 or newer** and an internet connection (for `npm install` and the APIs).

```bash
# 1. Install dependencies
npm install

# 2. Create your .env file from the template
#    Windows (PowerShell / cmd): copy .env.example .env
#    macOS / Linux:              cp .env.example .env

# 3. Open .env and replace YOUR_KEY_HERE with your OMDb API key
#    (free key: https://www.omdbapi.com/apikey.aspx)

# 4. Start the application
npm start
```

Open **http://localhost:3000** in your browser. One command starts the static site, the OMDb proxy, and the JSON Server database.

> **Security:** the real `OMDB_API_KEY` is stored only in `.env`, which is listed in `.gitignore` and never committed to GitHub or included in the Moodle archive. The browser calls our local `/api/...` routes, and `server.js` attaches the secret key on the server side.

## 4. Project structure

```text
cinelingo/
├── index.html          Semantic HTML5 page skeleton & navigation
├── styles.css          External Apple-inspired stylesheet (Flexbox, Grid, media queries)
├── app.js              Client-side React + htm app (API fetch, validation, CRUD, routing)
├── server.js           Express server: front-end files, OMDb proxy, JSON Server
├── db.json             Local JSON database (watchlist, words, plans)
├── assets/
│   ├── images/         Poster placeholder SVG and closing meme image
│   └── vendor/         Local copies of React 18, ReactDOM, and htm
├── package.json
├── .env.example        Safe template for OMDB_API_KEY
├── .gitignore          Excludes node_modules/ and .env
├── README.md
└── AGENTS.md
```

## 5. API documentation

### External REST APIs

| API | Used for | Key required |
|---|---|---|
| [OMDb API](https://www.omdbapi.com/) | Search titles (`s=`) and fetch full title details (`i=`) | Yes (kept server-side in `.env`) |
| [Free Dictionary API](https://dictionaryapi.dev/) | Word definition, phonetic transcription, part of speech, and example | No |

### Local server endpoints (`server.js`)

| Method | URL | Description |
|---|---|---|
| GET | `/api/search?q=dune&type=movie&page=1` | Search movies/series (`q` must be 2–100 chars; `type` is `movie`, `series`, or empty) |
| GET | `/api/title/:imdbID` | Full details and plot for one title (e.g. `tt1375666`) |
| GET | `/api/featured` | Hand-picked titles for the home page (`{ easy: [...], challenge: [...] }`), cached for 6 hours |
| GET | `/db/watchlist`, `/db/words`, `/db/plans` | Read saved collections from `db.json` |
| POST | `/db/<collection>` | Create a new item |
| PATCH | `/db/<collection>/:id` | Update an item (e.g. `{ "watched": true }`) |
| DELETE | `/db/<collection>/:id` | Remove an item |

Successful OMDb responses are cached in memory for 10 minutes (featured titles for 6 hours) to stay well within the free 1,000 requests/day limit.

## 6. Features summary

- **Semantic & accessible HTML5:** `<header>`, `<nav>`, `<main>`, `<section>`, `<article>`, `<figure>`, `<figcaption>`, `<footer>`, skip link, sequential headings, descriptive `alt` text, keyboard-navigable tabs, `aria-live`, `aria-invalid`, and `aria-describedby`.
- **Design ("Apple-inspired Cinema"):** single optical neo-grotesk typography (`Inter` / SF Pro with size-specific negative tracking on display headings and tabular numerals), dark cinema hero dissolving seamlessly across a multi-stop gradient into a warm light studio canvas (`#F7F6F3`), an interactive macOS-style live preview window (poster, live CEFR ring, and clickable dictionary words), adaptive translucent navigation bar (`backdrop-filter: blur(22px)`), Vitrine-style two-tone section headlines, Apple TV+ ambient poster glow on title pages, macOS-style segmented tabs, instant pointer-down press feedback (`scale(0.97)`), and `prefers-reduced-motion`, `prefers-reduced-transparency`, and `prefers-contrast` support.
- **Responsive layout:** CSS Grid (6-column desktop shelves collapsing to 3-column tablet and 2-column mobile) + Flexbox + media queries at `960px` and `720px`.
- **Client-side form validation (`Study plan`):** explicit `<label for>` + `id` bindings, `event.preventDefault()`, required & format checks (letters-only name, email regex, CEFR level, title length, integer range `1–14`, start date not in the past, 20–200 char goal counter, checkbox confirmation), error summary banner, automatic focus on the first invalid field, and a clear success panel.
- **Asynchronous REST API integration:** centralized `request()` helper using `fetch()`, `async/await`, JSON parsing, and `try/catch`, with explicit **loading**, **success**, **empty**, and **error** (with retry button) states on every data view.
- **CRUD persistence:** Watchlist (add, mark watched, remove), Vocabulary (add, remove), and Study Plans (add, remove) persisted via JSON Server.

### How the English level is estimated

OMDb does not provide an official CEFR difficulty rating. CineLingo calculates a transparent client-side estimate (`analyseLanguage()` in `app.js`) from the plot text using average word length, share of long words (8+ letters), average sentence length, and a small genre adjustment. The UI explicitly states that this is an estimate rather than a certified CEFR test.

## 7. Group members and roles

| Member | Student ID | Primary responsibilities |
|---|---|---|
| **Ernar Usnatdinov** | 240116088 | Project concept, full-stack architecture (`app.js`, `server.js`), Apple-inspired UI design (`styles.css`), API proxy & validation implementation |
| **Zhieney Anuar** | 240116081 | Canva visual design alignment, testing (form validation, API states, responsive checks), documentation review & presentation prep |
| **Nur Dossymbek** | 240116067 | Content curation, UI/UX feedback, README & defense preparation, GitHub collaboration & QA testing |

*(All members reviewed the full codebase and prepared for the individual oral defense; see GitHub commit history for individual commits.)*

## 8. AI assistance disclosure

AI coding assistants were used responsibly throughout development under our direction and review:

- **Initial prototype & architecture (Claude, Anthropic):** assisted with brainstorming the educational concept, selecting OMDb + Free Dictionary APIs, scaffolding the Express proxy (`server.js`), JSON Server integration, initial React + `htm` components (`app.js`), and drafting the initial `README.md` and `AGENTS.md`.
- **Visual redesign, debugging & refactoring (Google Antigravity):** guided iterative UI/UX redesign passes (moving from dark glassmorphism to an Apple-inspired optical grotesk design system with a smooth dark-to-light hero gradient, interactive live preview window, and 6-column desktop shelves), diagnosed a local DNS issue with OMDb (`EAI_AGAIN`), fixed HTML entity decoding (`&apos;`) and tab scrollbar artifacts, simplified React hooks in `app.js` (removing `useMemo`, `useCallback`, and `createPortal`) for better readability, and polished responsive mobile breakpoints.
- **Student ownership & verification:** we directed every design decision, tested all features manually in the browser (search, filters, live OMDb & Dictionary calls, watchlist/vocabulary/plan CRUD, invalid & valid form submissions, and error states), inspected all source files, and can explain and modify the code during the individual oral defense.

## 9. Known limitations

- A free OMDb API key is limited to 1,000 requests per day.
- The English difficulty score (A2–C1) is a plot-based heuristic, not an official CEFR assessment.
- Data is stored locally in `db.json` (shared across sessions on the same local server instance).
- Some obscure titles in OMDb lack posters or plot summaries; fallback states are displayed gracefully.

## 10. Troubleshooting

| Problem | Solution |
|---|---|
| `"OMDB_API_KEY is missing"` | Copy `.env.example` to `.env`, paste your OMDb key, and restart `npm start` |
| `"Invalid API key!"` | Activate the key using the link sent to your email by OMDb |
| `"The movie service is unreachable"` | Check your internet/DNS connection (some ISP DNS servers fail to resolve `www.omdbapi.com`; switching DNS to `1.1.1.1` / `8.8.8.8` fixes it) |
| `"Cannot reach the server"` | Run `npm start` and open `http://localhost:3000` (do not open `index.html` directly via `file://`) |
| Port 3000 is already in use | Add `PORT=3001` in `.env` and open `http://localhost:3001` |
