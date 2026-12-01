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
    parents:['fixture-root-123'], webViewLink:'https://drive.google.com/open?id=synthetic', modifiedTime:'2026-12-01T00:00:00.000Z', size: String(Buffer.byteLength(contents)), capabilities: {canDownload: true}};
const restricted = {...owned, id: 'fixture-denied-123', name: 'Restricted.txt', modifiedTime:'2026-12-01T23:59:59.999Z', capabilities: {canDownload: false}};
const folder = {id: 'fixture-folder-123', name: 'Team folder', parents:['fixture-root-123'], mimeType: folderMime};

const nested = {...owned, id:'fixture-nested-123', name:'Project brief.txt', parents:[folder.id]};
const longFile = {...owned, id:'long-fixture-123', name:'資料'.repeat(120)+'.txt', modifiedTime:'2026-12-02T00:00:00.000Z'};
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
    if (code === 'quota-missing') return {refresh_token:'fixture-refresh',access_token:'quota-missing',scope};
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
    if (options.headers.Authorization === 'Bearer quota-missing') return Response.json({storageQuota:{usage:'200'}});
    if (options.headers.Authorization === 'Bearer second-drive') {
        return new URL(url).pathname.endsWith('/files') ? Response.json({files: []}) : new Response(null, {status: 404});
    }
    if (options.headers.Authorization !== 'Bearer fixture-drive') return new Response(null, {status: 401});
    const {pathname, searchParams} = new URL(url);
    if (pathname.endsWith('/about') && searchParams.get('fields')?.startsWith('storageQuota')) {
        return Response.json({storageQuota: {limit:'1000', usage:'950'}});
    }
    if (pathname.endsWith('/about')) return Response.json({user: {emailAddress: 'drive@example.test'}});
    if (pathname.endsWith('/files')) {
        const query = searchParams.get('q');
        const sampleFolder = (name) => ({...folder, id:'many-folder-' + name, name, parents:['fixture-many-123']});
        let items = [folder, owned, restricted, nested, longFile, {...owned,id:'fixture-readme-123',name:'README.md',mimeType:'text/markdown',modifiedTime:'2026-12-03T00:00:00.000Z'},
            ...['West','East','South','North'].map(sampleFolder), {...owned,id:'many-file-123',name:'A',parents:['fixture-many-123']}];
        const parent = query.match(/'([^']+)' in parents/)?.[1];
        if (/^fixture-size-\d+$/.test(parent || '') || parent === 'fixture-expired-101') {
            const count = Number(parent.split('-').at(-1));
            items = Array.from({length:count}, (_, index) => ({...owned,id:'large-resource-'+index,
                name:String(index).padStart(3,'0'), parents:[parent], mimeType:index%3===0 ? folderMime : owned.mimeType}));
        }
        if (parent) items = items.filter(item => item.parents.includes(parent === 'root' ? 'fixture-root-123' : parent));
        const needle = query.match(/name contains '([^']*)'/)?.[1];
        if (needle) items = items.filter(item => item.name.includes(needle));
        if (query.includes('mimeType !=')) items = items.filter(item => item.mimeType !== folderMime);
        const mime = query.match(/mimeType = '([^']+)'/)?.[1];
        if (mime) items = items.filter(item => item.mimeType === mime);
        const after = query.match(/modifiedTime >= '([^']+)'/)?.[1];
        const before = query.match(/modifiedTime < '([^']+)'/)?.[1];
        if (after) items = items.filter(item => item.modifiedTime >= after);
        if (before) items = items.filter(item => item.modifiedTime < before);
        const [field, direction] = searchParams.get('orderBy').split(' ');
        items.sort((a,b) => String(a[field] || '').localeCompare(String(b[field] || '')) * (direction === 'desc' ? -1 : 1));
        const size = parent?.startsWith('fixture-size-') || parent === 'fixture-expired-101' ? Number(searchParams.get('pageSize')) : 3;
        const token = searchParams.get('pageToken');
        const prefix = 'Drive cursor +/&?:% ü ' + query + ' | ' + searchParams.get('orderBy') + ' | ' + searchParams.get('pageSize') + ' | ';
        if (token && (!token.startsWith(prefix) || parent === 'fixture-expired-101')) {
            return Response.json({error:{message:'Invalid page token'}},{status:400});
        }
        const start = token ? Number(token.slice(prefix.length)) : 0;
        return Response.json({files:items.slice(start,start+size), nextPageToken:items.length > start+size ? prefix + (start+size) : undefined});
    }
    if (pathname.endsWith('/fixture-large-123')) {
        return Response.json({...owned, size: String(20 * 1024 * 1024 + 1)});
    }
    if (pathname.endsWith('/fixture-changed-123')) {
        return searchParams.get('alt') === 'media' ? new Response('abc') : Response.json({...owned, size: '2'});
    }
    if (pathname.endsWith('/root') || pathname.endsWith('/fixture-root-123')) return Response.json({id:'fixture-root-123',name:'My Drive',mimeType:folderMime});
    const item = [owned, restricted, folder, nested, longFile].find(file => pathname.endsWith('/' + file.id));
    if (!item) return new Response(null, {status: 404});
    return searchParams.get('alt') === 'media' ? new Response(contents) : Response.json(item);
};
