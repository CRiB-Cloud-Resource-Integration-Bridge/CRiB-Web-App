# Alpha 2 implementation register

Baseline 683af5e includes audited Alpha 1 (7a9661d). The active workspace inherited a capped canvas, row-wide links and conceptual dashboard copy. Review pages share vanilla components with the application and use local Lucide assets. Review IDs are maintained in frontend/js/review.js.

| Stage | References | Work |
| --- | --- | --- |
| 1 | DEV-01–04, DEV-07 | Unlinked synthetic design catalogue and grouped visual route map, noindex headers, component identifiers, local Lucide license. |
| 2 | UI-01–04, UI-06–07 | Fluid shell, responsive navigation with native button semantics and local SVG navigation icons. Matrix checks in release verification. |
| 3 | DB-01–05, DB-07, UI-05, UI-10, CORE-05–07 | Connection-state overview, scoped counts, public policy drafts, working feedback and footer. |
| 4 | NAV-01–08, NAV-11–12, FILE-01–02 | URL-addressed file views, guarded metadata lookup, separate navigation and row actions, compact details. |
| 5 | SET-01–04, UI-08–09, DEV-05 | Account menu, device preferences and live system appearance shared with the synthetic catalogue. |
| 6 | DB-06, DB-08, NAV-13–15, SET-06, CORE-08–09 | On-demand Google account quota, UTC date bounds, Drive-side format/sort, English JSON foundation, validated Render commit reporting. |
| 7 | NAV-09, DEV-06–08, CORE-01–04 | List/grid, independent whole-row and action-menu interaction, release verification, responsive fixes, screenshots, rollout and backlog. |

## Acceptance by reference

Completed means implemented and checked within the stated fixture or source-review boundary. The release still needs an authorized real-Google smoke test. The browser check uses Chromium. Some browsers expose less history information after reload. The catalogue tracks decisions in version control and only shows statuses for actual variants.

