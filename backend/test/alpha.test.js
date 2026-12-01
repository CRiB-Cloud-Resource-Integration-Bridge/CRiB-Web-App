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

    const listing = await (await alice('/auth/drive/files?q=notes&kind=file', 200)).json();
    assert.equal(listing.items.length, 1);
    assert.equal(listing.items[0].name, '<team> notes.txt');
    assert.equal(listing.items[0].canDownload, true);
    await alice('/auth/drive/files?kind=unsupported', 400);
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
    await consent(owner, 'expired');
    const expired = await owner('/auth/drive/files', 409);
    assert.equal((await expired.json()).error.code, 'DRIVE_EXPIRED');
    await consent(owner, 'drive');
    await visitor('/auth/register', 201, {method: 'POST', body: {...body, email: crypto.randomUUID() + '@example.test'}});
    await consent(visitor, 'second-drive');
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
