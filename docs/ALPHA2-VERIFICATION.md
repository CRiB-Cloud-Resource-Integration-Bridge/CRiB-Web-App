# Alpha 2 release verification · 1 December 2026

The candidate branches from the Alpha 1 merge at `683af5e`. Tests ran locally on Linux with Chromium, the actual Express server, disposable PostgreSQL 17 and simulated Google token/profile/Drive responses. Both the original Alpha 1 baseline API checks and its browser journey passed before implementation.

## Executed on the candidate

| Check | Result and boundary |
| --- | --- |
| Startup and upgrade | Nikola’s original server at `4fb39cf` created a bcrypt account and session on local PostgreSQL. Its helpers encrypted a synthetic refresh token bound to the account. Alpha 2 started on the same database with the same keys, accepted the session, downloaded the exact expected bytes, terminated the session and accepted the original password. |
| Integration | `npm test` passed both Node integration tests, with zero skipped. Assertions cover readiness, registration/login, scope and state, callback replay, collision handling, cross-account isolation, lifecycle and pending consent, revocation feedback and expired authorization. |
| File API | Authorized metadata, absent/forbidden resources, exact download bytes, oversize and size-change rejection; provider-side MIME/sort/date filters, invalid ranges, inclusive dates at UTC boundaries and pagination. Quota checks include account usage, missing limit, disconnection and provider failure. |
| Browser journey | `python test/browser_journey.py` passed at widths 1440, 820 and 375. It exercised simulated Google sign-in and connection, menus, notices, Unicode filename, folder, parent, back/forward after reload, search/filter, refresh on details, download contents, disconnect and logout. No CSP violation was observed on those paths. |
| Workspace matrix | `python test/workspace_matrix.py` passed. It resized a connected session across 11 screens at the 11 viewport sizes below. Checks included viewport use, page overflow, theme/style persistence and system changes, list/grid, separate row/menu actions, clipboard, details, cross-tab logout and the two synthetic review routes. The review documents had noindex headers and issued no account requests. |
| Protected files | Git comparison against `683af5e` showed no changes to the archived prototype, Pages workflow, auth router, database helper or OAuth/encryption helper. Review of the storage paths found no new provider-data persistence. The two device-local keys hold theme and style. |

Viewport sizes in CSS pixels: 320×568, 375×667, 390×844, 768×1024, 820×1180, 1024×600, 1280×720, 1366×768, 1440×900, 1920×1080 and 2560×1440. A separate 640×360 viewport checked reflow equivalent to zooming 1280×720 to 200%. This was a CSS viewport test. A 320px overflow from a long synthetic account address was fixed before the passing run.

## Reproduce

Follow the [PowerShell guide](WINDOWS.md) for cloning, disposable PostgreSQL and the local interactive simulation. For automated checks use the regression fixture preload in that guide. From another terminal in `backend/`, run:

```sh
npm test
python test/browser_journey.py
python test/workspace_matrix.py
```

Playwright and its Chromium binary must be installed. The default local test URL is `http://127.0.0.1:18402`. For another loopback port set `CRIB_TEST_URL`. To select system Chromium set `CRIB_CHROMIUM`. To regenerate the [11 synthetic screenshots](screenshots/alpha2/), set `CRIB_SCREENSHOTS=../docs/screenshots/alpha2` before running the matrix. The [PR workflow](../.github/workflows/alpha.yml) installs dependencies and runs all three commands against its own PostgreSQL service.

## Remaining verification

Real Google consent, Drive permissions on live files, professor test-user access, the currently hosted release SHA and Render cutover require the authorized maintainer. The tests did not access Neon or any personal Drive. Native Safari, Firefox, Windows PowerShell, physical devices, assistive-technology testing and independent user acceptance were not exercised in this run. Chromium supports file history restoration after reload; on browsers without the Navigation API the app’s Forward button has less information after a refresh. File URLs can remain in the browser’s own history. Disconnect/revoke feedback and the transfer limits from Alpha 1 still apply.

[Feature status](ALPHA2-REGISTER.md) · [Rollout and fallback](CUTOVER.md) · [Future scope](ROADMAP.md)
