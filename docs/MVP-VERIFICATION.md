# CRiB MVP verification

## Implementation and requirements

Flask validates forms, owns the authenticated session, and selects the storage adapter for the current user. SQLite persists accounts, sessions and connection state. Demo storage builds a deterministic set of user-scoped sample folders and files. Google Drive uses an optional read-only adapter with encrypted server-side tokens. The browser receives escaped HTML and follows same-origin forms and links. The file response streams an attachment after Flask checks access and download eligibility.

| Requirements | Working behavior and evidence |
| --- | --- |
| FR-01–04 | Prototype-derived landing, account forms, protected workspace and dashboard with live root data or a provider error. |
| FR-05–08 | Explicit demo connection, account isolation, normalized listings and folder navigation. Google authorization has automated coverage with simulated responses. |
| FR-09–11 | Name search, file/folder filtering, metadata, attachment bytes and restricted-file rejection. |
| FR-12–14 | Reauthorization entry point, confirmed disconnect, empty and error states. Standard navigation provides browser loading feedback. |
| FR-15 | Optional preference persistence deferred. |
| NFR-01–05 | Password hashing, database-backed sessions, CSRF, scoped queries and server-side provider credentials. Automated coverage includes expiry and escaping. |
| NFR-06–08 | Chromium automation used two synthetic accounts at desktop and 375 px. Independent usability sessions and a full accessibility audit are pending. |
| NFR-09–13 | Google results and downloads are bounded, with connection recovery via provider management. Setup and automated checks are reproducible. Local verification used free tools and sample data. |

## Verification

- PASS — `python -m unittest discover -s tests -v`, 9 integration and adapter tests.
- PASS — `python tests/browser_journey.py`, Chromium at 1440 px and 375 px against a running Flask server. Checked unauthenticated redirect, signup, keyboard focus, mock connect, folder navigation, search and type filter, metadata, exact attachment bytes, denied download, second-account isolation, disconnect, reconnect, sign-out and sign-in.
- PASS — `GET /health` on a loopback-only Flask instance.
- NOT RUN — live Google consent, a Google Drive download and token revocation. Follow the dedicated test-account setup in the README. Verify with a small test file and folder, then disconnect and reconnect. Use Waitress for OAuth and omit URL query strings from reverse-proxy access logs.
- NOT RUN — public hosting, independent usability sessions and browsers other than Chromium.

## Mini-PC demonstration

Start with the Linux/macOS or Windows instructions in the README and verify the mock journey locally. For persistent hosting, create a dedicated OS account, keep the database and environment settings in private writable locations outside the checkout, and run Waitress under the OS service manager with restart enabled. Use a stable secret and set `CRIB_DATABASE` to the absolute persistent database path.

Once an authorized HTTPS hostname and network route are available, configure the existing reverse proxy to terminate TLS and forward to Waitress on loopback. Set `CRIB_HTTPS=1`, verify `/health` over HTTPS, and test signup and download from an assessor's browser. Restart the service and check that the account and connection persist. Use SQLite's backup command or stop the service before copying the database. Restore a backup into a separate test location to verify it. Keep the application secret and any token encryption key available securely for recovery. Public access depends on the mini PC's operating system, network and approved HTTPS endpoint.

## Assessment 2 server-side technologies draft

CRiB uses Python and Flask to handle requests, validate account forms and serve pages. SQLite stores account records, password hashes, server-side session records and provider connections. The demo adapter supplies sample folders and downloadable files without an external account. The optional Google Drive adapter uses read-only OAuth and keeps provider tokens encrypted on the server. Both adapters supply common resource fields so the same browser view can show names, types, providers and modified dates. Jinja renders the prototype-derived layouts with the signed-in user's data. Shared navigation, provider cards, forms and resource rows replace the manual work of editing separate screens and duplicating file information. Routes check the current user's session and connection before displaying resources or returning a download. The mock journey demonstrates the server-side workflow with real form submissions, persistent state and an attachment response. Automated tests cover the mock journey and simulated OAuth behavior. Live Google authorization still requires a dedicated test account.

Confirm the actual rubric and deadline in Canvas. Use the official Contribution Statement template and record contributions based on what each person did. Codex assisted with adapting the interface, implementing the dashboard integration, adding automated checks and drafting these notes. Review the course's AI disclosure requirements before submission.
