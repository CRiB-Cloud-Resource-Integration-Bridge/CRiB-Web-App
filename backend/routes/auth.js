'use strict';

require('dotenv').config({quiet: true});

const express = require('express');
const crypto = require('crypto');
const bycrypt = require('bcrypt');
const rateLimit = require('express-rate-limit');
const google = require('./googleHelper');
const createDriveConnection = require('./driveCon');

const router = express.Router();
const env = process.env;

const SESSION_COOKIE = 'crib.sid';

const ALLOWED_ORIGINS = new Set([
    new URL(google.FRONTEND_URL).origin, ...(env.ALLOWED_ORIGINS || '').split(',')]
    .map((s) => s.trim()).filter(Boolean)
);

const BYCRYPT_SALT_ROUNDS = 12;

const DUMMY_HASH = bycrypt.hashSync('dummy-password', BYCRYPT_SALT_ROUNDS);

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const { store } = require('./dbHelper');


const EMAIL_REGEX = /^[^\s@\u0000-\u001f\u007f]+@[^\s@\u0000-\u001f\u007f]+\.[^\s@\u0000-\u001f\u007f]+$/;
const normalizeEmail = (email) => email.trim().toLowerCase();

class HttpError extends Error {
    constructor(status, code, message) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

function fail(res, status, code, message) {
    return res.status(status).json({error: {code, message}});
}

function passwordTrouble(password) {
    if (typeof password !== 'string') {
        return 'Password must be a string';
    }
    if (password.length < 8) {
        return 'Password must be at least 8 characters long';
    }
    if (Buffer.byteLength(password) > 72) {
        return 'Password must be at most 72 bytes long';
    }
    if (!/\d/.test(password)) {
        return 'Password must contain at least one number';
    }
    if (!/[^A-Za-z0-9]/.test(password)) {
        return 'Password must contain at least one special character';
    }
    return null;
}

const cleanName = (name) => (typeof name === 'string' ? name.trim() : '');
const cleanEmail = (email) => (typeof email === 'string' ? normalizeEmail(email) : '');
const nameIsValid = (name) => name.length >= 1 && name.length <= 80
                                             && !/[\u0000-\u001f\u007f]/.test(name);

async function publicUser(user) {
    const drive = await store.getDrive(user.id);
    return {
        id: user.id,
        email: user.email,
        name: user.name,
        hasPassword: Boolean(user.passwordHash),
        googleLinked: Boolean(user.googleId),
        drive: drive
        ? {connected: drive.status === 'active', status: drive.status, accountEmail: drive.accountEmail, connectedAt: drive.connectedAt}
        : {connected: false, status: 'not_connected', accountEmail: null, connectedAt: null},
    };
}


let transporter = null;
if (env.SMTP_HOST) {
    try {
        transporter = require('nodemailer').createTransport({
            host: env.SMTP_HOST,
            port: Number(env.SMTP_PORT) || 587,
            secure: env.SMTP_SECURE === 'true',
            auth: env.SMTP_USER ? {user: env.SMTP_USER, pass: env.SMTP_PASS} : undefined,
        });
    } catch {
        console.warn('SMTP_HOST is set but Nodemailer is not installed, email sending will not work');
    }
}

async function sendMail(to, subject, text) {
    if (!transporter) {
        console.log(`[email -> console] to=${to}\nsubject: ${subject}\n${text}`);
        return;
    }
    try {
        await transporter.sendMail({from: env.MAIL_FROM, to, subject, text});
    } catch (err) {
        console.error(`Failed to send email to ${to}:`, err.message);
    }
}

const sendWelcomeEmail = (user) =>
    sendMail(
        user.email,
    'Your CRiB account was created successfully',
    `Hi ${user.name},\n\nYour CRiB account was created successfully.\n\nIf you did not create this account, you can ignore this email.\n\n- The CRiB team`
    );

    const sendDriveConnectedEmail = (user, accountEmail) =>
        sendMail(
            user.email,
            'Google Drive is now shared with the CRiB app',
            `Hi ${user.name},\n\nYour Google Drive${accountEmail ? ` (${accountEmail})` : ''} is now shared with the CRiB app. CRiB can only READ your files; it cannot change or delete them.\n\nYou can disconnect Drive at any time inside CRiB, or at https://myaccount.google.com/permissions\n\n- The CRiB team`
  );



const LIMIT = Number(env.AUTH_RATE_LIMIT_MAX) || 10;

const limiterAnswer = {
  error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' },
};

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: LIMIT,
  standardHeaders: true,
  legacyHeaders: false,
  message: limiterAnswer,
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: LIMIT,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: limiterAnswer,
});

const oauthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: LIMIT * 6,
  standardHeaders: true,
  legacyHeaders: false,
  message: limiterAnswer,
});

router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});

function sameSiteOnly(req, res, next) {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
        return next();
    }
    const origin = req.get('origin');
    if (origin) {
        if (!ALLOWED_ORIGINS.has(origin)) {
            return fail(res, 403, 'FORBIDDEN_ORIGIN', 'This request came from an unknown website.');
        }
    } else if (req.get('sec-fetch-site') === 'cross-site') {
        return fail(res, 403, 'FORBIDDEN_ORIGIN', 'This request came from an unknown website.');
    }
    next();
}
router.use(sameSiteOnly);
router.use(express.json({limit: '10kb'}));

async function requireLogin(req, res, next) {
    const s = req.session;
    const kill = () => {
        s.destroy(() => fail(res, 401, 'NOT_LOGGED_IN', 'You must be logged in to access this resource.'));
    };
    if (!s || !s.userId) {
        return fail(res, 401, 'NOT_LOGGED_IN', 'You must be logged in to access this resource.');
    }
    if (Date.now() - (s.startedAt || 0) > SESSION_MAX_AGE_MS) {
        return kill();
    }
    const user = await store.findById(s.userId);
    if (!user) {
        return kill();
    }
    req.user = user;
    next();
}

function startSession(req, userId) {
    return new Promise((resolve, reject) => {
        req.session.regenerate((err) => {
            if (err) {
                return reject(err);
            }
            req.session.userId = userId;
            req.session.startedAt = Date.now();
            req.session.save((err2) => (err2 ? reject(err2) : resolve()));
        });
    });
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;
const failures = new Map();

function lockRemaining(key) {
    const f = failures.get(key);
    if (!f || !f.lockedUntil) {
        return 0;
    }
    if (f.lockedUntil > Date.now()) {
        return f.lockedUntil - Date.now();
    }
    failures.delete(key);
    return 0;
}

function recordFailure(key) {
    if (failures.size > 5000) {
        failures.delete(failures.keys().next().value);
    }
    const f = failures.get(key) || {count: 0, first: Date.now(), lockedUntil: 0};
    if (Date.now() - f.first > LOCK_MS) {
        Object.assign(f, {count: 0, first: Date.now()});
    }
    f.count += 1;
    if (f.count >= MAX_FAILED_ATTEMPTS) {
        f.lockedUntil = Date.now() + LOCK_MS;
    }
    failures.set(key,f);
}

router.post('/register', registerLimiter, async (req, res) => {
    const {name, email, password} = req.body || {};
    const cleaned = cleanName(name);
    if (!nameIsValid(cleaned)) {
        return fail(res, 400, 'INVALID_NAME', 'Please enter your name (1-80 characters).');
    }
    if (typeof email !== 'string' || email.length > 254 || !EMAIL_REGEX.test(email.trim())) {
        return fail(res, 400, 'INVALID_EMAIL', 'Please enter a valid email address.');
    }
    const problem = passwordTrouble(password);
    if (problem) {
        return fail(res, 400, 'WEAK_PASSWORD', problem);
    }

    const normalized = normalizeEmail(email);
    if (await store.findByEmail(normalized)) {
        return fail(res, 409, 'EMAIL_TAKEN', 'An account with this email already exists!');
    }

    const passwordHash = await bycrypt.hash(password, BYCRYPT_SALT_ROUNDS);

    let user;
    try {
        user = await store.createUser({email: normalized, name: cleaned, passwordHash});
    } catch (err) {
        if (err instanceof store.DuplicateError) {
            return fail(res, 409, 'EMAIL_TAKEN', 'An account with this email already exists!');
        }
        throw err;
    }
    await startSession(req, user.id);
    sendWelcomeEmail(user);
    res.status(201).json({user: await publicUser(user)});
});

router.post('/login', loginLimiter, async (req, res) => {
    const {email, password} = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || email.length > 254 || password.length > 1024) {
        return fail(res, 400, 'INVALID_INPUT', 'Email and password are required');
    }
    const key = normalizeEmail(email);
    const locked = lockRemaining(key);
    if (locked) {
        res.set('Retry-After', String(Math.ceil(locked / 1000)));
        return fail(res, 429, 'TEMPORARILY_LOCKED', 'Too many failed attempts. Try again in a few minutes.');
    }

    const user = await store.findByEmail(key);
    const passwordTrue = await bycrypt.compare(password, user && user.passwordHash ? user.passwordHash : DUMMY_HASH);
    if (!user || !user.passwordHash || !passwordTrue) {
        recordFailure(key);
        return fail(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password!');
    }

    failures.delete(key);
    await startSession(req,user.id);
    res.json({user: await publicUser(user)});
});

router.post('/logout', (req, res, next) => {
    if (!req.session) {
        return res.json({ok: true});
    }
    req.session.destroy((err) => {
        if (err) {
            return next(err);
        }
        res.clearCookie(SESSION_COOKIE);
        res.json({ok: true});
    });
});

router.get('/me', requireLogin, async (req, res) => {
    res.json({user: await publicUser(req.user)});
});


router.get('/google', oauthLimiter, (req, res) => {
    if (!google.GOOGLE_READY) {
        return fail(res, 503, 'GOOGLE_NOT_CONFIGURED', 'Google sign-in is not set up on this server yet.');
    }
    const {state, nonce, challenge} = google.newFlow(req, 'signin');
    res.redirect(
        google.googleUrl({
            scope: 'openid email profile',
            state,
            nonce,
            code_challenge: challenge,
            prompt: 'select_account'
        })
    );
});

async function singIn(req, res, flow, tokens) {
    if (!tokens.id_token) {
        throw new Error('Google did not send id_token');
    }
    const profile = await google.verifyIdToken(tokens.id_token);
    if (!profile || profile.nonce !== flow.nonce) {
        throw new Error('nonce mismatch');
    }
    if (!profile.sub || !profile.email) {
        throw new Error('profile without sub or email');
    }
    if (profile.email_verified !== true) {
        return google.finish(res, 'google_email_unverified', 'signin');
    }

    const email = normalizeEmail(profile.email);
    let user = await store.findByGoogleId(profile.sub);
    let isNew = false;

    if (!user) {
        const mail = await store.findByEmail(email);
        if (mail) {
            if (mail.googleId) {
                throw new Error('email already linked to another Google account.');
            }
            user = await store.updateUser(mail.id, {googleId: profile.sub, passwordHash: null});
        } else {
            const name = (profile.name || email.split('@')[0]).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 80) || 'CRiB user';
            user = await store.createUser({email, name, googleId: profile.sub});
            isNew = true;
        }
    }

    await startSession(req, user.id);
    if (isNew) sendWelcomeEmail(user);
    return google.finish(res, 'signed_in', 'dashboard');
}


