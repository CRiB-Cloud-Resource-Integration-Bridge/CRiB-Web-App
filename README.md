# CRiB Web App

Cloud Resource Integration Bridge for COMP-2002. The Assessment 2 alpha combines the existing Node.js application and PostgreSQL storage with the original CRiB interface, adjusted for desktop and mobile.

- `backend/` serves the workspace and API. PostgreSQL holds CRiB accounts, sessions and encrypted Drive authorization.
- `frontend/` contains the working workspace, including the release identifier and changelog.
- `prototype/` contains the original [Assessment 1 prototype](https://crib-cloud-resource-integration-bridge.github.io/CRiB-Web-App/) served by GitHub Pages.

The workspace supports CRiB accounts, Google sign-in, read-only Drive connections, folders, name search, file/folder filtering, pagination, resource details and permitted binary downloads up to 20 MB. CRiB does not persist cloud files, cloud file metadata, thumbnails or activity history. Google-native documents can be opened in Google when a provider link is available.

## Run locally

Use Node.js 22 or later and PostgreSQL 17 or a compatible version. Create a disposable database named `cribDB` for local checks. Never use the production Neon database for tests.

From `backend/`, run `npm ci`. Set `DATABASE_URL`, `SESSION_SECRET`, and `TOKEN_ENCRYPTION_KEY` privately. Generate an independent 32-byte base64 encryption key for local use with `node -p "require('node:crypto').randomBytes(32).toString('base64')"`. Use a separate random session secret. Keep both keys stable for an existing database. Set `FRONTEND_URL` to the origin you will open in the browser.

Start the server with `npm start` and open the configured origin. `/healthz` checks the process and `/readyz` checks PostgreSQL. Google sign-in and Drive require the existing `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` configuration. For an isolated fixture setup and release checks, see [Alpha release verification](docs/ALPHA-VERIFICATION.md).

Production uses Render Free for Node.js, Neon Free for PostgreSQL, and Google Cloud for OAuth. Keep the existing Render root, start command, environment settings, and callback URL when reviewing the alpha. Deployment remains a separate maintainer action.
