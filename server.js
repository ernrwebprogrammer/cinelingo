/*
Student Names: Ernar Usnatdinov, Zhieney Anuar, Nur Dossymbek
Student IDs: 240116088, 240116081, 240116067
Course: PED 379 — Web Programming
Section: 02-P
Assignment: Midterm 2 Project
*/

// CineLingo server. One process does three jobs:
//   1) serves ONLY the front-end files (never the project root, so .env stays private),
//   2) proxies OMDb requests so the API key never reaches the browser or GitHub,
//   3) exposes a JSON Server database (db.json) under /db for watchlist, words and plans.

const fs = require('fs');
const path = require('path');
const express = require('express');
const jsonServer = require('json-server');

// Tiny .env loader: works on any Node version and needs no extra package.
function loadEnv(file) {
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (match && !(match[1] in process.env)) {
        process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
      }
    }
  } catch {
    // No .env file: /api routes will answer with a clear "key is missing" message.
  }
}

const ROOT = __dirname;
loadEnv(path.join(ROOT, '.env'));

const PORT = Number(process.env.PORT) || 3000;
const API_KEY = process.env.OMDB_API_KEY;
const OMDB_URL = process.env.OMDB_URL || 'https://www.omdbapi.com/'; // overridable for local tests
const HAS_KEY = Boolean(API_KEY) && API_KEY !== 'YOUR_KEY_HERE';

const app = express();

/* ---------- OMDb proxy ---------- */

// Remember successful answers for 10 minutes: saves the free 1,000 requests per day.
const cache = new Map();
const CACHE_MS = 10 * 60 * 1000;

// Calls OMDb (or returns a cached answer). Returns { status, data }.
async function fetchOmdb(params) {
  const key = JSON.stringify(params);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.time < CACHE_MS) {
    return { status: 200, data: hit.data };
  }

  const url = new URL(OMDB_URL);
  url.searchParams.set('apikey', API_KEY);
  for (const [name, value] of Object.entries(params)) {
    url.searchParams.set(name, String(value));
  }
  const apiResponse = await fetch(url, { signal: AbortSignal.timeout(8000) });
  const data = await apiResponse.json();

  if (apiResponse.ok && data.Response === 'True') {
    cache.set(key, { time: Date.now(), data });
  }
  return { status: apiResponse.status, data };
}

const KEY_MISSING = {
  Response: 'False',
  Error: 'OMDB_API_KEY is missing. Create a .env file from .env.example (see README).',
};

async function askOmdb(params, res) {
  if (!HAS_KEY) return res.status(500).json(KEY_MISSING);
  try {
    const { status, data } = await fetchOmdb(params);
    return res.status(status).json(data);
  } catch (err) {
    console.error('OMDb request failed:', err.cause?.code || err.message);
    return res.status(502).json({ Response: 'False', Error: 'The movie service is unreachable. Try again.' });
  }
}

// GET /api/search?q=batman&type=movie|series&page=1
app.get('/api/search', (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2 || q.length > 100) {
    return res.status(400).json({ Response: 'False', Error: 'Search text must be 2-100 characters.' });
  }
  const type = ['movie', 'series'].includes(req.query.type) ? req.query.type : '';
  const page = Math.min(100, Math.max(1, parseInt(req.query.page, 10) || 1));

  const params = { s: q, page };
  if (type) params.type = type;
  return askOmdb(params, res);
});

// GET /api/title/tt0372784  (full details with long plot)
app.get('/api/title/:id', (req, res) => {
  if (!/^tt\d{5,10}$/.test(req.params.id)) {
    return res.status(400).json({ Response: 'False', Error: 'Invalid title id.' });
  }
  return askOmdb({ i: req.params.id, plot: 'full' }, res);
});

// GET /api/featured - hand-picked titles for the home page (shelves + spotlight).
// Loaded in parallel and cached for 6 hours, so the home page costs only a few OMDb requests a day.
const FEATURED = {
  easy: ['tt0266543', 'tt0114709', 'tt2948356', 'tt2380307', 'tt0108778', 'tt0898266'],
  challenge: ['tt1375666', 'tt0816692', 'tt1475582', 'tt1285016', 'tt0903747', 'tt0468569'],
};
const FEATURED_MS = 6 * 60 * 60 * 1000;
let featuredCache = null;

app.get('/api/featured', async (req, res) => {
  if (!HAS_KEY) return res.status(500).json(KEY_MISSING);
  if (featuredCache && Date.now() - featuredCache.time < FEATURED_MS) {
    return res.json(featuredCache.data);
  }

  const problems = [];
  const load = async (ids) => {
    const items = await Promise.all(ids.map(async (id) => {
      try {
        const { data } = await fetchOmdb({ i: id, plot: 'short' });
        if (data.Response === 'True') return data;
        problems.push(data.Error || 'Unknown error');
      } catch {
        problems.push('The movie service is unreachable.');
      }
      return null;
    }));
    return items.filter(Boolean);
  };

  const [easy, challenge] = await Promise.all([load(FEATURED.easy), load(FEATURED.challenge)]);
  if (easy.length + challenge.length === 0) {
    return res.status(502).json({ Response: 'False', Error: problems[0] || 'Could not load the featured titles.' });
  }

  const data = { easy, challenge };
  const complete = easy.length === FEATURED.easy.length && challenge.length === FEATURED.challenge.length;
  if (complete) featuredCache = { time: Date.now(), data }; // incomplete answers are not cached, so they retry
  return res.json(data);
});

/* ---------- JSON Server database ---------- */

// Collections live in db.json: watchlist, words, plans.
const router = jsonServer.router(path.join(ROOT, 'db.json'));
app.use('/db', jsonServer.bodyParser, router);

/* ---------- Front-end files (fixed list only) ---------- */

const sendFile = (name) => (req, res) => res.sendFile(path.join(ROOT, name));
app.get(['/', '/index.html'], sendFile('index.html'));
app.get('/styles.css', sendFile('styles.css'));
app.get('/app.js', sendFile('app.js'));
app.use('/assets', express.static(path.join(ROOT, 'assets')));

/* ---------- Fallbacks ---------- */

app.use((req, res) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/db/')) {
    return res.status(404).json({ Error: 'Not found' });
  }
  return res.status(404).type('text').send('Not found');
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  res.status(400).json({ Error: 'Bad request' });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`CineLingo is running: http://localhost:${PORT}`);
  if (!HAS_KEY) console.log('Warning: OMDB_API_KEY is not set. Copy .env.example to .env and add your key.');
});
