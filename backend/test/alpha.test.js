'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const origin = process.env.CRIB_TEST_URL || 'http://127.0.0.1:18402';
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname),
    'Run the alpha tests only against a local fixture server.');

function client() {
    let cookie;
    return async (path, status, {method = 'GET', body, otherOrigin} = {}) => {
        const headers = {origin: otherOrigin || origin};
        if (cookie) headers.cookie = cookie;
        if (body) headers['Content-Type'] = 'application/json';
        const response = await fetch(origin + path, {method, headers, body: JSON.stringify(body), redirect: 'manual'});
        if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
        assert.equal(response.status, status, path);
        return response;
    };
}

async function beginOAuth(request, path, scope) {
    const response = await request(path, 302);
    const params = new URL(response.headers.get('location')).searchParams;
    assert.equal(params.get('scope'), scope);
    assert.equal(params.get('code_challenge_method'), 'S256');
    return params.get('state');
}

test('PostgreSQL sessions, Google sign-in and Drive stay scoped to the current account', async () => {
    const alice = client();
    const bob = client();
    await alice('/healthz', 200);
    await alice('/readyz', 200);
    await alice('/auth/drive/files', 401);
    const state = await beginOAuth(alice, '/auth/google', 'openid email profile');
    const callback = '/auth/google/callback?code=signin&state=' + state;
    assert.match((await bob(callback, 302)).headers.get('location'), /notice=session_expired/);
    assert.match((await alice(callback, 302)).headers.get('location'), /notice=signed_in/);
    assert.match((await alice(callback, 302)).headers.get('location'), /notice=session_expired/);

    const credentials = {name: 'Beta Tester', email: 'beta-' + crypto.randomUUID() + '@example.test', password: 'LocalFixture42!'};
    await bob('/auth/register', 403, {method: 'POST', body: credentials, otherOrigin: 'https://example.test'});
    await bob('/auth/register', 201, {method: 'POST', body: credentials});
    await bob('/auth/login', 401, {method: 'POST', body: {...credentials, password: 'wrong'}});
    const connect = await beginOAuth(alice, '/auth/drive/connect', 'https://www.googleapis.com/auth/drive.readonly');
    assert.match((await alice('/auth/google/callback?code=drive&state=' + connect, 302)).headers.get('location'), /notice=drive_connected/);
    const aliceData = await (await alice('/auth/me', 200)).json();
    assert.equal(aliceData.user.drive.connected, true);
    assert.equal(aliceData.user.drive.accountEmail, 'drive@example.test');
    assert.doesNotMatch(JSON.stringify(aliceData), /fixture-refresh|fixture-drive|refreshToken/);
    assert.equal((await (await bob('/auth/me', 200)).json()).user.drive.connected, false);
    await bob('/auth/drive/files', 409);
    await bob('/auth/drive/files/fixture-file-123/download', 409);

    for (const count of [49,50,51,100,101,311]) {
        for (const sort of ['', '&sort=descending&placement=first', '&sort=name&placement=mixed&kind=file']) {
            const path = '/auth/drive/files?folderId=fixture-size-' + count + sort;
            const resources = [];
            let cursor;
            do {
                const page = await (await alice(path + (cursor ? '&pageToken=' + encodeURIComponent(cursor) : ''),200)).json();
                resources.push(...page.items);
                cursor = page.nextPageToken;
                if (resources.length > count) assert.fail('Continuation repeated resources');
            } while (cursor);
            const indexes = Array.from({length:count},(_,i)=>i);
            const folders = indexes.filter(i=>i%3===0);
            const files = indexes.filter(i=>i%3!==0);
            const expected = sort.includes('mixed') ? files : sort.includes('descending') ? folders.reverse().concat(files.reverse()) : folders.concat(files);
            assert.deepEqual(resources.map(item=>Number(item.name)),expected);
        }
    }
    const expiredPath = '/auth/drive/files?folderId=fixture-expired-101&placement=mixed';
    const initial = await (await alice(expiredPath,200)).json();
    const expiredPage = await (await alice(expiredPath + '&pageToken=' + encodeURIComponent(initial.nextPageToken),409)).json();
    assert.equal(expiredPage.error.code,'PAGE_EXPIRED');
    assert.deepEqual(await (await alice(expiredPath,200)).json(),initial);
    const grouped = await (await alice('/auth/drive/files?folderId=fixture-many-123',200)).json();
    assert.deepEqual(grouped.items.map(i => i.name), ['East','North','South']);
    await alice('/auth/drive/files?folderId=fixture-other-123&pageToken=' + encodeURIComponent(grouped.nextPageToken),400);
    await alice('/auth/drive/files?folderId=fixture-many-123&pageToken=' + encodeURIComponent(grouped.nextPageToken) + 'x',400);
    const tail = await (await alice('/auth/drive/files?folderId=fixture-many-123&pageToken=' + grouped.nextPageToken,200)).json();
    assert.deepEqual(tail.items.map(i => i.name), ['West','A']);
    assert.equal(tail.nextPageToken, null);
    const listing = await (await alice('/auth/drive/files?q=notes&kind=file', 200)).json();
    assert.equal(listing.items.length, 1);
    assert.equal(listing.items[0].name, '<team> notes.txt');
    assert.equal(listing.items[0].canDownload, true);
    await alice('/auth/drive/files?kind=unsupported', 400);
    assert.deepEqual(await (await alice('/auth/drive/quota',200)).json(), {used:950,limit:1000,available:50});
    await bob('/auth/drive/quota',409);
    for (const q of ['after=2026-02-29','before=invalid','sort=bad','mime=invalid','after=2026-12-02&before=2026-12-01']) {
        await alice('/auth/drive/files?' + q,400);
    }
    const exactDay = await (await alice('/auth/drive/files?after=2026-12-01&before=2026-12-01&mime=text/plain&sort=newest',200)).json();
    assert.deepEqual(exactDay.items.map(item => item.id), ['fixture-denied-123','fixture-file-123']);
    const first = await (await alice('/auth/drive/files?after=2026-12-01&sort=oldest&q=t',200)).json();
    assert.ok(first.nextPageToken);
    const next = await (await alice('/auth/drive/files?after=2026-12-01&sort=oldest&q=t&pageToken=' + first.nextPageToken,200)).json();
    assert.equal(next.items[0].id, 'long-fixture-123');
    assert.equal(next.nextPageToken, null);
    assert.equal((await (await alice('/auth/drive/files?before=2026-11-30',200)).json()).items.length,0);
    const sorted = await (await alice('/auth/drive/files?kind=file&sort=descending',200)).json();
    const names = sorted.items.map(item => item.name);
    assert.deepEqual(names,[...names].sort((a,b) => b.localeCompare(a)));
    await alice('/auth/drive/items/fixture-folder-123',200);
    await bob('/auth/drive/items/fixture-file-123',409);
    await alice('/auth/drive/files/absent-file-123/download', 404);
    await alice('/auth/drive/files/fixture-denied-123/download', 403);
    await alice('/auth/drive/files/fixture-large-123/download', 403);
    await alice('/auth/drive/files/fixture-changed-123/download', 502);
    const download = await alice('/auth/drive/files/fixture-file-123/download', 200);
    assert.match(download.headers.get('content-disposition'), /^attachment/);
    assert.equal(await download.text(), 'A synthetic CRiB text file.\n');
    await alice('/auth/drive/disconnect', 200, {method: 'POST'});
    await alice('/auth/drive/files', 409);
    await bob('/auth/logout', 200, {method: 'POST'});
    await bob('/auth/me', 401);
    await bob('/auth/login', 200, {method: 'POST', body: credentials});
    assert.equal((await (await bob('/auth/me', 200)).json()).user.email, credentials.email);
});