const drive = createDriveConnection({store, requireLogin, sendDriveConnectedEmail, fail, HttpError, oauthLimiter});
router.use('/drive', drive.router);


router.get('/google/callback', oauthLimiter, async (req, res) => {
    const flow = google.takeFlow(req, req.query.state);
    if (!flow) {
        return google.finish(res, 'session_expired', 'signin');
    }
    const isDrive = flow.purpose === 'drive';
    const screen = isDrive ? 'providers' : 'signin';

    if (req.query.error) {
        return google.finish(res, isDrive ? 'drive_denied' : 'google_denied', screen);
    }
    const code = req.query.code;
    if (typeof code !== 'string' || code.length > 2048) {
        return google.finish(res, isDrive ? 'drive_failed' : 'google_failed', screen);
    }

    try {
        const tokens = await google.exchangeCode(code, flow.verifier);
        return isDrive ? await drive.finishDriveConnect(req, res, flow, tokens) : await singIn(req, res, flow, tokens);
    } catch (err) {
        console.error('[google callback]', err.message);
        return google.finish(res, isDrive ? 'drive_failed' : 'google_failed', screen);
    }
});


router.use((err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }
    if (err instanceof HttpError) {
        return fail(res, err.status, err.code, err.message);
    }
    if (err.type === 'entity.parse.failed') {
        return fail(res, 400, 'BAD_JSON', 'The request body is invalid JSON');
    }
    if (err.type === 'entity.too.large') {
        return fail(res, 413, 'TOO_LARGE', 'The request body is too large');
    }

    const reference = `CRB-500-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    console.error(`[${reference}]`, err);
    fail(res, 500, 'SERVER_ERROR', `Something went wrong. Reference: ${reference}`);
});

module.exports = router;
module.exports.requireLogin = requireLogin;
module.exports.store = store;