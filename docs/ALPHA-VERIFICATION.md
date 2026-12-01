# Alpha 1 release verification (historical)

For the current candidate see [Alpha 2 verification](ALPHA2-VERIFICATION.md).

## Compatibility

The alpha derives from Nikola's `add-backend-and-database` commit `4fb39cf`. Keep the current Render environment, existing `DATABASE_URL`, `SESSION_SECRET` and `TOKEN_ENCRYPTION_KEY`. The start command remains `npm start` in `backend/`. The schema migration list is unchanged. The Google sign-in scope is `openid email profile` and Drive continues to use `drive.readonly`. Existing sessions and encrypted refresh tokens use the same format.

The new optional `kind=file|folder` query parameter filters Drive results before pagination. Downloads authorize the current CRiB session and check the file's eligibility with Google before reading the binary. The server buffers at most 20 MB per response and sends it as an attachment. Search and listings stay in memory while the browser is open. No schema changes are required.

## Run the regression checks

Use a fresh loopback PostgreSQL instance named `cribDB`, with synthetic data. Example with Docker:

```sh
docker run --rm --name crib-alpha-pg -p 127.0.0.1:15439:5432 \
  -e POSTGRES_PASSWORD=local-fixture -e POSTGRES_DB=cribDB postgres:17
```

From `backend/`, start the fixture server in another terminal:

```sh
npm ci
export NODE_ENV=test DATABASE_URL=postgres://postgres:local-fixture@127.0.0.1:15439/cribDB
export SESSION_SECRET="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
export TOKEN_ENCRYPTION_KEY="$(node -p "require('node:crypto').randomBytes(32).toString('base64')")"
export PORT=18402 FRONTEND_URL=http://127.0.0.1:18402
export GOOGLE_CLIENT_ID=fixture GOOGLE_CLIENT_SECRET=fixture
export GOOGLE_REDIRECT_URI=http://127.0.0.1:18402/auth/google/callback
node --require ./test/google-fixture.js server.js
```

In a second terminal in `backend/`:

```sh
npm test
python -m pip install playwright
python -m playwright install chromium
python test/browser_journey.py
```

The fixture substitutes Google's token, profile and Drive responses. The tests exercise the real Express routes, OAuth state and callback handling, and PostgreSQL sessions. Browser checks cover Chromium at 1440 and 375 pixels. Use `CRIB_CHROMIUM` to select an installed Chromium binary.

## Results on 1 December 2026

- Baseline `4fb39cf` passed startup, database readiness, registration, session lookup, protected Drive endpoints and logout against disposable PostgreSQL 17.
- Alpha API integration passed against the same database. It covered Google sign-in and Drive fixtures, PKCE scopes, callback state binding and replay, cross-origin rejection, account isolation, permission denial and exact attachment bytes.
- Chromium at 1440 and 375 pixels passed the connected workspace journey. It covered notices and keyboard dismissal, folder navigation, search and filter, escaped names, download, changelog, disconnect and sign-out.
- An account created by the baseline signed in to the alpha. Its alpha session and encrypted fixture Drive connection worked in a fresh server process with the same keys. PostgreSQL retained only migration `001_init`.
- The original prototype and GitHub Pages workflow match `main`.

## Before the Render cutover

- Review the alpha against `main` and confirm there is no diff under `prototype/`.
- Use a dedicated test Google account and a separate test database on an already approved test instance to verify live Google sign-in, read-only consent, listing, search, download of a small test file, disconnect and reconnect. Verify a second account starts without a connection.
- After approval and merge, the Render maintainer can switch its deploy branch to `main` using the existing service settings. Run `/healthz` and `/readyz` and verify the release identifier.

Live Google consent and production deployment are pending. Email delivery, password recovery, advanced authentication, additional providers, write operations, thumbnails, file history, Google-native exports and in-app preview are deferred. An email collision now requires the existing CRiB sign-in method. Already-linked Google identities continue to use their stored Google subject.

## Independent release audit

| Severity | Confirmed finding at d177817 | Correction and evidence |
| --- | --- | --- |
| High | An unfamiliar Google subject with a matching email could replace the password credential. | A collision returns to the original login method. A regression verifies the password still works and the other browser is unauthenticated. Existing linked subjects still sign in. Previously erased hashes cannot be recovered. |
| High | Callback state was consumed only in the request's session snapshot. A pending Drive authorization could restore a disconnected grant. | Claim the persisted session state in PostgreSQL. Drive installation and state consumption are atomic. Disconnect invalidates pending grants across sessions. |
| Medium | A fast callback could arrive before state was persisted. | Save the session before issuing the authorization redirect. This corrected a failure observed during the audit. |
| Medium | Revocation ignored an HTTP rejection, while the UI depended on a silently failing account refresh. | Return local removal and unconfirmed provider revocation distinctly. Direct users to Google Account permissions when needed. Logout destroys the CRiB session independently of the Google session. |
| Medium | The Google timeout ended at response headers. Downloads allocated a second full-size copy and lacked a transfer concurrency bound. | Apply a body deadline, two concurrent provider transfers, a bounded buffer and a size-change failure. Retain the 20 MiB ceiling. |
| Low | Release package metadata and architecture documentation disagreed with the working application. | Aligned release metadata, documentation and offline startup instructions. |

A fresh PostgreSQL 17 database was initialized by Nikola's original server. A synthetic account, session cookie and user-bound encrypted grant from that server worked after the alpha took over the same database and keys. The API suite checked two independently connected accounts, consent state, expiration, reconnection, exact bytes and insufficient download permission. Chromium passed the full journey at 1440, 820 and 375 pixels, including a paginated result with a long Unicode filename. The production dependency audit reported zero known advisories when run. No production service was used for these tests.

Residual risks include provider-side revocation overlapping a brand-new consent, in-flight responses that began before sign-out, and reverse-proxy query logging outside Node's control. Login throttling and download admission are per process. Native document export, unrestricted shared-drive coverage and a full accessibility audit remain outside the verified release. Live Google certificate validation, consent, real-file permissions, assessor access and the Render cutover require independent verification. Linux execution covered the commands underlying the PowerShell guide.
