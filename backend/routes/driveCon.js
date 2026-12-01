'use strict';

const {createHmac, timingSafeEqual} = require('node:crypto');
const express = require('express');
const google = require('./googleHelper');

const DRIVE_URL = 'https://www.googleapis.com/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024;

function canDownload(item) {
    return item.capabilities?.canDownload === true
        && typeof item.mimeType === 'string'
        && !item.mimeType.startsWith('application/vnd.google-apps.')
        && item.size !== undefined
        && Number(item.size) >= 0
        && Number(item.size) <= MAX_DOWNLOAD_BYTES;
}

const META_FIELDS = 'id,name,mimeType,size,modifiedTime,webViewLink,parents,capabilities(canDownload)';
function resource(f) {
    return {
        id: f.id,
        name: f.name,
        kind: f.mimeType === FOLDER_MIME ? 'folder' : 'file',
        mimeType: f.mimeType,
        size: f.size ? Number(f.size) : null,
        modifiedAt: f.modifiedTime || null,
        openUrl: f.webViewLink || null,
        canDownload: canDownload(f),
        parentId: f.parents?.[0] || null,
    };
}

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

const escapeDriveText = (text) => text.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

function createDriveConnection({store, requireLogin, fail, HttpError, oauthLimiter}) {
    const router = express.Router();

    const accessCache = new Map();
    const refreshing = new Map();

    async function driveAccessToken(userId) {
        const connection = await store.getDrive(userId);
        if (!connection) throw new HttpError(409, 'DRIVE_NOT_CONNECTED', 'Google Drive is not connected.');
        if (connection.status === 'expired') throw new HttpError(409, 'DRIVE_EXPIRED', 'Google Drive access has expired. Please connect Drive again.');

        const tokenKey = connection.refreshTokenEnc;
        const cached = accessCache.get(userId);
        if (cached?.tokenKey === tokenKey && cached.expiresAt - Date.now() > 60 * 1000) {
            return cached.token;
        }
        if (refreshing.has(tokenKey)) return refreshing.get(tokenKey);

        const job = (async () => {
            const refreshToken = google.decrypt(tokenKey, userId);
            let fresh;
            try {
                fresh = await google.refreshAccessToken(refreshToken);
            } catch (err) {
                if (err.googleError === 'invalid_grant' && await store.expireDrive(userId, tokenKey)) {
                    accessCache.delete(userId);
                    throw new HttpError(409, 'DRIVE_EXPIRED', 'Google Drive access has expired. Please connect Drive again.');
                }
                throw new HttpError(502, 'GOOGLE_UNAVAILABLE', 'Could not refresh Google access. Please try again.');
            }
            const active = await store.getDrive(userId);
            if (active?.refreshTokenEnc !== tokenKey || active.status !== 'active') {
                throw new HttpError(409, 'DRIVE_NOT_CONNECTED', 'The Google Drive connection changed. Try again.');
            }
            accessCache.set(userId, {tokenKey, token: fresh.access_token, expiresAt: Date.now() + (Number(fresh.expires_in) || 3600) * 1000});
            return fresh.access_token;
        })().finally(() => refreshing.delete(tokenKey));

        refreshing.set(tokenKey, job);
        return job;
    }

    async function driveGet(userId, path, query, options = {}, isRetry = false) {
        const token = await driveAccessToken(userId);
        let res;
        try {
            res = await google.googleFetch(`${DRIVE_URL}${path}?${new URLSearchParams(query)}`, { signal: options.signal, headers: { Authorization: `Bearer ${token}` } }, 15000);
        } catch {
            throw new HttpError(502, 'GOOGLE_UNAVAILABLE', 'Could not reach Google. Please try again.');
        }
        if (res.status === 401 && !isRetry) {
            await res.body?.cancel();
            accessCache.delete(userId);
            return driveGet(userId, path, query, options, true);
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
            if (options.continuation && [400,410].includes(res.status)) {
                throw new HttpError(409, 'PAGE_EXPIRED', 'This listing has changed. Restart the listing to continue.');
            }
            if (res.status === 404 && options.resource) {
                throw new HttpError(404, 'FILE_NOT_FOUND', 'This file is unavailable.');
            }
            if (res.status === 401) {
                 const cached = accessCache.get(userId);
                 if (cached?.token === token) {
                     await store.expireDrive(userId, cached.tokenKey);
                     accessCache.delete(userId);
                 }
                 throw new HttpError(409, 'DRIVE_EXPIRED', 'Google Drive access has expired. Please connect Drive again.');
            }
             throw new HttpError(res.status === 403 ? 403 : 502, 'DRIVE_ERROR', 'Google Drive did not allow this request.');
        }
        return options.media ? res : res.json();
    }

    router.get('/connect', oauthLimiter, requireLogin, async (req, res) => {
        if (!google.GOOGLE_READY) {
            return fail(res, 503, 'GOOGLE_NOT_CONFIGURED', 'Google is not set up on this server yet.');
        }
        const {state, challenge} = google.newFlow(req, 'drive');
        await google.persistFlow(req);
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
            await store.consumeFlow(req.sessionID, req.query.state);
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

        const tokenKey = google.encrypt(tokens.refresh_token, user.id);
        const saved = await store.saveDrive(user.id, {
            refreshTokenEnc: tokenKey,
            accountEmail,
            scope: DRIVE_SCOPE,
            status: 'active',
            connectedAt: new Date().toISOString(),
        }, req.sessionID, req.query.state);
        if (!saved) return google.finish(res, 'session_expired', 'signin');
        accessCache.set(user.id, {tokenKey, token: tokens.access_token, expiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000});
        return google.finish(res, 'drive_connected', 'providers');
    }

    router.get('/quota', requireLogin, async (req, res) => {
        const {storageQuota = {}} = await driveGet(req.user.id, '/about', {fields:'storageQuota(limit,usage,usageInDrive)'});
        function bytes(value) {
            const n = Number(value);
            return typeof value === 'string' && /^\d+$/.test(value) && Number.isSafeInteger(n) ? n : null;
        }
        const used = bytes(storageQuota.usage);
        const limit = bytes(storageQuota.limit);
        res.json({used, limit, available: limit === null || used === null ? null : Math.max(0, limit-used)});
    });

    router.get('/files', requireLogin, async (req, res) => {
        const {folderId = 'root', q, pageToken, kind} = req.query;
        if (typeof folderId !== 'string' || !/^(root|[A-Za-z0-9_-]{10,100})$/.test(folderId)) {
            return fail(res, 400, 'INVALID_FOLDER', 'folderId is not valid.');
        }
        if (q !== undefined && (typeof q !== 'string' || q.length < 1 || q.length > 100)) {
            return fail(res, 400, 'INVALID_QUERY', 'q must be 1-100 characters.');
        }
        if (pageToken !== undefined && (typeof pageToken !== 'string' || !/^[A-Za-z0-9_-]{1,12000}\.[A-Za-z0-9_-]{43}$/.test(pageToken))) {
            return fail(res, 400, 'INVALID_PAGE', 'Restart the listing to continue.');
        }

        if (kind !== undefined && !['file', 'folder'].includes(kind)) {
            return fail(res, 400, 'INVALID_KIND', 'Choose files or folders.');
        }

        const where = q !== undefined ? `name contains '${escapeDriveText(q)}'` : `'${folderId}' in parents`;
        const clauses = [where, 'trashed = false'];
        if (kind) clauses.push(`mimeType ${kind === 'folder' ? '=' : '!='} '${FOLDER_MIME}'`);
        const {mime, after, before, sort = 'folders', placement} = req.query;
        const orders = {folders:'name', name:'name', newest:'modifiedTime desc', oldest:'modifiedTime', descending:'name desc'};
        if (typeof sort !== 'string' || !Object.hasOwn(orders, sort)) return fail(res, 400, 'INVALID_SORT', 'Unknown sort order.');
        if (placement !== undefined && !['first','mixed'].includes(placement)) return fail(res, 400, 'INVALID_SORT', 'Unknown folder placement.');
        const grouped = (placement ? placement === 'first' : sort === 'folders') && !kind && !mime;
        if (mime !== undefined) {
            if (!['application/pdf','text/plain','application/vnd.google-apps.document'].includes(mime)) return fail(res, 400, 'INVALID_TYPE', 'Unknown file type.');
            clauses.push(`mimeType = '${mime}'`);
        }
        for (const [day, end] of [[after,false],[before,true]]) {
            if (day === undefined) continue;
            const date = new Date(String(day) + 'T00:00:00.000Z');
            if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== day || (after && before && after > before)) {
                return fail(res, 400, 'INVALID_DATE', 'Choose a valid UTC date range.');
            }
            if (end) date.setUTCDate(date.getUTCDate()+1);
            clauses.push(`modifiedTime ${end ? '<' : '>='} '${date.toISOString()}'`);
        }
        const query = {
            q: clauses.join(' and '),
            fields: `nextPageToken,files(${META_FIELDS})`,
            pageSize: '50',
            orderBy: orders[sort],
        };
        const grant = await store.getDrive(req.user.id);
        const context = JSON.stringify([req.user.id,grant?.refreshTokenEnc,query.q,query.orderBy,grouped]);
        const sign = payload => createHmac('sha256', process.env.SESSION_SECRET)
            .update('drive-page-v1\0').update(context).update('\0').update(payload).digest('base64url');
        function cursor(group, token, size = 50) {
            const payload = Buffer.from(JSON.stringify({group,token,size})).toString('base64url');
            return payload + '.' + sign(payload);
        }
        let position = {group: grouped ? 'd' : null, token: null};
        if (pageToken) {
            const [payload, signature] = pageToken.split('.');
            if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(payload)))) {
                return fail(res, 400, 'INVALID_PAGE', 'Restart the listing to continue.');
            }
            position = JSON.parse(Buffer.from(payload,'base64url').toString());
        }

        // Each stream uses a consistent page size and its own opaque Google token.
        async function listPage(group, token, size = 50) {
            const params = {...query,pageSize:String(size)};
            if (group) params.q += ` and mimeType ${group === 'd' ? '=' : '!='} '${FOLDER_MIME}'`;
            if (token) params.pageToken = token;
            const data = await driveGet(req.user.id, '/files', params, {continuation: Boolean(token)});
            return {items:(data.files || []).map(resource), nextPageToken:data.nextPageToken || null};
        }
        const {group,token,size} = position;
        const page = await listPage(group,token,size);
        if (group === 'd' && !page.nextPageToken && page.items.length < 50) {
            const remaining = 50 - page.items.length;
            const files = await listPage('f',null,remaining);
            return res.json({items:page.items.concat(files.items),nextPageToken:files.nextPageToken ? cursor('f',files.nextPageToken,remaining) : null});
        }
        return res.json({items:page.items,nextPageToken:page.nextPageToken ? cursor(group,page.nextPageToken,size) : group === 'd' ? cursor('f',null) : null});
    });

    router.get('/items/:id', requireLogin, async (req, res) => {
        if (!/^[A-Za-z0-9_-]{1,200}$/.test(req.params.id)) return fail(res, 400, 'INVALID_FILE', 'Invalid resource.');
        const item = await driveGet(req.user.id, '/files/' + req.params.id, {fields: META_FIELDS + ',trashed'}, {resource: true});
        if (item.trashed) return fail(res, 404, 'FILE_NOT_FOUND', 'Resource unavailable.');
        res.json(resource(item));
    });

    let activeDownloads = 0;
    async function download(req, res) {
        const {fileId} = req.params;
        if (!/^[A-Za-z0-9_-]{10,100}$/.test(fileId)) {
            return fail(res, 400, 'INVALID_FILE', 'The file ID is invalid.');
        }
        const path = '/files/' + fileId;
        const signal = AbortSignal.timeout(25000);
        const item = await driveGet(req.user.id, path, {
            fields: 'name,mimeType,size,trashed,capabilities(canDownload)',
        }, {signal, resource: true});
        if (item.trashed || !canDownload(item)) {
            return fail(res, 403, 'DOWNLOAD_UNAVAILABLE', 'CRiB can download permitted binary files up to 20 MB.');
        }

        const media = await driveGet(req.user.id, path, {alt: 'media'}, {signal, media: true, resource: true});
        const contents = Buffer.alloc(Number(item.size));
        let size = 0;
        try {
            for await (const chunk of media.body || []) {
                size += chunk.length;
                if (size > MAX_DOWNLOAD_BYTES) {
                    return fail(res, 413, 'DOWNLOAD_TOO_LARGE', 'CRiB limits downloads to 20 MB.');
                }
                if (size > contents.length) {
                    return fail(res, 502, 'DOWNLOAD_CHANGED', 'The file changed during the download. Try again.');
                }
                contents.set(chunk, size - chunk.length);
            }
        } catch {
            return fail(res, 502, 'DOWNLOAD_INTERRUPTED', 'The download was interrupted. Try again.');
        }
        if (size !== Number(item.size)) {
            return fail(res, 502, 'DOWNLOAD_CHANGED', 'The file changed during the download. Try again.');
        }
        res.attachment((item.name || 'download').replace(/[\\/\u0000-\u001f\u007f]/g, '_'));
        res.type('application/octet-stream').send(contents);
    }

    router.get('/files/:fileId/download', requireLogin, async (req, res) => {
        if (activeDownloads >= 2) {
            res.set('Retry-After', '5');
            return fail(res, 429, 'DOWNLOAD_BUSY', 'Downloads are busy. Please try again shortly.');
        }
        activeDownloads++;
        try {
            await download(req, res);
        } finally {
            activeDownloads--;
        }
    });

    router.post('/disconnect', requireLogin, async (req, res) => {
        const encrypted = await store.disconnectDrive(req.user.id);
        accessCache.delete(req.user.id);
        if (encrypted) {
            try {
                await google.revokeToken(google.decrypt(encrypted, req.user.id));
            } catch {
                return res.json({ok: true, revocation: 'unconfirmed'});
            }
        }
        res.json({ok: true});
    });

    return {router, finishDriveConnect};
}

module.exports = createDriveConnection;