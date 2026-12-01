# CRiB Web App

Cloud Resource Integration Bridge for COMP-2002. Release candidate **0.1.0-alpha.3** runs on Node.js, Express and PostgreSQL. The responsive workspace has standard and minimal layouts, light and dark themes, and a system appearance setting.

- `backend/` serves the workspace and API. PostgreSQL holds CRiB accounts, sessions and encrypted Drive authorization.
- `frontend/` contains the working workspace, including the release identifier and changelog.
- `prototype/` contains the original [Assessment 1 prototype](https://crib-cloud-resource-integration-bridge.github.io/CRiB-Web-App/) served by GitHub Pages.

The workspace supports CRiB accounts, Google sign-in, one read-only Google Drive connection per account, account storage usage, folder navigation, name search, UTC date and format filters, sorting, pagination, file details and permitted binary downloads up to 20 MiB. CRiB does not persist cloud files, cloud file metadata, thumbnails or activity history. Google-native documents can be opened in Google when a provider link is available.

## Run locally

Use Node.js 22 or later and PostgreSQL 17 or a compatible version. Create a disposable database named `cribDB` for local checks. Never use the production Neon database for tests.

From `backend/`, run `npm ci`. Set `DATABASE_URL`, `SESSION_SECRET`, and `TOKEN_ENCRYPTION_KEY` privately. Generate an independent 32-byte base64 encryption key for local use with `node -p "require('node:crypto').randomBytes(32).toString('base64')"`. Use a separate random session secret. Keep both keys stable for an existing database. Set `FRONTEND_URL` to the origin you will open in the browser.

Start the server with `npm start` and open the configured origin. `/healthz` checks the process and `/readyz` checks PostgreSQL. Google sign-in and Drive require the existing `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` configuration. For an isolated fixture setup and release checks, see [Alpha 3 release verification](docs/ALPHA3-VERIFICATION.md).

Production uses Render Free for Node.js, Neon Free for PostgreSQL, and Google Cloud for OAuth. Keep the existing Render root, start command, environment settings, and callback URL when reviewing the alpha. Deployment remains a separate maintainer action.

[Windows PowerShell demo and tests](docs/WINDOWS.md) · [Architecture](docs/ARCHITECTURE.md) · [Approval, deployment and rollback](docs/CUTOVER.md) · [Roadmap and transfer investigation](docs/ROADMAP.md)

## Reviewing Alpha 3

After starting the local demo, open [Design Lab](http://127.0.0.1:18402/__design) or [Visual sitemap](http://127.0.0.1:18402/__sitemap). Both use synthetic examples and work without a signed-in account.

[Feature and defect register](docs/ALPHA3-REGISTER.md) · [Synthetic screenshots](docs/screenshots/alpha3/) · [Changelog](CHANGELOG.md)

### Assessment 2 server-side technology note (draft)

CRiB uses Node.js and Express to serve the interface and handle account, authorization and file requests. PostgreSQL stores account records, password hashes, sessions and encrypted Google Drive grants. When a user opens a folder or searches for a filename, Express checks the session and requests the permitted resources from Google Drive. The browser builds its list from that response. File names, folder structures and file contents stay out of the application database. A request to download a file triggers a fresh permission and size check before Express returns the attachment. Shared JavaScript views render navigation, provider cards and resource rows across the workspace, replacing the manual work of maintaining separate pages for each folder or file. The same routes run locally with a simulated Google provider for repeatable testing. Render hosts the Node.js service and Neon provides PostgreSQL. Review this draft against the Canvas rubric and disclose AI assistance in the submission.
