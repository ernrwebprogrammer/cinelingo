/*
Student Names: Ernar Usnatdinov, Zhieney Anuar, Nur Dossymbek
Student IDs: 240116088, 240116081, 240116067
Course: PED 379 — Web Programming
Section: 02-P
Assignment: Midterm 2 Project
*/

/* =====================================================================
   CineLingo Front End — Quick Map of Sections
   1. Constants & Helpers          (text cleaning, poster fallback)
   2. Network / REST API Helpers   (fetch + async/await + try/catch)
   3. Language Level Heuristic     (A2-C1 score & plot word picker)
   4. Custom React Hooks           (useRoute, useCollection, useFeatured)
   5. Discover Page & Hero Preview (SearchForm, Results, HeroDemoWindow)
   6. Title Page & Dictionary      (Tabs, LanguageTab, WordPanel)
   7. Library Page                 (Watchlist & Vocabulary CRUD)
   8. Study Plan Form & Validation (validatePlan, PlanForm, PlanPage)
   9. Main App                     (shared state, nav sync, routing)
   ===================================================================== */

// React 18 + htm (local files in assets/vendor, no build step or JSX needed).
// Data flow: browser -> our server (/api/...) -> OMDb  |  browser -> /db/... (JSON Server)

'use strict';

const html = htm.bind(React.createElement);
const { useState, useEffect, useRef } = React;

const POSTER_FALLBACK = 'assets/images/poster-placeholder.svg';
const RECENT_KEY = 'cinelingo.recent';
const SUGGESTIONS = ['Friends', 'Inception', 'Spirited Away', 'The Office', 'Interstellar', 'Sherlock'];
const TYPE_LABELS = { movie: 'Movie', series: 'Series', episode: 'Episode', game: 'Game' };
const LEVELS = [
  ['A1', 'A1 - Beginner'],
  ['A2', 'A2 - Elementary'],
  ['B1', 'B1 - Intermediate'],
  ['B2', 'B2 - Upper intermediate'],
  ['C1', 'C1 - Advanced'],
  ['C2', 'C2 - Proficient'],
];