| ID | Priority | Status | Acceptance target |
| --- | --- | --- | --- |
| UI-01 | P0 | Completed | Fluid viewport width/height; remove prototype canvas max width and fixed 850px minima in active workspace. |
| UI-02 | P0 | Completed | Modest desktop margins, adaptive internal spacing, no wasted exterior space. |
| UI-03 | P0 | Completed | No squashed text, overlapping buttons, clipping, or page-level horizontal overflow. |
| UI-04 | P0 | Completed | Responsive sidebar/mobile navigation, keyboard/touch reachable. |
| UI-05 | P0 | Completed | Remove filler, duplicate headings and redundant controls throughout active app. |
| UI-06 | P0 | Completed | Consistent real Lucide SVG action icons; text labels/accessibility. |
| UI-07 | P0 | Completed | Preserve friendly CRiB design identity and refine it. |
| UI-08 | P1 | Completed | Working light/dark/system themes on all pages, system change updates. |
| UI-09 | P1 | Completed | Standard and friendly minimal presentation, same functionality. |
| UI-10 | P0 | Completed | Functional global footer and public policy links. |
| DB-01 | P0 | Completed | Remove Workspace view / Unified / One browser pattern. |
| DB-02 | P0 | Completed | Remove prototype concept banners, keep useful state guidance. |
| DB-03 | P0 | Completed | Connected storage overview with distinct provider states. |
| DB-04 | P0 | Completed | True per-provider active account count, no zero badge; refresh on connection change. |
| DB-05 | P0 | Completed | Remove unnecessary dashboard email and misleading Google sign-in statement. |
| DB-06 | P1 | Completed | Live Google Drive quota/usage/available space, on-demand API, no persistence. |
| DB-07 | P1 | Completed | Accurate root/recent resource labels, no invented counts. |
| DB-08 | P2 | Completed | Low-storage warning based on available real quota only. |
| NAV-01 | P0 | Completed | Preserve folder browsing. |
| NAV-02 | P0 | Completed | Working back/forward navigation history. |
| NAV-03 | P0 | Completed | Parent arrow separate from navigation history. |
| NAV-04 | P0 | Completed | Persistent clickable breadcrumbs. |
| NAV-05 | P1 | Chromium verified · legacy-browser forward control after reload unverified | Browser/app history synchronization; refresh-safe navigation. |
| NAV-06 | P0 | Completed | Functional independent ellipsis menus, real allowed actions only. |
| NAV-07 | P0 | Completed | Compact, useful details view without wasted preview space. |
| NAV-08 | P0 | Completed | Preserve path/navigation context on details, correct Back to files. |
| NAV-09 | P2 | Completed | List/grid views only if core stable; accessible controls and equivalent data. |
| NAV-11 | P0 | Completed | Preserve name search. |
| NAV-12 | P0 | Completed | Preserve file/folder filtering and pagination. |
| NAV-13 | P1 | Completed | Actual file MIME/type and date filters (validate inputs, time zones, boundaries). |
| NAV-14 | P1 | Completed | Separate expandable advanced filter panel, not cluttered default UI. |
| NAV-15 | P1 | Completed | Provider-supported sorting and useful live metadata; no false completeness. |
| SET-01 | P0 | Completed | Functional profile menu; focus, dismiss and touch behavior. |
| SET-02 | P0 | Completed | Settings page with real working appearance options, account/about access. |
| SET-03 | P1 | Completed | Device-local theme/style preferences; survives reload; no sensitive data. |
| SET-04 | P1 | Completed | Basic account info, sign-in method and linked status; no secret values. |
| SET-06 | P1 | Completed | JSON localization groundwork for strings; only expose complete actual languages. |
| DEV-01 | P0 | Completed | Unlinked `/__design` Design Lab with actual component catalogue. |
| DEV-02 | P0 | Completed | Unlinked `/__sitemap` visual route map. |
| DEV-03 | P0 | Completed | Stable item/variant references in code and UI. |
| DEV-04 | P1 | Completed | Text, notice and design variants; synthetic interactive examples. |
| DEV-05 | P1 | Completed | Standard/minimal and light/dark previews, responsive examples. |
| DEV-06 | P2 | Partial · map sizing and readable text paths available, free panning deferred | Sitemap zoom/pan if safe; readable noncanvas alternative. |
| DEV-07 | P2 | Completed | Track approved/proposed/rejected/retired variants in source-controlled manifest. |
| DEV-08 | P2 | Completed | Automated representative design screenshots, no real user data. |
| FILE-01 | P0 | Completed | Keep provider open links working. |
| FILE-02 | P0 | Completed | Preserve permission-checked bounded downloads, 20 MiB, concurrency limit. |
| CORE-01 | P0 | Fixture verified · live check blocked on dedicated Google test access | Preserve Google authentication and Drive integration. |
| CORE-02 | P0 | Completed | Preserve PostgreSQL, sessions, encrypted token compatibility. |
| CORE-03 | P0 | Local checks passed · see PR checks for hosted result | Keep CI passing; extend API/browser coverage. |
| CORE-04 | P0 | Completed | No persistent cloud content/metadata. |
| CORE-05 | P0 | Completed · draft pending team review | Accurate draft Privacy Policy, available from footer. |
| CORE-06 | P0 | Completed · draft pending team review | Accurate draft Terms of Service, available from footer. |
| CORE-07 | P0 | Completed | Match current Google read-only consent, distinguish account login/storage authorization, concise notices. |
| CORE-08 | P1 | Completed | Changelog and consistent release metadata, date and plain-language change summary per release change. |
| CORE-09 | P1 | Completed | Safe real build/commit info where available, unknown if absent. |
| CORE-10 | P0 | Completed | Working feedback link to GitHub Issues if enabled; honest alternative otherwise. |

[Regression evidence](ALPHA2-VERIFICATION.md) · [Screenshots](screenshots/alpha2/) · [Deferred requirements by ID](ROADMAP.md)
