'use strict';

const database = new URL(process.env.DATABASE_URL || '');
if (!['127.0.0.1', 'localhost', '[::1]'].includes(database.hostname) || process.env.NODE_ENV !== 'test') {
    throw new Error('The Google fixture requires NODE_ENV=test and a disposable loopback database.');
}
const google = require('../routes/googleHelper');
const scope = 'https://www.googleapis.com/auth/drive.readonly';
const folderMime = 'application/vnd.google-apps.folder';
const contents = 'A synthetic CRiB text file.\n';
const owned = {id: 'fixture-file-123', name: '<team> notes.txt', mimeType: 'text/plain',
    size: String(Buffer.byteLength(contents)), capabilities: {canDownload: true}};
const restricted = {...owned, id: 'fixture-denied-123', name: 'Restricted.txt', capabilities: {canDownload: false}};
const folder = {id: 'fixture-folder-123', name: 'Team folder', mimeType: folderMime};

const originalNewFlow = google.newFlow;
const identities = new Map();
google.newFlow = (req, purpose) => {
    const flow = originalNewFlow(req, purpose);
    const verifier = req.session.oauth[flow.state].verifier;
    identities.set(verifier, {nonce: flow.nonce, id: flow.state});
    return flow;
};
google.exchangeCode = async (code, verifier) => {
    const identity = identities.get(verifier);
    if (!identity) throw new Error('Missing fixture identity');
    identities.delete(verifier);
    if (code.startsWith('collision-')) {
        return {id_token: JSON.stringify({...identity, email: code.slice(10)})};
    }
    if (code === 'manual-signin') return {id_token: JSON.stringify({...identity, id: 'local-demo'})};
    if (code === 'missing-scope') return {scope: 'openid'};
    if (code === 'expired') return {refresh_token: 'expired', access_token: 'expired', scope};
    if (code === 'revoke-error') return {refresh_token: 'revoke-error', access_token: 'fixture-drive', scope};
    if (code === 'second-drive') return {refresh_token: 'second-drive', access_token: 'second-drive', scope};
    if (code === 'signin') return {id_token: JSON.stringify(identity)};
    return {refresh_token: 'fixture-refresh', access_token: 'fixture-drive', scope};
};
google.verifyIdToken = async (token) => {
    const {nonce, id, email} = JSON.parse(token);
    return {nonce, sub: id, email: email || id + '@example.test', email_verified: true};
};
google.refreshAccessToken = async (token) => {
    if (token === 'expired') throw Object.assign(new Error('expired fixture'), {googleError: 'invalid_grant'});
    if (token !== 'fixture-refresh') throw new Error('Unexpected refresh token');
    return {access_token: 'fixture-drive', expires_in: 3600};
};
google.revokeToken = async token => {
    if (token === 'revoke-error') throw new Error('Revocation failure fixture');
};
google.googleFetch = async (url, options) => {
    if (options.headers.Authorization === 'Bearer second-drive') {
        return new URL(url).pathname.endsWith('/files') ? Response.json({files: []}) : new Response(null, {status: 404});
    }
    if (options.headers.Authorization !== 'Bearer fixture-drive') return new Response(null, {status: 401});
    const {pathname, searchParams} = new URL(url);
    if (pathname.endsWith('/about')) return Response.json({user: {emailAddress: 'drive@example.test'}});
    if (pathname.endsWith('/files')) {
        const query = searchParams.get('q');
        let items = query.includes("'fixture-folder-123' in parents") ? [owned, restricted] : [folder, owned, restricted];
        const needle = query.match(/name contains '([^']*)'/)?.[1];
        if (needle) items = items.filter(item => item.name.includes(needle));
        if (query.includes('mimeType !=')) items = items.filter(item => item.mimeType !== folderMime);
        if (query.includes('mimeType =')) items = items.filter(item => item.mimeType === folderMime);
        if (searchParams.get('pageToken') === 'fixture-next') {
            return Response.json({files: [{...owned, id: 'long-fixture-123', name: '資料'.repeat(120) + '.txt'}]});
        }
        return Response.json({files: items, nextPageToken: query === "'root' in parents and trashed = false" ? 'fixture-next' : undefined});
    }
    if (pathname.endsWith('/fixture-large-123')) {
        return Response.json({...owned, size: String(20 * 1024 * 1024 + 1)});
    }
    if (pathname.endsWith('/fixture-changed-123')) {
        return searchParams.get('alt') === 'media' ? new Response('abc') : Response.json({...owned, size: '2'});
    }
    const item = [owned, restricted].find(file => pathname.endsWith('/' + file.id));
    if (!item) return new Response(null, {status: 404});
    return searchParams.get('alt') === 'media' ? new Response(contents) : Response.json(item);
};
