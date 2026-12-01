# Alpha architecture

Render runs one Node.js service. Express serves the HTML, CSS and JavaScript from `frontend/` and mounts the account and Drive routes under `/auth`. GitHub Pages serves the separate Assessment 1 prototype.

Neon PostgreSQL stores users, bcrypt password hashes, Google subject identifiers, encrypted refresh tokens, connection status, session JSON and migration records. The browser has an HTTP-only session cookie. Production uses a secure SameSite=Lax cookie behind the trusted Render proxy. Login regenerates the session. Logout destroys the server session. Login rate limits are process-local.

Google sign-in checks the ID token with Google's library, verifies its nonce and verified email, and identifies returning users by Google subject. An email collision requires the original login method. Drive consent uses its own state and PKCE challenge and the existing read-only scope. PostgreSQL consumes callback state. A Drive callback claims the still-live session when saving a connection. Disconnect cancels pending authorizations, removes the local grant and attempts Google revocation. A failed revocation is reported separately. Tokens use Nikola's AES-256-GCM v1 format bound to the CRiB user ID.

Drive supplies file metadata on request. A URL fragment represents the current file, folder IDs, search and filters. Browser history can retain those URLs. CRiB checks the signed-in user before restoring an owned history entry and queries Drive through that user’s grant when resolving resource IDs. Names, file rows, quota and breadcrumbs are held in memory. Device storage holds only the appearance settings. The API sets no-store on authenticated responses. It checks Drive permission and file size again on download. Up to two provider downloads run concurrently per process with a 20 MiB limit each. Bytes are held in memory until the attachment response. The user's browser saves the requested attachment. No application database table or disk cache stores provider files, listings, thumbnails, searches or activity. Hosting access-log retention is outside the application. Omit query strings from any future access logging because search terms and OAuth callbacks use URLs.

## Alpha 2 workspace

The existing Express router now also serves authenticated GET requests to `/auth/drive/items/:id` and `/auth/drive/quota`. Listings accept allowlisted sorts and MIME types, an inclusive UTC start date and an inclusive UTC end date implemented as an exclusive next-day bound. Drive applies the filters before pagination. A missing account quota limit yields unknown available space. Alpha 2 adds no tables, grants, OAuth scopes or migrations.

The active frontend loads local Lucide icons, shared vanilla components and a small English JSON catalogue. The two unlinked review routes load a separate script and synthetic data. They are publicly reachable if deployed. The catalogue and route transitions live in `frontend/js/review.js`. Build identification uses a validated Render commit identifier when available. Start time is never presented as build time.

## Alpha 3 listing order and storage units

Drive defines its `folder` ordering key as the parent folder ID. CRiB groups mixed listings using separate folder and non-folder MIME queries ordered by name. Its continuation token carries the current group and Drive’s token; explicit sorts and type filters use a single provider query. Search and date restrictions apply to both groups. [Drive list parameters](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/list)

Drive returns integer byte counts for account quota and file sizes. The interface uses decimal units consistently: 1 KB = 1,000 B and 1 GB = 1,000,000,000 B. Google’s branded plan label and rounding can differ from this calculation. A binary GiB is 1,073,741,824 B. The transfer admission limit is still exactly 20 MiB (20,971,520 B). [Drive storage quota](https://developers.google.com/workspace/drive/api/reference/rest/v3/about#storagequota)

## Alpha 4 listing continuation

Drive tokens remain opaque. The API returns a base64url cursor with an HMAC bound to the account, connection and normalized query. It carries the provider token, stream and page size. A rejected provider continuation preserves the visible list until the user restarts it. Cursors from previous deployments or connections require a fresh listing. Continuations and provider results are transient.
