'use strict';

// Preload the same offline provider as the regression suite. The real server
// still creates the session and validates state and the PKCE verifier.
require('./google-fixture');
const google = require('../routes/googleHelper');
const callback = new URL(process.env.GOOGLE_REDIRECT_URI);
if (!['localhost', '127.0.0.1'].includes(callback.hostname) ||
    callback.origin !== new URL(google.FRONTEND_URL).origin) {
    throw new Error('The local demo requires matching loopback callback and frontend origins.');
}
google.googleUrl = ({scope, state}) => {
    const url = new URL(callback);
    url.searchParams.set('code', scope.includes('drive.readonly') ? 'drive' : 'manual-signin');
    url.searchParams.set('state', state);
    return url.href;
};
