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
    if (code === 'signin') return {id_token: JSON.stringify(identity)};
    return {refresh_token: 'fixture-refresh', access_token: 'fixture-drive', scope};
};
google.verifyIdToken = async (token) => {
    const {nonce, id} = JSON.parse(token);
    return {nonce, sub: id, email: id + '@example.test', email_verified: true};
};
google.refreshAccessToken = async (token) => {
    if (token !== 'fixture-refresh') throw new Error('Unexpected refresh token');
    return {access_token: 'fixture-drive', expires_in: 3600};
};
google.revokeToken = async () => {};
google.googleFetch = async (url, options) => {
    if (options.headers.Authorization !== 'Bearer fixture-drive') return new Response(null, {status: 401});
    const {pathname, searchParams} = new URL(url);
    if (pathname.endsWith('/about')) return Response.json({user: {emailAddress: 'drive@example.test'}});
    if (pathname.endsWith('/files')) {
        const query = searchParams.get('q');
        let items = query.includes("'fixture-folder-123' in parents") ? [owned, restricted] : [folder, owned, restricted];
        if (query.includes('name contains')) items = items.filter(item => item.name.includes('notes'));
        if (query.includes('mimeType !=')) items = items.filter(item => item.mimeType !== folderMime);
        if (query.includes('mimeType =')) items = items.filter(item => item.mimeType === folderMime);
        return Response.json({files: items});
    }
    const item = [owned, restricted].find(file => pathname.endsWith('/' + file.id));
    if (!item) return new Response(null, {status: 404});
    return searchParams.get('alt') === 'media' ? new Response(contents) : Response.json(item);
};
