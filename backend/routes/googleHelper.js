'use strict';

require('dotenv').config({quiet: true});

const crypto = require('crypto');
const {OAuth2Client} = require('google-auth-library');

const env = process.env;


const FRONTEND_URL = (env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '');

const GOOGLE = {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: env.GOOGLE_REDIRECT_URI
};

const GOOGLE_READY = Boolean(GOOGLE.clientId && GOOGLE.clientSecret && GOOGLE.redirectUri);
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

const FLOW_TTL = 10 * 60 * 1000;

const client = new OAuth2Client(GOOGLE.clientId, GOOGLE.clientSecret, GOOGLE.redirectUri);

const TOKEN_KEY = Buffer.from(env.TOKEN_ENCRYPTION_KEY || '', 'base64');
if (TOKEN_KEY.length !== 32) {
  throw new Error(
    'TOKEN_ENCRYPTION_KEY in .env must be 32 random bytes, base64 encoded. Create one with: ' +
      `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
  );
}

const b64url = (buffer) => buffer.toString('base64url');

function newFlow(req, purpose) {
    const flows = (req.session.oauth = req.session.oauth || {});
    const now = Date.now();
    for (const [key, flow] of Object.entries(flows)) {
        if (now - flow.createdAt > FLOW_TTL) {
            delete flows[key];
        }
    }
    const keys = Object.keys(flows);
    while (keys.length >= 5) {
        delete flows[keys.shift()];
    }

    const state = b64url(crypto.randomBytes(24));
  const verifier = b64url(crypto.randomBytes(32));
  const nonce = b64url(crypto.randomBytes(16));
  flows[state] = { purpose, verifier, nonce, userId: req.session.userId || null, createdAt: now };
  return { state, nonce, challenge: b64url(crypto.createHash('sha256').update(verifier).digest()) };
}

async function persistFlow(req) {
    await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
}

function takeFlow(req, state) {
    const flows = req.session && req.session.oauth;
    if (typeof state !== 'string' || !flows || !Object.hasOwn(flows, state)) {
        return null;
    }
    const flow = flows[state];
    // The database consumes the persisted state atomically.
    return Date.now() - flow.createdAt > FLOW_TTL ? null : flow;
}

function googleUrl(params) {
    const url = new URL(GOOGLE_AUTH_URL);
    url.search = new URLSearchParams({
        client_id: GOOGLE.clientId,
        redirect_uri: GOOGLE.redirectUri,
        response_type: 'code',
        code_challenge_method: 'S256',
        ...params, 
    }).toString();
    return url.toString();
}

function finish(res, notice, screen) {
    res.redirect(`${FRONTEND_URL}/?notice=${notice}#${screen}`);
}


async function googleFetch(url, options = {}, timeout = 10000) {
    const deadline = AbortSignal.timeout(timeout);
    const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
    return fetch(url, {...options, signal});
}

async function postToken(params) {
    const res = await googleFetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: GOOGLE.clientId, client_secret: GOOGLE.clientSecret, ...params }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`Google token endpoint answered ${res.status} ${body.error || ''}`.trim());
    err.googleError = body.error;
    throw err;
  }
  return body;
}


const exchangeCode = (code, codeVerifier) =>
  postToken({ grant_type: 'authorization_code', code, redirect_uri: GOOGLE.redirectUri, code_verifier: codeVerifier });

const refreshAccessToken = (refreshToken) => postToken({ grant_type: 'refresh_token', refresh_token: refreshToken });

async function revokeToken(token) {
    const response = await googleFetch(
        GOOGLE_REVOKE_URL,
        {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({token})},
        8000
    );
    if (!response.ok) throw new Error('Revocation unconfirmed');
}

async function verifyIdToken(idToken) {
    const ticket = await client.verifyIdToken({idToken, audience: GOOGLE.clientId});
    return ticket.getPayload();
}


function encrypt(plainText, userId) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', TOKEN_KEY, iv);
  cipher.setAAD(Buffer.from(userId));
  const data = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), data].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
}

function decrypt(stored, userId) {
  const [version, iv, tag, data] = String(stored).split('.');
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('unknown token format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', TOKEN_KEY, Buffer.from(iv, 'base64url'));
  decipher.setAAD(Buffer.from(userId));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}

module.exports = {
  FRONTEND_URL,
  GOOGLE_READY,
  newFlow,
  persistFlow,
  takeFlow,
  googleUrl,
  finish,
  googleFetch,
  exchangeCode,
  refreshAccessToken,
  revokeToken,
  verifyIdToken,
  encrypt,
  decrypt,
};