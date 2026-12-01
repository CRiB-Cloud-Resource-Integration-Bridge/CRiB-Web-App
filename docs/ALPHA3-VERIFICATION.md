# Alpha 3 verification · 1 December 2026

Alpha 3 starts at the Alpha 2 merge `d194141`. Tests exercised Express, a disposable loopback PostgreSQL 17 database, synthetic accounts, simulated Google responses, and headless Chromium. The private evidence PDF and personal screenshots are excluded.

## Executed locally

- Both Node integration tests passed with zero skipped. They cover authentication, account isolation, OAuth state and callback replay, filters, quota, disconnected and expired grants, exact download bytes, denied and oversized downloads. The new folder-pagination case returns East, North and South on page one, followed by West and then the file A on page two.
- The connected browser journey passed at widths 1440, 820 and 375. It covers sign-in, read-only consent, a long Unicode name, navigation and refresh, search, download, disconnect and sign-out.
- The viewport matrix passed at 320×568, 375×667, 390×844, 768×1024, 820×1180, 1024×600, 1280×720, 1366×768, 1440×900, 1920×1080 and 2560×1440. It additionally exercised 1024×500 and equivalent 200% reflow at 640×360. Desktop resize and content scrolling kept search, profile and footer in view and issued zero additional Drive requests. At 320 px a check opens the sticky profile menu after document scrolling and verifies its bounds.
- Dark registration panel and brand-mark computed colour pairs exceeded the 4.5:1 threshold in the test. The browser exercised light/dark/system appearance, both interface styles, native selects, grid and list, file actions, clipboard and sign-out propagation between tabs.
- Catalogue reference search, category selection, constrained phone preview and the demonstration dialog passed. SVG node selection, zoom, keyboard pan, drag pan, fit and reset passed. Both review routes returned noindex headers and issued zero account API requests.
- A separate browser run exercised disconnected, expired and reconnected Drive states, verified zero active badges in the first two states, then opened the last row’s menu at 1024×500 and checked its bounds against the content pane.

## Visual review

Compared the baseline dashboard and registration screen with the handover’s captioned evidence, then inspected rendered synthetic captures of dashboard, registration, landing, settings, connections, file lists/cards/details, a short-window open menu and both review pages. At 1280×650 the original dashboard footer ended near y=928; the corrected footer ended near y=637. The baseline registration panel used RGB(244,241,239) behind white text. Its corrected background is RGB(50,47,64). Visual inspection prompted further changes to the dark grid background, catalogue card spacing and compact profile anchoring. [Representative screenshots](screenshots/alpha3/)

## Reproduce

Follow the [PowerShell setup](WINDOWS.md) to start the local demo or regression fixture. In a separate terminal in `backend/`, run:

```sh
npm test
python test/browser_journey.py
python test/workspace_matrix.py
```

Set `CRIB_SCREENSHOTS=../docs/screenshots/alpha3` to capture the matrix. The short-desktop menu image comes from the additional reconnect run. Use `CRIB_TEST_URL` for another loopback port and `CRIB_CHROMIUM` for a system Chromium installation. The existing pull-request workflow repeats the three suites using its own PostgreSQL container.

Live Google consent, provider ordering on real accounts, native OS pickers, Opera/Firefox/Safari, physical display changes and production Render were not independently exercised. The resize tests change the viewport of an already-rendered page. A dedicated-account smoke test and maintainer approval remain the release gates. [Release procedure](CUTOVER.md)
