'use strict';

require('dotenv').config({ quiet: true });

for (const name of ['DATABASE_URL', 'SESSION_SECRET']) {
  if (!process.env[name]) {
    console.error(`CRiB could not start: ${name} is missing. Add it to backend/.env (or to the host's environment settings).`);
    process.exit(1);
  }
}

const path = require('path');
const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const helmet = require('helmet');
const { pool, migrate, ping, close, DATABASE_NAME } = require('./routes/dbHelper');

const app = express();
const isProduction = process.env.NODE_ENV === 'production';

if (isProduction) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: { 'style-src': ["'self'"], 'frame-ancestors': ["'none'"],
        ...(!isProduction && { 'upgrade-insecure-requests': null }) },
    },
  })
);

app.get('/release', (_req, res) => {
  const sha = process.env.RENDER_GIT_COMMIT || '';
  res.set('Cache-Control', 'no-store').json({version: require('./package.json').version,
    commit: /^[a-f0-9]{40}$/i.test(sha) ? sha.slice(0, 12) : null});
});

app.get('/healthz', (req, res) => {
  res.set('Cache-Control', 'no-store').json({ ok: true });
});

app.get('/readyz', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await ping();
    res.json({ ok: true, database: 'up' });
  } catch (err) {
    console.error('[readyz] database check failed:', err.message);
    res.status(503).json({ ok: false, database: 'down' });
  }
});

if (process.env.SHOW_IP === '1') {
  app.get('/__ip', (req, res) => {
    res.set('Cache-Control', 'no-store').json({ ip: req.ip, ips: req.ips, forwardedFor: req.get('x-forwarded-for') || null });
  });
}

app.get(['/__design', '/__sitemap'], (req, res) => {
  res.set('X-Robots-Tag', 'noindex, nofollow').sendFile(path.join(__dirname, '..', 'frontend', 'review.html'));
});

app.use(express.static(path.join(__dirname, '..', 'frontend')));

app.use(
  session({
    store: new PgSession({ pool, tableName: 'user_sessions', pruneSessionInterval: 60 * 60 }),
    name: 'crib.sid',
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { httpOnly: true, sameSite: 'lax', secure: isProduction, maxAge: 24 * 60 * 60 * 1000 },
  })
);

app.use('/auth', require('./routes/auth'));

async function start() {
  const applied = await migrate();
  console.log(`Database ${DATABASE_NAME} is ready${applied.length ? ` (updated: ${applied.join(', ')})` : ''}`);

  const port = process.env.PORT || 3000;
  const server = app.listen(port, process.env.NODE_ENV === 'test' ? '127.0.0.1' : undefined, () => console.log(`CRiB running on http://localhost:${port}`));
  server.keepAliveTimeout = 65 * 1000;
  server.headersTimeout = 66 * 1000;

  process.on('SIGTERM', () => {
    server.close(() => close().finally(() => process.exit(0)));
  });
}

start().catch((err) => {
  console.error('CRiB could not start:', err.message);
  process.exit(1);
});