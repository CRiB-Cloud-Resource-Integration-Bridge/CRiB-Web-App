'use strict';

const express = require('express');
const google = require('./googleHelper');

const DRIVE_URL = 'https://www.googleapis.com/drive/v3';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

const escapeDriveText = (text) => text.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

function createDriveConnection({store, requireLogin, sendDriveConnectedEmail, fail, HttpError, oauthLimiter}) {
    const router = express.Router();

    const accessCache = new Map();
    const refreshing = new Map();

    function driveAccessToken(userId) {
        const cached = accessCache.get(userId);
        if (cached && cached.expiresAt - Date.now() > 60 * 1000) {
            return Promise.resolve(cached.token);
        }
        if (refreshing.has(userId)) {
            return refreshing.get(userId);
        }

        const job = (async () => {
             const connection = await store.getDrive(userId);
             if (!connection) throw new HttpError(409, 'DRIVE_NOT_CONNECTED', 'Google Drive is not connected.');
             if (connection.status === 'expired') throw new HttpError(409, 'DRIVE_EXPIRED', 'Google Drive access has expired. Please connect Drive again.');
             const refreshToken = google.decrypt(connection.refreshTokenEnc, userId);
             try {
                const fresh = await google.refreshAccessToken(refreshToken);
                accessCache.set(userId, { token: fresh.access_token, expiresAt: Date.now() + (Number(fresh.expires_in) || 3600) * 1000 });
                return fresh.access_token;
            } catch (err) {
                if (err.googleError === 'invalid_grant') {
                    await store.saveDrive(userId, { ...connection, status: 'expired' });
                    accessCache.delete(userId);
                    throw new HttpError(409, 'DRIVE_EXPIRED', 'Google Drive access has expired. Please connect Drive again.');
                }
                throw new HttpError(502, 'GOOGLE_UNAVAILABLE', 'Could not reach Google. Please try again.');
            }
        })().finally(() => refreshing.delete(userId));

        refreshing.set(userId, job);
        return job;
    }

    async function driveGet(userId, path, query, isRetry = false) {
        const token = await driveAccessToken(userId);
        let res;
        try {
            res = await google.googleFetch(`${DRIVE_URL}${path}?${new URLSearchParams(query)}`, { headers: { Authorization: `Bearer ${token}` } }, 15000);
        } catch {
            throw new HttpError(502, 'GOOGLE_UNAVAILABLE', 'Could not reach Google. Please try again.');
        }
        if (res.status === 401 && !isRetry) {
            accessCache.delete(userId);
            return driveGet(userId, path, query, true);
        }
        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            const reason = (((body.error || {}).errors || [])[0] || {}).reason || '';
            if (res.status === 429 || /ratelimit|quota|dailylimit/i.test(reason)) {
                throw new HttpError(429, 'GOOGLE_RATE_LIMIT', 'Google is limiting requests right now. Try again soon.');
            }
            if (reason === 'accessNotConfigured') {
                throw new HttpError(503, 'GOOGLE_NOT_CONFIGURED', 'The Google Drive API is not enabled in your Google Cloud project.');
            }
            if (res.status === 401) {
                 throw new HttpError(409, 'DRIVE_EXPIRED', 'Google Drive access has expired. Please connect Drive again.');
            }
             throw new HttpError(res.status === 403 ? 403 : 502, 'DRIVE_ERROR', 'Google Drive did not allow this request.');
        }
        return res.json();
    }

    router.get('/connect', oauthLimiter, requireLogin, (req, res) => {
        if (!google.GOOGLE_READY) {
            return fail(res, 503, 'GOOGLE_NOT_CONFIGURED', 'Google is not set up on this server yet.');
        }
        const {state, challenge} = google.newFlow(req, 'drive');
        res.redirect(
            google.googleUrl({
                scope: DRIVE_SCOPE,
                state,
                code_challenge: challenge,
                access_type: 'offline',
                prompt: 'consent',
                include_granted_scopes: 'false'
            })
        );
    });

    async function finishDriveConnect(req, res, flow, tokens) {
        const user = req.session.userId && await store.findById(req.session.userId);
        if (!user || flow.userId !== user.id) {
            return google.finish(res, 'session_expired', 'signin');
        }
        if (!String(tokens.scope || '').split(' ').includes(DRIVE_SCOPE)) {
            return google.finish(res, 'drive_scope_missing', 'providers');
        }
        if (!tokens.refresh_token || !tokens.access_token) {
            throw new Error('Google sent no refresh token');
        }

        let accountEmail = null;
        try {
            const about = await google.googleFetch(`${DRIVE_URL}/about?fields=user(emailAddress)`, {
                headers: {Authorization: `Bearer ${tokens.access_token}`},
            });
            if (about.ok) {
                accountEmail = ((await about.json()).user || {}).emailAddress || null;
            }
        } catch {
            console.warn('[drive] could not read the Google account email');
        }

        await store.saveDrive(user.id, {
            refreshTokenEnc: google.encrypt(tokens.refresh_token, user.id),
            accountEmail,
            scope: DRIVE_SCOPE,
            status: 'active',
            connectedAt: new Date().toISOString(),
        });
        accessCache.set(user.id, {token: tokens.access_token, expiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000});
        sendDriveConnectedEmail(user, accountEmail);
        return google.finish(res, 'drive_connected', 'providers');
    }

    router.get('/files', requireLogin, async (req, res) => {
        const {folderId = 'root', q, pageToken} = req.query;
        if (typeof folderId !== 'string' || !/^(root|[A-Za-z0-9_-]{10,100})$/.test(folderId)) {
            return fail(res, 400, 'INVALID_FOLDER', 'folderId is not valid.');
        }
        if (q !== undefined && (typeof q !== 'string' || q.length < 1 || q.length > 100)) {
            return fail(res, 400, 'INVALID_QUERY', 'q must be 1-100 characters.');
        }
        if (pageToken !== undefined && (typeof pageToken !== 'string' || !/^[A-Za-z0-9_\-.~+/=]{1,2000}$/.test(pageToken))) {
            return fail(res, 400, 'INVALID_PAGE', 'pageToken is not valid.');
        }

        const where = q !== undefined ? `name contains '${escapeDriveText(q)}'` : `'${folderId}' in parents`;
        const query = {
            q: `${where} and trashed = false`,
            fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime,webViewLink)',
            pageSize: '50',
            orderBy: 'folder,name',
        };
        if (pageToken) {
            query.pageToken = pageToken;
        }

        const data = await driveGet(req.user.id, '/files', query);
        res.json({
            items: (data.files || []).map((f) => ({
                id: f.id,
                name: f.name,
                kind: f.mimeType === 'application/vnd.google-apps.folder' ? 'folder' : 'file',
                mimeType: f.mimeType,
                size: f.size ? Number(f.size) : null,
                modifiedAt: f.modifiedTime || null,
                openUrl: f.webViewLink || null,
            })),
            nextPageToken: data.nextPageToken || null,
        });
    });

    router.post('/disconnect', requireLogin, async (req, res) => {
        const connection = await store.getDrive(req.user.id);
        if (connection) {
            try {
                await google.revokeToken(google.decrypt(connection.refreshTokenEnc, req.user.id));
            } catch {
                console.warn('[drive] could not revoke the token at Google, removing it on our side anyway');
            }
            await store.deleteDrive(req.user.id);
            accessCache.delete(req.user.id);
        }
        res.json({ok: true});
    });

    return {router, finishDriveConnect};
}

module.exports = createDriveConnection;