const hasValue = (value) => Boolean(value) && value !== 'N/A';
const HTML_ENTITIES = { '&apos;': "'", '&#39;': "'", '&quot;': '"', '&amp;': '&', '&lt;': '<', '&gt;': '>' };
const cleanText = (value) => (hasValue(value) ? String(value).replace(/&(?:apos|#39|quot|amp|lt|gt);/g, (m) => HTML_ENTITIES[m]) : '');
const posterOf = (poster) => (hasValue(poster) ? poster : POSTER_FALLBACK);
const posterAlt = (poster, title) => (hasValue(poster) ? `Poster of ${cleanText(title)}` : `No poster available for ${cleanText(title)}`);

function swapToFallback(event) {
  if (!event.target.src.endsWith(POSTER_FALLBACK)) event.target.src = POSTER_FALLBACK;
}

/* =====================================================================
   Network helpers (fetch + async/await + try/catch + JSON)
   ===================================================================== */

// One place for every request: turns network problems and HTTP errors into readable Errors.
async function request(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error('Cannot reach the server. Start the app with "npm start" and open http://localhost:3000.');
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    // some responses have no body
  }

  if (!response.ok) {
    throw new Error((data && (data.Error || data.error)) || `Request failed (${response.status}).`);
  }
  return data;
}

const searchTitles = (query, type, page) =>
  request(`/api/search?q=${encodeURIComponent(query)}&type=${encodeURIComponent(type)}&page=${page}`);

const getTitle = (id) => request(`/api/title/${encodeURIComponent(id)}`);
const getFeatured = () => request('/api/featured');

// JSON Server collections: GET list, POST add, PATCH change, DELETE remove
const jsonHeaders = { 'Content-Type': 'application/json' };
const db = {
  list: (name) => request(`/db/${name}`),
  add: (name, item) => request(`/db/${name}`, { method: 'POST', headers: jsonHeaders, body: JSON.stringify(item) }),
  patch: (name, id, changes) =>
    request(`/db/${name}/${id}`, { method: 'PATCH', headers: jsonHeaders, body: JSON.stringify(changes) }),
  remove: (name, id) => request(`/db/${name}/${id}`, { method: 'DELETE' }),
};

// Second API: Free Dictionary. Returns null when the word has no entry (HTTP 404 = "empty" state).
async function lookupWord(word) {
  let response;
  try {
    response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
  } catch {
    throw new Error('The dictionary is unreachable. Check your internet connection.');
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Dictionary error (${response.status}).`);

  const data = await response.json();
  const entry = data[0];
  const meaning = entry.meanings[0];
  const definition = meaning.definitions[0];
  const phonetic = entry.phonetic || (entry.phonetics.find((p) => p.text) || {}).text || '';
  return {
    word: entry.word,
    phonetic,
    partOfSpeech: meaning.partOfSpeech,
    definition: definition.definition,
    example: definition.example || '',
  };
}

/* =====================================================================
   Language helpers (our own heuristic - explained in README)
   ===================================================================== */

// Long function words that should not be offered as "words to learn"
const SKIP_WORDS = new Set([
  'because', 'through', 'between', 'without', 'another', 'himself', 'herself', 'themselves',
  'however', 'although', 'whether', 'everyone', 'everything', 'something', 'anything', 'nothing',
  'against', 'towards', 'together', 'whatever', 'meanwhile', 'instead', 'during', 'perhaps',
]);

const LEVEL_TEXT = {
  A2: 'Short sentences and everyday words. A friendly first step.',
  B1: 'Clear language with some new vocabulary. Good for building confidence.',
  B2: 'Richer vocabulary and longer sentences. Expect to pause for new words.',
  C1: 'Dense, advanced language. Try it with English subtitles.',
};
const LEVEL_SEGMENTS = [['A2', 22], ['B1', 20], ['B2', 18], ['C1', 40]];

function analyseLanguage(movie) {
  const plot = hasValue(movie.Plot) ? movie.Plot : '';
  const words = plot.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) || [];
  if (words.length < 10) return null; // too little text to judge

  const sentences = plot.split(/[.!?]+/).filter((s) => s.trim().length > 0);
  const letters = words.reduce((sum, w) => sum + w.length, 0);
  const avgWord = letters / words.length;
  const longShare = words.filter((w) => w.length >= 8).length / words.length;
  const avgSentence = words.length / Math.max(1, sentences.length);

  // Longer words, more long words and longer sentences all raise the score.
  let score = (avgWord - 3.8) * 18 + longShare * 120 + (avgSentence - 10) * 1.2;
  const genres = hasValue(movie.Genre) ? movie.Genre.split(',').map((g) => g.trim()) : [];
  if (genres.some((g) => ['Animation', 'Family', 'Comedy'].includes(g))) score -= 6;
  if (genres.some((g) => ['Documentary', 'Biography', 'History', 'War', 'Sci-Fi'].includes(g))) score += 6;
  score = Math.max(0, Math.min(100, Math.round(score)));

  const level = score < 22 ? 'A2' : score < 42 ? 'B1' : score < 60 ? 'B2' : 'C1';
  return { level, score, avgWord, longShare, avgSentence, wordCount: words.length };
}

// Long lowercase words from the plot. Capitalised words (names, sentence starts) are skipped on purpose.
function pickWords(text, limit = 8) {
  const seen = new Set();
  const picked = [];
  for (const word of text.match(/\b[a-z]{7,}\b/g) || []) {
    if (SKIP_WORDS.has(word) || seen.has(word)) continue;
    seen.add(word);
    picked.push(word);
  }
  return picked.sort((a, b) => b.length - a.length).slice(0, limit);
}

/* =====================================================================
   Hooks
   ===================================================================== */

// Tiny hash router: #/  #/title/tt123  #/library  #/plan
function parseRoute() {
  const hash = window.location.hash.replace(/^#/, '') || '/';
  const titleMatch = hash.match(/^\/title\/(tt\d+)$/);
  if (titleMatch) return { name: 'title', id: titleMatch[1] };
  if (hash === '/library') return { name: 'library' };
  if (hash === '/plan') return { name: 'plan' };
  return { name: 'home' };
}

function useRoute() {
  const [route, setRoute] = useState(parseRoute);
  useEffect(() => {
    const onChange = () => {
      setRoute(parseRoute());
      window.scrollTo(0, 0);
      const main = document.getElementById('main');
      if (main) main.focus({ preventScroll: true });
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

// One JSON Server collection (watchlist / words / plans) with add, patch and remove.
function useCollection(name) {
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | ready | offline

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const list = await db.list(name);
        if (!cancelled) {
          setItems(list);
          setStatus('ready');
        }
      } catch {
        if (!cancelled) {
          setItems([]);
          setStatus('offline');
        }
      }
    }
    load();
    return () => { cancelled = true; };
  }, [name]);

  const add = async (item) => {
    const saved = await db.add(name, item);
    setItems((current) => [...current, saved]);
    return saved;
  };
  const patch = async (id, changes) => {
    const updated = await db.patch(name, id, changes);
    setItems((current) => current.map((item) => (item.id === id ? updated : item)));
  };
  const remove = async (id) => {
    await db.remove(name, id);
    setItems((current) => current.filter((item) => item.id !== id));
  };

  return { items, status, add, patch, remove };
}

/* =====================================================================
   Small shared components
   ===================================================================== */

// Loads the hand-picked shelves once, only while the home page is open.
function useFeatured(enabled) {
  const [state, setState] = useState({ status: 'idle', data: null, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || state.status === 'success') return undefined;
    let cancelled = false;
    setState({ status: 'loading', data: null, error: '' });
    getFeatured()
      .then((data) => { if (!cancelled) setState({ status: 'success', data, error: '' }); })
      .catch((error) => { if (!cancelled) setState({ status: 'error', data: null, error: error.message }); });
    return () => { cancelled = true; };
  }, [enabled, attempt]);

  return { ...state, retry: () => setAttempt((n) => n + 1) };
}

function StatusPanel({ kind, title, children, action }) {
  const role = kind === 'error' ? 'alert' : 'status';
  return html`
    <div className=${'status ' + kind} role=${role}>
      <h2>${title}</h2>
      <p>${children}</p>
      ${action}
    </div>`;
}

function SkeletonGrid({ count }) {
  return html`
    <ul className="grid" aria-hidden="true">
      ${Array.from({ length: count }, (_, index) => html`
        <li key=${index} className="card skeleton">
          <div className="card-poster"></div>
          <div className="skeleton-line"></div>
          <div className="skeleton-line short"></div>
        </li>`)}
    </ul>`;
}

function MovieCard({ movie, saved, index = 0 }) {
  const rating = parseFloat(movie.imdbRating);
  const title = cleanText(movie.Title);
  return html`
    <li className="card" style=${{ '--i': index }}>
      <a className="card-link" href=${'#/title/' + movie.imdbID}>
        <div className="card-poster">
          <img src=${posterOf(movie.Poster)} alt=${posterAlt(movie.Poster, title)}
               loading="lazy" referrerPolicy="no-referrer" onError=${swapToFallback} />
        </div>
        <div className="card-info">
          <h3 className="card-title">${title}</h3>
          <p className="card-meta">${movie.Year} · ${TYPE_LABELS[movie.Type] || movie.Type}</p>
        </div>
      </a>
      ${saved ? html`<span className="card-badge">Saved</span>` : null}
      ${Number.isNaN(rating) ? null : html`<span className="card-rating" aria-label=${'IMDb rating ' + rating}>${rating.toFixed(1)}</span>`}
    </li>`;
}

/* =====================================================================
   Discover page: search + results
   ===================================================================== */

function SearchForm({ search, recent, onSearch, onType }) {
  const [value, setValue] = useState(search.query);
  const [error, setError] = useState('');

  useEffect(() => {
    setValue(search.query);
  }, [search.query]);

  function run(text) {
    setValue(text);
    setError('');
    onSearch(text, search.type);
  }

  function submit(event) {
    event.preventDefault();
    const text = value.trim();
    if (text.length < 2) {
      setError('Type at least 2 characters to search.');
      return;
    }
    run(text);
  }

  const types = [['', 'All'], ['movie', 'Movies'], ['series', 'Series']];
  const quick = recent.length > 0 ? recent : SUGGESTIONS;

  return html`
    <div>
      <form className=${'search' + (error ? ' invalid' : '')} onSubmit=${submit} autoComplete="off" noValidate>
        <label htmlFor="title-input" className="sr-only">Movie or series title</label>
        <input type="text" id="title-input" name="title" placeholder="Search a movie or series…"
               value=${value} onChange=${(e) => setValue(e.target.value)}
               aria-invalid=${Boolean(error)} aria-describedby=${error ? 'search-error' : undefined} />
        <button type="submit" className="btn" disabled=${search.status === 'loading'}>Search</button>
      </form>
      <p id="search-error" className="field-error" role="alert">${error}</p>

      <fieldset className="type-filter">
        <legend className="sr-only">Show only</legend>
        ${types.map(([type, label]) => html`
          <${React.Fragment} key=${type || 'all'}>
            <input type="radio" name="type" id=${'type-' + (type || 'all')} value=${type}
                   checked=${search.type === type} onChange=${() => onType(type)} />
            <label htmlFor=${'type-' + (type || 'all')}>${label}</label>
          <//>`)}
      </fieldset>

      <div className="chips">
        <span className="chips-label">${recent.length > 0 ? 'Recent:' : 'Try:'}</span>
        ${quick.map((text) => html`
          <button key=${text} type="button" className="chip" onClick=${() => run(text)}>${text}</button>`)}
      </div>
    </div>`;
}

function Results({ search, savedIds, onRetry, onMore, onReset }) {
  if (search.status === 'idle') return null;

  if (search.status === 'loading') {
    return html`
      <section className="content-band" aria-busy="true" aria-label="Loading results">
        <div className="container">
          <${SkeletonGrid} count=${10} />
        </div>
      </section>`;
  }

  if (search.status === 'error') {
    return html`
      <section className="content-band">
        <div className="container">
          <${StatusPanel} kind="error" title="Something went wrong"
            action=${html`<button type="button" className="btn" onClick=${onRetry}>Try again</button>`}>
            ${search.error}
          <//>
        </div>
      </section>`;
  }

  if (search.status === 'empty') {
    return html`
      <section className="content-band">
        <div className="container">
          <${StatusPanel} kind="empty" title=${'No results for “' + search.query + '”'}
            action=${html`<button type="button" className="btn ghost" onClick=${onReset}>Back to featured picks</button>`}>
            Check the spelling, try a shorter title, or switch the filter to “All”.
          <//>
        </div>
      </section>`;
  }

  const hasMore = search.results.length < search.total;
  return html`
    <section className="content-band" aria-labelledby="results-title">
      <div className="container">
        <div className="results-head">
          <div>
            <h2 id="results-title" className="label">Results for “${search.query}”</h2>
            <span className="count">${search.results.length} of ${search.total}</span>
          </div>
          <button type="button" className="link-btn" onClick=${onReset}>Clear search</button>
        </div>
        <ul className="grid">
          ${search.results.map((movie, index) => html`
            <${MovieCard} key=${movie.imdbID} movie=${movie} saved=${savedIds.has(movie.imdbID)} index=${index % 20} />`)}
        </ul>
        ${hasMore ? html`
          <div className="more">
            <button type="button" className="btn ghost" onClick=${onMore} disabled=${search.loadingMore}>
              ${search.loadingMore ? 'Loading…' : 'Show more'}
            </button>
          </div>` : null}
      </div>
    </section>`;
}

// One featured title is promoted per day (same title all day, changes at midnight UTC).
function pickSpotlight(data) {
  const all = [...data.challenge, ...data.easy].filter((movie) => hasValue(movie.Poster));
  if (all.length === 0) return null;
  return all[Math.floor(Date.now() / 864e5) % all.length];
}

// Interactive macOS-style preview window bridging the dark cinema hero into the light canvas.
function HeroDemoWindow({ featured, spotlight }) {
  const candidates = [];
  if (featured.status === 'success' && featured.data) {
    const pool = [spotlight, ...featured.data.challenge, ...featured.data.easy];
    for (const item of pool) {
      if (!item || !hasValue(item.Poster) || !hasValue(item.Plot)) continue;
      if (candidates.some((m) => m.imdbID === item.imdbID)) continue;
      candidates.push(item);
      if (candidates.length === 3) break;
    }
  }

  const [activeId, setActiveId] = useState(null);
  const movie = candidates.find((m) => m.imdbID === activeId) || candidates[0] || null;
  const plot = movie ? cleanText(movie.Plot) : '';
  const words = pickWords(plot, 5);
  const analysis = movie ? analyseLanguage(movie) : null;

  const [selectedWord, setSelectedWord] = useState('');
  const [dict, setDict] = useState({ status: 'idle', entry: null });

  const currentWord = words.includes(selectedWord) ? selectedWord : words[0] || '';

  useEffect(() => {
    if (!currentWord) return undefined;
    let cancelled = false;
    setDict({ status: 'loading', entry: null });
    lookupWord(currentWord)
      .then((entry) => {
        if (!cancelled) setDict({ status: entry ? 'found' : 'empty', entry });
      })
      .catch(() => {
        if (!cancelled) setDict({ status: 'error', entry: null });
      });
    return () => { cancelled = true; };
  }, [currentWord]);

  if (featured.status === 'idle' || featured.status === 'loading') {
    return html`
      <div className="demo-window demo-skeleton" aria-hidden="true">
        <div className="demo-bar">
          <div className="demo-dots"><span></span><span></span><span></span></div>
          <span className="demo-bar-title">CineLingo — Live Preview</span>
          <span></span>
        </div>
        <div className="demo-grid">
          <div className="demo-film">
            <div className="demo-poster-skel"></div>
            <div className="demo-meta-skel">
              <div className="skeleton-line"></div>
              <div className="skeleton-line short"></div>
            </div>
          </div>
          <div className="demo-vocab">
            <div className="skeleton-line short"></div>
            <div className="skeleton-line"></div>
            <div className="skeleton-line"></div>
          </div>
        </div>
      </div>`;
  }

  if (!movie) {
    return html`
      <div className="demo-window">
        <div className="demo-bar">
          <div className="demo-dots" aria-hidden="true"><span></span><span></span><span></span></div>
          <span className="demo-bar-title">CineLingo — Live Preview</span>
          <span></span>
        </div>
        <div className="demo-fallback">
          <div className="demo-ring" data-level="B1" style=${{ '--p': 48 }} aria-hidden="true"><span>B1</span></div>
          <div>
            <h2>Search any film to inspect its English</h2>
            <p>See an instant A2–C1 difficulty estimate, tap unfamiliar plot words for real dictionary definitions, and save them to your library.</p>
          </div>
        </div>
      </div>`;
  }

  const title = cleanText(movie.Title);
  const rating = parseFloat(movie.imdbRating);

  return html`
    <div className="demo-window" aria-label="Interactive movie language preview">
      <div className="demo-bar">
        <div className="demo-dots" aria-hidden="true"><span></span><span></span><span></span></div>
        <span className="demo-bar-title">CineLingo — Live Preview</span>
        <div className="demo-switcher" role="group" aria-label="Preview a featured title">
          ${candidates.map((item) => html`
            <button key=${item.imdbID} type="button"
                    className=${'demo-tab' + (item.imdbID === movie.imdbID ? ' active' : '')}
                    aria-pressed=${item.imdbID === movie.imdbID}
                    onClick=${() => setActiveId(item.imdbID)}>
              ${cleanText(item.Title)}
            </button>`)}
        </div>
      </div>

      <div className="demo-grid">
        <div className="demo-film">
          <a className="demo-poster-link" href=${'#/title/' + movie.imdbID} aria-label=${'Open ' + title}>
            <img className="demo-poster" src=${posterOf(movie.Poster)} alt=${posterAlt(movie.Poster, title)}
                 referrerPolicy="no-referrer" onError=${swapToFallback} />
          </a>
          <div className="demo-film-info">
            <p className="demo-kicker">Spotlight preview</p>
            <h2 className="demo-title">${title}</h2>
            <p className="demo-meta">
              ${movie.Year}${Number.isNaN(rating) ? '' : ` · ★ ${rating.toFixed(1)}`}
            </p>
            ${analysis ? html`
              <div className="demo-level">
                <div className="demo-ring" data-level=${analysis.level} style=${{ '--p': analysis.score }} aria-hidden="true">
                  <span>${analysis.level}</span>
                </div>
                <div className="demo-level-copy">
                  <b>Estimated ${analysis.level}</b>
                  <span>${LEVEL_TEXT[analysis.level]}</span>
                </div>
              </div>` : null}
          </div>
        </div>

        <div className="demo-vocab">
          <div className="demo-vocab-head">
            <span className="demo-kicker">Tap a word from the plot</span>
            <a className="demo-open-link" href=${'#/title/' + movie.imdbID}>Open full breakdown →</a>
          </div>
          ${words.length > 0 ? html`
            <div className="demo-word-chips">
              ${words.map((word) => html`
                <button key=${word} type="button"
                        className=${'demo-word-chip' + (word === currentWord ? ' active' : '')}
                        aria-pressed=${word === currentWord}
                        onClick=${() => setSelectedWord(word)}>
                  ${word}
                </button>`)}
            </div>` : null}

          <div className="demo-def-box" aria-live="polite">
            ${dict.status === 'loading' ? html`<p className="demo-def-muted">Looking up “${currentWord}”…</p>` : null}
            ${dict.status === 'empty' ? html`<p className="demo-def-muted">No dictionary entry for “${currentWord}”. Try another word above.</p>` : null}
            ${dict.status === 'error' ? html`<p className="demo-def-muted">Dictionary unavailable right now. Open the title to explore more.</p>` : null}
            ${dict.status === 'found' && dict.entry ? html`
              <div>
                <div className="demo-def-head">
                  <strong>${dict.entry.word}</strong>
                  ${dict.entry.phonetic ? html`<span className="demo-phonetic">${dict.entry.phonetic}</span>` : null}
                  <span className="demo-pos">${dict.entry.partOfSpeech}</span>
                </div>
                <p className="demo-def-text">${dict.entry.definition}</p>
                ${dict.entry.example ? html`<p className="demo-def-ex">“${dict.entry.example}”</p>` : null}
              </div>` : null}
          </div>
        </div>
      </div>
    </div>`;
}

function HowItWorks() {
  const steps = [
    [
      html`<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="9" r="6"/><path d="m17 17-3.5-3.5"/></svg>`,
      'Find any movie or series',
      'Search the OMDb catalogue or pick straight from our curated shelves.',
    ],
    [
      html`<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M10 6v4l2.8 1.8"/></svg>`,
      'See the language level instantly',
      'Get an A2–C1 difficulty estimate from word length, vocabulary and sentences.',
    ],
    [
      html`<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H16v15H6.5A2.5 2.5 0 0 1 4 14.5z"/><path d="M4 14.5A2.5 2.5 0 0 1 6.5 12H16"/></svg>`,
      'Collect words & build a habit',
      'Tap plot words for live definitions and save them with a weekly study plan.',
    ],
  ];
  return html`
    <section className="pillars-band" aria-label="How CineLingo works">
      <div className="container">
        <ul className="pillars-grid">
          ${steps.map(([icon, heading, desc]) => html`
            <li key=${heading} className="pillar-item">
              <span className="pillar-icon">${icon}</span>
              <h2>${heading}</h2>
              <p>${desc}</p>
            </li>`)}
        </ul>
      </div>
    </section>`;
}

function Shelf({ number, tag, title, subtitle, items, savedIds }) {
  if (!items || items.length === 0) return null;
  const id = 'shelf-' + title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return html`
    <section className="shelf-band" aria-labelledby=${id}>
      <div className="container">
        <div className="vitrine-head">
          <p className="vitrine-kicker"><span>${number}</span><span>—</span><span>${tag}</span></p>
          <h2 id=${id} className="vitrine-title">
            ${title}. <span className="muted-line">${subtitle}.</span>
          </h2>
        </div>
        <ul className="shelf">
          ${items.map((movie, index) => html`
            <${MovieCard} key=${movie.imdbID} movie=${movie} saved=${savedIds.has(movie.imdbID)} index=${index} />`)}
        </ul>
      </div>
    </section>`;
}

function Featured({ featured, savedIds }) {
  if (featured.status === 'idle' || featured.status === 'loading') {
    return html`
      <section className="shelf-band" aria-busy="true" aria-label="Loading our picks">
        <div className="container">
          <ul className="shelf" aria-hidden="true">
            ${Array.from({ length: 6 }, (_, index) => html`
              <li key=${index} className="card skeleton">
                <div className="card-poster"></div>
                <div className="skeleton-line"></div>
                <div className="skeleton-line short"></div>
              </li>`)}
          </ul>
        </div>
      </section>`;
  }

  if (featured.status === 'error') {
    return html`
      <section className="content-band">
        <div className="container">
          <${StatusPanel} kind="error" title="Could not load our picks"
            action=${html`<button type="button" className="btn" onClick=${featured.retry}>Try again</button>`}>
            ${featured.error}
          <//>
        </div>
      </section>`;
  }

  return html`
    <div>
      <${Shelf} number="01" tag="A2–B1 · Beginner friendly" title="Easy to start"
        subtitle="Clear everyday dialogue to build confidence"
        items=${featured.data.easy} savedIds=${savedIds} />
      <${Shelf} number="02" tag="B2–C1 · Advanced" title="Challenge yourself"
        subtitle="Faster speech and richer vocabulary"
        items=${featured.data.challenge} savedIds=${savedIds} />
      <section className="easter-band" aria-label="Closing note">
        <div className="container">
          <figure className="cinema-easter">
            <div className="cinema-easter-frame">
              <img src="assets/images/not-so-cinema.jpg" alt="Martin Scorsese meme captioned Maybe not so cinema" loading="lazy" />
            </div>
            <figcaption>
              <strong>End of the reel. Now go watch a movie.</strong>
              <span>Hand-picked titles — open any film to see its level and vocabulary.</span>
            </figcaption>
          </figure>
        </div>
      </section>
    </div>`;
}

function HomePage({ search, recent, savedIds, featured, onSearch, onType, onRetry, onMore, onReset }) {
  const idle = search.status === 'idle';
  const spotlight = featured.status === 'success' ? pickSpotlight(featured.data) : null;

  return html`
    <div aria-labelledby="home-title">
      <section className=${'hero-band' + (idle ? '' : ' compact')}>
        ${idle && spotlight && hasValue(spotlight.Poster) ? html`
          <div className="hero-backdrop" style=${{ backgroundImage: `url("${spotlight.Poster}")` }} aria-hidden="true"></div>` : null}
        <div className="container">
          <div className="hero-center">
            <span className="hero-pill">Learn English through cinema</span>
            <h1 id="home-title" className="hero-display">
              Find something to watch.<br />Learn the words inside it.
            </h1>
            <p className="hero-lead">
              Search any movie or series, see how challenging its English is, and save vocabulary straight from the story.
            </p>
            <${SearchForm} search=${search} recent=${recent} onSearch=${onSearch} onType=${onType} />
          </div>
          ${idle ? html`
            <div className="hero-demo-wrap">
              <${HeroDemoWindow} featured=${featured} spotlight=${spotlight} />
            </div>` : null}
        </div>
      </section>

      ${idle ? html`
        <${React.Fragment}>
          <${HowItWorks} />
          <${Featured} featured=${featured} savedIds=${savedIds} />
        <//>` : html`
        <${Results} search=${search} savedIds=${savedIds} onRetry=${onRetry} onMore=${onMore} onReset=${onReset} />`}
    </div>`;
}

/* =====================================================================
   Title page: tabs Overview / Language / Details
   ===================================================================== */

function Tabs({ tabs, label }) {
  const [active, setActive] = useState(tabs[0].id);
  const refs = useRef({});

  function onKeyDown(event, index) {
    let next = null;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = tabs.length - 1;
    if (next === null) return;
    event.preventDefault();
    setActive(tabs[next].id);
    refs.current[tabs[next].id].focus();
  }

  const current = tabs.find((tab) => tab.id === active) || tabs[0];
  return html`
    <div className="tabs">
      <div className="tablist" role="tablist" aria-label=${label}>
        ${tabs.map((tab, index) => html`
          <button key=${tab.id} type="button" role="tab" className="tab"
                  ref=${(element) => { refs.current[tab.id] = element; }}
                  id=${'tab-' + tab.id} aria-controls=${'panel-' + tab.id}
                  aria-selected=${active === tab.id} tabIndex=${active === tab.id ? 0 : -1}
                  onClick=${() => setActive(tab.id)} onKeyDown=${(e) => onKeyDown(e, index)}>
            ${tab.label}
          </button>`)}
      </div>
      <div className="tabpanel" role="tabpanel" id=${'panel-' + current.id}
           aria-labelledby=${'tab-' + current.id} tabIndex="0">
        ${current.content}
      </div>
    </div>`;
}

function DetailList({ rows }) {
  const shown = rows.filter(([, value]) => hasValue(value));
  if (shown.length === 0) return html`<p className="note">No details available.</p>`;
  return html`
    <dl className="details">
      ${shown.map(([label, value]) => html`
        <${React.Fragment} key=${label}><dt>${label}</dt><dd>${cleanText(value)}</dd><//>`)}
    </dl>`;
}

function OverviewTab({ movie }) {
  const [open, setOpen] = useState(false);
  const plot = hasValue(movie.Plot) ? cleanText(movie.Plot) : 'No plot available.';
  const long = plot.length > 320;

  return html`
    <div>
      <p className=${'plot' + (long && !open ? ' clamped' : '')}>${plot}</p>
      ${long ? html`
        <button type="button" className="link-btn plot-toggle" aria-expanded=${open}
                onClick=${() => setOpen(!open)}>${open ? 'Show less' : 'Read more'}</button>` : null}
      <${DetailList} rows=${[['Director', movie.Director], ['Writer', movie.Writer], ['Cast', movie.Actors]]} />
    </div>`;
}

function DetailsTab({ movie }) {
  return html`
    <${DetailList} rows=${[
      ['Released', movie.Released],
      ['Runtime', movie.Runtime],
      ['Rated', movie.Rated],
      ['Language', movie.Language],
      ['Country', movie.Country],
      ['Seasons', movie.totalSeasons],
      ['Awards', movie.Awards],
      ['Box office', movie.BoxOffice],
      ['IMDb votes', movie.imdbVotes],
    ]} />`;
}

// Shows the dictionary entry for one word and lets the student save it to the vocabulary list.
function WordPanel({ word, movie, words, notify }) {
  const [state, setState] = useState({ status: 'loading', entry: null, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading', entry: null, error: '' });
    lookupWord(word)
      .then((entry) => {
        if (cancelled) return;
        setState(entry ? { status: 'found', entry, error: '' } : { status: 'empty', entry: null, error: '' });
      })
      .catch((error) => {
        if (!cancelled) setState({ status: 'error', entry: null, error: error.message });
      });
    return () => { cancelled = true; };
  }, [word, attempt]);

  const alreadySaved = words.items.some((item) => item.word === word);

  async function save() {
    try {
      await words.add({
        word,
        definition: state.entry.definition,
        partOfSpeech: state.entry.partOfSpeech,
        title: movie.Title,
        imdbID: movie.imdbID,
      });
      notify(`“${word}” saved to your vocabulary.`);
    } catch (error) {
      notify(`Could not save the word: ${error.message}`, true);
    }
  }

  let body;
  if (state.status === 'loading') {
    body = html`<p className="muted" role="status">Looking up “${word}”…</p>`;
  } else if (state.status === 'error') {
    body = html`
      <div>
        <p className="error-text" role="alert">${state.error}</p>
        <button type="button" className="btn ghost" onClick=${() => setAttempt(attempt + 1)}>Try again</button>
      </div>`;
  } else if (state.status === 'empty') {
    body = html`<p className="muted" role="status">No definition found for “${word}”. Try another word.</p>`;
  } else {
    const { entry } = state;
    body = html`
      <div>
        <h4>${entry.word}<span className="word-phonetic">${entry.phonetic}</span></h4>
        <p className="word-pos">${entry.partOfSpeech}</p>
        <p className="word-def">${entry.definition}</p>
        ${entry.example ? html`<p className="word-example">“${entry.example}”</p>` : null}
        <button type="button" className=${'btn' + (alreadySaved ? ' done' : '')}
                disabled=${alreadySaved || words.status === 'offline'} onClick=${save}>
          ${alreadySaved ? 'In your vocabulary ✓' : 'Save to vocabulary'}
        </button>
      </div>`;
  }

  return html`<div className="word-panel" aria-live="polite">${body}</div>`;
}

function LanguageTab({ movie, words, notify }) {
  const analysis = analyseLanguage(movie);
  const candidates = pickWords(hasValue(movie.Plot) ? movie.Plot : '');
  const [selected, setSelected] = useState(null);

  if (!analysis) {
    return html`<p className="note">This title has too little text to estimate its language level.</p>`;
  }

  const spokenEnglish = !hasValue(movie.Language) || /english/i.test(movie.Language);
  const marker = Math.max(2, Math.min(98, analysis.score));

  return html`
    <div className="language-panel" data-level=${analysis.level}>
      <div className="level-box">
        <div className="level-badge" style=${{ '--p': analysis.score }} aria-hidden="true"><span>${analysis.level}</span></div>
        <div className="level-text">
          <h3>Estimated level: ${analysis.level}</h3>
          <p>${LEVEL_TEXT[analysis.level]}</p>
        </div>
      </div>

      <div className="scale" aria-hidden="true">
        <div className="scale-bar">
          ${LEVEL_SEGMENTS.map(([name, weight]) => html`
            <span key=${name} className=${name === analysis.level ? 'on' : ''} style=${{ flex: weight }}></span>`)}
        </div>
        <div className="scale-marker" style=${{ left: marker + '%' }}></div>
        <div className="scale-labels">
          ${LEVEL_SEGMENTS.map(([name, weight]) => html`<span key=${name} style=${{ flex: weight }}>${name}</span>`)}
        </div>
      </div>

      <ul className="metrics">
        <li><b>${analysis.avgWord.toFixed(1)}</b><span>letters per word</span></li>
        <li><b>${Math.round(analysis.longShare * 100)}%</b><span>long words (8+)</span></li>
        <li><b>${analysis.avgSentence.toFixed(1)}</b><span>words per sentence</span></li>
      </ul>

      <p className="note">
        This is a simple estimate based on the plot text (word length, long words, sentence length and genre),
        not an official test.
        ${spokenEnglish ? '' : ' The original audio is not only English (' + movie.Language + '), so look for English subtitles or dubbing.'}
      </p>

      <div className="words">
        <h3 className="label">Words to watch for</h3>
        ${candidates.length === 0
          ? html`<p className="note">No hard words found in this plot.</p>`
          : html`
            <div className="word-chips">
              ${candidates.map((word) => html`
                <button key=${word} type="button" className="word-chip" aria-pressed=${selected === word}
                        onClick=${() => setSelected(selected === word ? null : word)}>${word}</button>`)}
            </div>`}
        ${selected ? html`<${WordPanel} key=${selected} word=${selected} movie=${movie} words=${words} notify=${notify} />` : null}
      </div>
    </div>`;
}

function TitlePage({ id, watchlist, words, onPlan, notify }) {
  const [state, setState] = useState({ status: 'loading', movie: null, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading', movie: null, error: '' });
    getTitle(id)
      .then((data) => {
        if (cancelled) return;
        if (data.Response === 'False') {
          setState({ status: 'error', movie: null, error: data.Error || 'Title not found.' });
        } else {
          setState({ status: 'success', movie: data, error: '' });
        }
      })
      .catch((error) => {
        if (!cancelled) setState({ status: 'error', movie: null, error: error.message });
      });
    return () => { cancelled = true; };
  }, [id, attempt]);

  const movie = state.movie;
  const analysis = movie ? analyseLanguage(movie) : null;

  useEffect(() => {
    if (movie) document.title = `${cleanText(movie.Title)} - CineLingo`;
    return () => { document.title = 'CineLingo - Learn English with Movies'; };
  }, [movie]);

  const back = html`<a className="back-link" href="#/">← Back to search</a>`;

  if (state.status === 'loading') {
    return html`
      <div className="film-page" aria-busy="true" aria-label="Loading title">
        <div className="container">
          ${back}
          <div className="film skeleton">
            <div className="poster-wrap"></div>
            <div>
              <div className="skeleton-line" style=${{ height: '44px', width: '68%' }}></div>
              <div className="skeleton-line"></div>
              <div className="skeleton-line short"></div>
            </div>
          </div>
        </div>
      </div>`;
  }

  if (state.status === 'error') {
    return html`
      <section className="film-page">
        <div className="container">
          ${back}
          <${StatusPanel} kind="error" title="Could not load this title"
            action=${html`<button type="button" className="btn" onClick=${() => setAttempt(attempt + 1)}>Try again</button>`}>
            ${state.error}
          <//>
        </div>
      </section>`;
  }

  const title = cleanText(movie.Title);
  const saved = watchlist.items.some((item) => item.imdbID === movie.imdbID);
  const rating = parseFloat(movie.imdbRating);
  const critics = (movie.Ratings || []).filter((r) => /Rotten Tomatoes|Metacritic/.test(r.Source));
  const genreList = hasValue(movie.Genre) ? movie.Genre.split(',').map((g) => g.trim()) : [];
  const metaParts = [
    hasValue(movie.Director) ? 'Directed by ' + cleanText(movie.Director) : '',
    hasValue(movie.Runtime) ? movie.Runtime : '',
    hasValue(movie.Rated) ? movie.Rated : '',
  ].filter(Boolean);

  async function addToWatchlist() {
    try {
      await watchlist.add({
        imdbID: movie.imdbID,
        title,
        year: movie.Year,
        type: movie.Type,
        poster: movie.Poster,
        watched: false,
      });
      notify(`“${title}” added to your watchlist.`);
    } catch (error) {
      notify(`Could not save: ${error.message}`, true);
    }
  }

  const tabs = [
    { id: 'overview', label: 'Overview', content: html`<${OverviewTab} movie=${movie} />` },
    { id: 'language', label: 'Language', content: html`<${LanguageTab} movie=${movie} words=${words} notify=${notify} />` },
    { id: 'details', label: 'Details', content: html`<${DetailsTab} movie=${movie} />` },
  ];

  return html`
    <div className="film-page" aria-labelledby="film-title">
      ${hasValue(movie.Poster) ? html`
        <div className="film-ambient" style=${{ backgroundImage: `url("${movie.Poster}")` }} aria-hidden="true"></div>` : null}
      <div className="container">
        ${back}
        <article className="film">
          <div className="poster-wrap">
            <img src=${posterOf(movie.Poster)} alt=${posterAlt(movie.Poster, title)}
                 referrerPolicy="no-referrer" onError=${swapToFallback} />
          </div>

          <div className="film-body">
            <div className="film-kicker">
              <span>${TYPE_LABELS[movie.Type] || movie.Type || 'Title'}</span>
              ${hasValue(movie.Year) ? html`<span>·</span><span>${movie.Year}</span>` : null}
              ${analysis ? html`<span className="level-pill" data-level=${analysis.level}>Est. ${analysis.level}</span>` : null}
            </div>
            <h1 id="film-title" className="film-title">${title}</h1>
            ${metaParts.length > 0 ? html`<p className="film-meta">${metaParts.join(' · ')}</p>` : null}
            ${genreList.length > 0 ? html`
              <ul className="film-genres" aria-label="Genres">
                ${genreList.map((genre) => html`<li key=${genre} className="pill">${genre}</li>`)}
              </ul>` : null}

            <div className="rating-row">
              ${Number.isNaN(rating)
                ? html`<p className="rating-none">Not rated yet</p>`
                : html`
                  <div className="rating">
                    <span className="stars" aria-hidden="true">
                      <span className="stars-fill" style=${{ width: rating * 10 + '%' }}></span>
                    </span>
                    <span className="rating-value">${rating} / 10</span>
                  </div>`}
              ${critics.length > 0 ? html`
                <ul className="critics" aria-label="Other ratings">
                  ${critics.map((r) => html`<li key=${r.Source}><b>${r.Value}</b><span>${r.Source}</span></li>`)}
                </ul>` : null}
            </div>

            <div className="actions">
              <button type="button" className=${'btn' + (saved ? ' done' : '')}
                      disabled=${saved || watchlist.status === 'offline'} onClick=${addToWatchlist}>
                ${saved ? 'In your watchlist ✓' : 'Add to watchlist'}
              </button>
              <button type="button" className="btn ghost" onClick=${() => onPlan(title)}>Make a study plan</button>
            </div>

            <${Tabs} tabs=${tabs} label="About this title" />
          </div>
        </article>
      </div>
    </div>`;
}

/* =====================================================================
   Library page: watchlist + vocabulary (JSON Server CRUD)
   ===================================================================== */

function WatchlistCard({ item, onToggle, onRemove }) {
  return html`
    <li className=${'card wl-card' + (item.watched ? ' watched' : '')}>
      <a className="card-link" href=${'#/title/' + item.imdbID}>
        <div className="card-poster">
          <img src=${posterOf(item.poster)} alt=${posterAlt(item.poster, item.title)}
               loading="lazy" referrerPolicy="no-referrer" onError=${swapToFallback} />
        </div>
        <div className="card-info">
          <h3 className="card-title">${item.title}</h3>
          <p className="card-meta">${item.year}</p>
          ${item.watched ? html`<span className="wl-status">Watched</span>` : null}
        </div>
      </a>
      <div className="wl-tools">
        <button type="button" className="wl-tool" aria-pressed=${Boolean(item.watched)}
                aria-label=${item.watched ? `Mark ${item.title} as not watched` : `Mark ${item.title} as watched`}
                onClick=${() => onToggle(item)}>✓</button>
        <button type="button" className="wl-tool remove" aria-label=${`Remove ${item.title} from watchlist`}
                onClick=${() => onRemove(item)}>×</button>
      </div>
    </li>`;
}

function LibraryPage({ watchlist, words, plansCount, notify }) {
  async function toggleWatched(item) {
    try {
      await watchlist.patch(item.id, { watched: !item.watched });
    } catch (error) {
      notify(`Could not update the title: ${error.message}`, true);
    }
  }
  async function removeTitle(item) {
    try {
      await watchlist.remove(item.id);
      notify(`“${item.title}” removed from your watchlist.`);
    } catch (error) {
      notify(`Could not remove the title: ${error.message}`, true);
    }
  }
  async function removeWord(item) {
    try {
      await words.remove(item.id);
      notify(`“${item.word}” removed from your vocabulary.`);
    } catch (error) {
      notify(`Could not remove the word: ${error.message}`, true);
    }
  }

  const offline = watchlist.status === 'offline' || words.status === 'offline';
  const watchedCount = watchlist.items.filter((item) => item.watched).length;

  return html`
    <div className="light-page">
      <header className="page-intro">
        <div className="container">
          <p className="vitrine-kicker">Your progress</p>
          <h1 className="page-title">
            My library. <span className="muted-line">Films to watch and words to remember.</span>
          </h1>
          <ul className="stats-strip" aria-label="Learning summary">
            <li><b>${watchlist.items.length}</b><span>Saved titles</span></li>
            <li><b>${watchedCount}</b><span>Watched</span></li>
            <li><b>${words.items.length}</b><span>Words collected</span></li>
            <li><b>${plansCount}</b><span>Study plans</span></li>
          </ul>
        </div>
      </header>

      ${offline ? html`
        <section className="content-band">
          <div className="container">
            <${StatusPanel} kind="error" title="Library is offline">
              The database is not reachable. Start the app with “npm start” and open http://localhost:3000.
            <//>
          </div>
        </section>` : null}

      <section className="content-band" aria-labelledby="wl-title">
        <div className="container">
          <div className="section-head">
            <div className="vitrine-head compact">
              <p className="vitrine-kicker"><span>01</span><span>—</span><span>Watchlist</span></p>
              <h2 id="wl-title" className="vitrine-title small">Saved titles</h2>
            </div>
            <span className="count">${watchlist.items.length > 0 ? `${watchlist.items.length} saved · ${watchedCount} watched` : ''}</span>
          </div>
          ${watchlist.status === 'loading' ? html`<${SkeletonGrid} count=${4} />` : null}
          ${watchlist.status === 'ready' && watchlist.items.length === 0 ? html`
            <${StatusPanel} kind="empty" title="Nothing saved yet">
              Find a title on the <a href="#/">Discover page</a> and press “Add to watchlist”.
            <//>` : null}
          ${watchlist.items.length > 0 ? html`
            <ul className="wl-grid">
              ${watchlist.items.map((item) => html`
                <${WatchlistCard} key=${item.id} item=${item} onToggle=${toggleWatched} onRemove=${removeTitle} />`)}
            </ul>` : null}
        </div>
      </section>

      <section className="content-band" aria-labelledby="vocab-title">
        <div className="container">
          <div className="section-head">
            <div className="vitrine-head compact">
              <p className="vitrine-kicker"><span>02</span><span>—</span><span>Vocabulary</span></p>
              <h2 id="vocab-title" className="vitrine-title small">Collected words</h2>
            </div>
            <span className="count">${words.items.length > 0 ? `${words.items.length} ${words.items.length === 1 ? 'word' : 'words'}` : ''}</span>
          </div>
          ${words.status === 'ready' && words.items.length === 0 ? html`
            <${StatusPanel} kind="empty" title="No words yet">
              Open a title, go to the “Language” tab and click a word to save it here.
            <//>` : null}
          ${words.items.length > 0 ? html`
            <ul className="vocab-list">
              ${words.items.map((item) => html`
                <li key=${item.id} className="vocab-item">
                  <div>
                    <h3>${item.word}</h3>
                    <p>${item.partOfSpeech ? item.partOfSpeech + ' · ' : ''}${item.definition}</p>
                    <p className="from">From <a href=${'#/title/' + item.imdbID}>${cleanText(item.title)}</a></p>
                  </div>
                  <button type="button" className="icon-btn" aria-label=${`Remove the word ${item.word}`}
                          onClick=${() => removeWord(item)}>Remove</button>
                </li>`)}
            </ul>` : null}
        </div>
      </section>
    </div>`;
}

/* =====================================================================
   Study plan page: form with custom client-side validation
   ===================================================================== */

const EMPTY_PLAN = { fullName: '', email: '', level: '', title: '', perWeek: '3', startDate: '', goal: '', agree: false };

function todayISO() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

// Returns an object { fieldName: 'message' } - empty object means everything is valid.
function validatePlan(values) {
  const errors = {};

  const name = values.fullName.trim();
  if (!name) errors.fullName = 'Please enter your full name.';
  else if (name.length < 2 || name.length > 60) errors.fullName = 'Your name must be 2-60 characters long.';
  else if (!/^[\p{L}][\p{L}\s'’.-]*$/u.test(name)) errors.fullName = 'Use letters only (spaces, hyphens and apostrophes are fine).';

  const email = values.email.trim();
  if (!email) errors.email = 'Please enter your email.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = 'Enter a valid email, for example name@example.com.';

  if (!values.level) errors.level = 'Choose your current English level.';

  const title = values.title.trim();
  if (!title) errors.title = 'Tell us what you plan to watch.';
  else if (title.length < 2 || title.length > 100) errors.title = 'The title must be 2-100 characters long.';

  const perWeek = Number(values.perWeek);
  if (values.perWeek === '') errors.perWeek = 'Enter how many titles you will watch per week.';
  else if (!Number.isInteger(perWeek) || perWeek < 1 || perWeek > 14) errors.perWeek = 'Enter a whole number from 1 to 14.';

  if (!values.startDate) errors.startDate = 'Pick a start date.';
  else if (values.startDate < todayISO()) errors.startDate = 'The start date cannot be in the past.';

  const goal = values.goal.trim();
  if (goal.length < 20) errors.goal = `Write at least 20 characters (now ${goal.length}).`;
  else if (goal.length > 200) errors.goal = 'Keep it under 200 characters.';

  if (!values.agree) errors.agree = 'Please confirm that you will practise regularly.';

  return errors;
}

function PlanForm({ draftTitle, watchlist, plans, notify }) {
  const [values, setValues] = useState({ ...EMPTY_PLAN, title: draftTitle || '' });
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [status, setStatus] = useState('idle'); // idle | saving | success
  const [savedPlan, setSavedPlan] = useState(null);
  const formRef = useRef(null);

  const errors = validatePlan(values);
  const errorCount = Object.keys(errors).length;
  const messageFor = (name) => (submitted || touched[name] ? errors[name] || '' : '');

  // Props shared by every control: value, change/blur handlers and accessibility attributes.
  const control = (name) => ({
    id: 'f-' + name,
    name,
    value: values[name],
    onChange: (event) => setValues((current) => ({ ...current, [name]: event.target.value })),
    onBlur: () => setTouched((current) => ({ ...current, [name]: true })),
    'aria-invalid': Boolean(messageFor(name)),
    'aria-describedby': messageFor(name) ? 'e-' + name : undefined,
  });

  async function onSubmit(event) {
    event.preventDefault(); // stop the browser from submitting - we validate first
    setSubmitted(true);

    if (errorCount > 0) {
      // move focus to the first invalid field once the messages are on screen
      requestAnimationFrame(() => {
        const first = formRef.current && formRef.current.querySelector('[aria-invalid="true"]');
        if (first) first.focus();
      });
      return; // invalid data is never processed
    }

    setStatus('saving');
    try {
      const plan = await plans.add({
        fullName: values.fullName.trim(),
        email: values.email.trim(),
        level: values.level,
        title: values.title.trim(),
        perWeek: Number(values.perWeek),
        startDate: values.startDate,
        goal: values.goal.trim(),
        createdAt: new Date().toISOString(),
      });
      setSavedPlan(plan);
      setStatus('success');
      setValues({ ...EMPTY_PLAN });
      setTouched({});
      setSubmitted(false);
    } catch (error) {
      setStatus('idle');
      notify(`Could not save your plan: ${error.message}`, true);
    }
  }

  if (status === 'success' && savedPlan) {
    return html`
      <div className="success" role="status">
        <h2>Your plan is saved!</h2>
        <p><b>${savedPlan.title}</b>, ${savedPlan.perWeek} per week, starting ${savedPlan.startDate}.</p>
        <p>Level ${savedPlan.level}. Good luck, ${savedPlan.fullName.split(' ')[0]}!</p>
        <button type="button" className="btn ghost" onClick=${() => setStatus('idle')}>Make another plan</button>
      </div>`;
  }

  const field = (name, error) => html`<p id=${'e-' + name} className="field-error">${error}</p>`;

  return html`
    <form className="form" onSubmit=${onSubmit} noValidate ref=${formRef}>
      ${submitted && errorCount > 0 ? html`
        <div className="form-summary" role="alert">
          Please fix ${errorCount} ${errorCount === 1 ? 'field' : 'fields'} marked below.
        </div>` : null}

      <div className="form-row">
        <div className="field">
          <label htmlFor="f-fullName">Full name</label>
          <input type="text" autoComplete="name" ...${control('fullName')} />
          ${field('fullName', messageFor('fullName'))}
        </div>
        <div className="field">
          <label htmlFor="f-email">Email</label>
          <input type="email" autoComplete="email" ...${control('email')} />
          ${field('email', messageFor('email'))}
        </div>
      </div>

      <div className="form-row">
        <div className="field">
          <label htmlFor="f-level">Current English level</label>
          <select ...${control('level')}>
            <option value="">Choose your level…</option>
            ${LEVELS.map(([value, label]) => html`<option key=${value} value=${value}>${label}</option>`)}
          </select>
          ${field('level', messageFor('level'))}
        </div>
        <div className="field">
          <label htmlFor="f-perWeek">Titles per week <span className="hint">(1-14)</span></label>
          <input type="number" min="1" max="14" step="1" inputMode="numeric" ...${control('perWeek')} />
          ${field('perWeek', messageFor('perWeek'))}
        </div>
      </div>

      <div className="form-row">
        <div className="field">
          <label htmlFor="f-title">What will you watch?</label>
          <input type="text" list="watchlist-titles" ...${control('title')} />
          <datalist id="watchlist-titles">
            ${watchlist.items.map((item) => html`<option key=${item.id} value=${item.title}></option>`)}
          </datalist>
          ${field('title', messageFor('title'))}
        </div>
        <div className="field">
          <label htmlFor="f-startDate">Start date</label>
          <input type="date" min=${todayISO()} ...${control('startDate')} />
          ${field('startDate', messageFor('startDate'))}
        </div>
      </div>

      <div className="field">
        <label htmlFor="f-goal">Your goal <span className="hint">(20-200 characters)</span></label>
        <textarea ...${control('goal')}></textarea>
        <span className="counter">${values.goal.trim().length} / 200</span>
        ${field('goal', messageFor('goal'))}
      </div>

      <div className="field">
        <div className="field check">
          <input type="checkbox" id="f-agree" name="agree" checked=${values.agree}
                 onChange=${(event) => setValues((current) => ({ ...current, agree: event.target.checked }))}
                 aria-invalid=${Boolean(messageFor('agree'))} aria-describedby=${messageFor('agree') ? 'e-agree' : undefined} />
          <label htmlFor="f-agree">I will practise regularly and review the new words.</label>
        </div>
        ${field('agree', messageFor('agree'))}
      </div>

      <div>
        <button type="submit" className="btn" disabled=${status === 'saving'}>
          ${status === 'saving' ? 'Saving…' : 'Save my plan'}
        </button>
      </div>
    </form>`;
}

function PlanPage({ draftTitle, watchlist, plans, notify }) {
  async function removePlan(plan) {
    try {
      await plans.remove(plan.id);
      notify('Plan removed.');
    } catch (error) {
      notify(`Could not remove the plan: ${error.message}`, true);
    }
  }

  return html`
    <div className="light-page">
      <header className="page-intro">
        <div className="container">
          <p className="vitrine-kicker">Stay consistent</p>
          <h1 className="page-title">
            Study plan. <span className="muted-line">A small weekly habit beats a big one-off effort.</span>
          </h1>
        </div>
      </header>

      <div className="content-band">
        <div className="container">
          <div className="plan-layout">
            <section aria-labelledby="plan-form-title">
              <h2 id="plan-form-title" className="label">New plan</h2>
              <${PlanForm} key=${draftTitle} draftTitle=${draftTitle} watchlist=${watchlist} plans=${plans} notify=${notify} />
            </section>

            <section aria-labelledby="plan-list-title">
              <h2 id="plan-list-title" className="label">Your plans</h2>
              ${plans.status === 'offline' ? html`
                <${StatusPanel} kind="error" title="Plans are offline">
                  The database is not reachable. Start the app with “npm start”.
                <//>` : null}
              ${plans.status === 'ready' && plans.items.length === 0 ? html`
                <${StatusPanel} kind="empty" title="No plans yet">Fill in the form to create your first plan.<//>` : null}
              ${plans.items.length > 0 ? html`
                <ul className="plan-list">
                  ${plans.items.map((plan) => html`
                    <li key=${plan.id} className="plan-item">
                      <h3>${plan.title}</h3>
                      <p className="plan-meta">${plan.perWeek} per week · from ${plan.startDate} · level ${plan.level}</p>
                      <p>${plan.goal}</p>
                      <button type="button" className="icon-btn" aria-label=${`Remove the plan for ${plan.title}`}
                              onClick=${() => removePlan(plan)}>Remove</button>
                    </li>`)}
                </ul>` : null}
            </section>
          </div>
        </div>
      </div>
    </div>`;
}

/* =====================================================================
   App: owns the shared state and picks the page
   ===================================================================== */

const INITIAL_SEARCH = { query: '', type: '', status: 'idle', results: [], total: 0, page: 1, error: '', loadingMore: false };

function readRecent() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY)) || [];
  } catch {
    return [];
  }
}

function App() {
  const route = useRoute();
  const watchlist = useCollection('watchlist');
  const words = useCollection('words');
  const plans = useCollection('plans');
  const featured = useFeatured(route.name === 'home');

  const [search, setSearch] = useState(INITIAL_SEARCH);
  const [recent, setRecent] = useState(readRecent);
  const [planTitle, setPlanTitle] = useState('');
  const [toast, setToast] = useState({ text: '', error: false, show: false });
  const toastTimer = useRef(null);
  const latestSearch = useRef(0);

  function notify(text, error = false) {
    clearTimeout(toastTimer.current);
    setToast({ text, error, show: true });
    toastTimer.current = setTimeout(() => setToast((current) => ({ ...current, show: false })), 4000);
  }

  function rememberSearch(query) {
    const next = [query, ...readRecent().filter((q) => q.toLowerCase() !== query.toLowerCase())].slice(0, 5);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // storage can be blocked: the app still works without it
    }
    setRecent(next);
  }

  async function runSearch(query, type, page = 1) {
    const requestId = ++latestSearch.current; // ignore answers that arrive late
    setSearch((current) => ({
      ...current,
      query,
      type,
      error: '',
      status: page === 1 ? 'loading' : current.status,
      loadingMore: page > 1,
    }));

    try {
      const data = await searchTitles(query, type, page);
      if (requestId !== latestSearch.current) return;

      if (data.Response === 'False') {
        if (/not found/i.test(data.Error || '')) {
          setSearch((current) => ({ ...current, status: page === 1 ? 'empty' : current.status, loadingMore: false, total: page === 1 ? 0 : current.total }));
          return;
        }
        throw new Error(data.Error || 'The search failed.');
      }

      setSearch((current) => {
        const merged = page === 1 ? data.Search : [...current.results, ...data.Search];
        const unique = merged.filter((movie, index) => merged.findIndex((m) => m.imdbID === movie.imdbID) === index);
        return { ...current, status: 'success', results: unique, total: Number(data.totalResults) || unique.length, page, loadingMore: false };
      });
      if (page === 1) rememberSearch(query);
    } catch (error) {
      if (requestId !== latestSearch.current) return;
      if (page === 1) {
        setSearch((current) => ({ ...current, status: 'error', error: error.message, loadingMore: false }));
      } else {
        setSearch((current) => ({ ...current, loadingMore: false }));
        notify(error.message, true);
      }
    }
  }

  function changeType(type) {
    if (search.query) runSearch(search.query, type);
    else setSearch((current) => ({ ...current, type }));
  }

  const savedIds = new Set(watchlist.items.map((item) => item.imdbID));
  const libraryCount = watchlist.items.length + words.items.length;

  function goToPlan(title) {
    setPlanTitle(title);
    window.location.hash = '#/plan';
  }

  // Sync the semantic HTML navigation bar (active link + saved items badge) using direct DOM updates.
  useEffect(() => {
    const activeTab = route.name === 'title' ? 'home' : route.name;
    document.querySelectorAll('[data-nav]').forEach((link) => {
      if (link.dataset.nav === activeTab) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    const badge = document.getElementById('nav-count');
    if (badge) {
      badge.textContent = String(libraryCount);
      badge.hidden = libraryCount === 0;
    }
  }, [route.name, libraryCount]);

  // Keep translucent nav bar adapted to dark hero vs. light canvas based on the real hero fade position.
  useEffect(() => {
    const updateTone = () => {
      if (route.name !== 'home') {
        document.body.dataset.navTone = 'light';
        return;
      }
      const hero = document.querySelector('.hero-band');
      if (!hero) {
        document.body.dataset.navTone = 'dark';
        return;
      }
      const lightTail = search.status === 'idle' ? 270 : 105;
      document.body.dataset.navTone = hero.getBoundingClientRect().bottom > lightTail ? 'dark' : 'light';
    };
    updateTone();
    const raf = requestAnimationFrame(updateTone);
    window.addEventListener('scroll', updateTone, { passive: true });
    window.addEventListener('resize', updateTone, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', updateTone);
      window.removeEventListener('resize', updateTone);
    };
  }, [route.name, search.status, featured.status]);

  const resetSearch = () => setSearch(INITIAL_SEARCH);

  let page;
  if (route.name === 'title') {
    page = html`<${TitlePage} id=${route.id} watchlist=${watchlist} words=${words} onPlan=${goToPlan} notify=${notify} />`;
  } else if (route.name === 'library') {
    page = html`<${LibraryPage} watchlist=${watchlist} words=${words} plansCount=${plans.items.length} notify=${notify} />`;
  } else if (route.name === 'plan') {
    page = html`<${PlanPage} draftTitle=${planTitle} watchlist=${watchlist} plans=${plans} notify=${notify} />`;
  } else {
    page = html`
      <${HomePage} search=${search} recent=${recent} savedIds=${savedIds} featured=${featured}
        onSearch=${runSearch} onType=${changeType}
        onRetry=${() => runSearch(search.query, search.type)}
        onMore=${() => runSearch(search.query, search.type, search.page + 1)}
        onReset=${resetSearch} />`;
  }

  return html`
    <${React.Fragment}>
      <div className="page-fade" key=${route.name + (route.id || '')}>${page}</div>
      <div className=${'toast' + (toast.show ? ' show' : '') + (toast.error ? ' error' : '')}
           role="status" aria-live="polite">${toast.text}</div>
    <//>`;
}

ReactDOM.createRoot(document.getElementById('app')).render(html`<${App} />`);