test('password ownership, separate Drive grants and pending consent survive lifecycle changes correctly', async () => {
    const owner = client();
    const visitor = client();
    const body = {name: 'Local owner', email: crypto.randomUUID() + '@example.test', password: 'LocalFixture42!'};
    await owner('/auth/register', 201, {method: 'POST', body});
    const signin = await beginOAuth(visitor, '/auth/google', 'openid email profile');
    const collision = await visitor('/auth/google/callback?code=collision-' + body.email + '&state=' + signin, 302);
    assert.match(collision.headers.get('location'), /use_existing_login/);
    await visitor('/auth/me', 401);
    await owner('/auth/login', 200, {method: 'POST', body});

    async function consent(request, code) {
        const state = await beginOAuth(request, '/auth/drive/connect', 'https://www.googleapis.com/auth/drive.readonly');
        const result = await request('/auth/google/callback?code=' + code + '&state=' + state, 302);
        assert.match(result.headers.get('location'), /drive_connected/);
    }
    const limited = await beginOAuth(owner, '/auth/drive/connect', 'https://www.googleapis.com/auth/drive.readonly');
    const insufficient = await owner('/auth/google/callback?code=missing-scope&state=' + limited, 302);
    assert.match(insufficient.headers.get('location'), /drive_scope_missing/);
    await owner('/auth/drive/files', 409);
    await consent(owner, 'quota-missing');
    assert.deepEqual(await (await owner('/auth/drive/quota',200)).json(), {used:200,limit:null,available:null});
    await consent(owner, 'expired');
    const expired = await owner('/auth/drive/files', 409);
    assert.equal((await expired.json()).error.code, 'DRIVE_EXPIRED');
    await consent(owner, 'drive');
    await visitor('/auth/register', 201, {method: 'POST', body: {...body, email: crypto.randomUUID() + '@example.test'}});
    await consent(visitor, 'second-drive');
    await visitor('/auth/drive/quota',502);
    await visitor('/auth/drive/files/fixture-file-123/download', 404);
    await owner('/auth/drive/files/fixture-file-123/download', 200);
    await consent(owner, 'revoke-error');
    const pending = await beginOAuth(owner, '/auth/drive/connect', 'https://www.googleapis.com/auth/drive.readonly');
    const removed = await owner('/auth/drive/disconnect', 200, {method: 'POST'});
    assert.equal((await removed.json()).revocation, 'unconfirmed');
    const stale = await owner('/auth/google/callback?code=drive&state=' + pending, 302);
    assert.match(stale.headers.get('location'), /session_expired/);
    await owner('/auth/drive/files', 409);
});
