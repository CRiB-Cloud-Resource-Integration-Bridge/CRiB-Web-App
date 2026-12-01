# Development roadmap

Alpha 2 implements read-only browsing, quota, list/grid views, profile and settings, filters, appearance and English localization groundwork. The following items are deferred. They have no enabled controls or new Google permissions in this release.

| Reference | Target | Requirement |
| --- | --- | --- |
| UI-11 | Next deployment | User-controlled hide/show desktop sidebar, restore accessible toggle, preference if desired. Responsive mobile collapse is current scope. |
| DEV-09 | Next deployment | Richer catalogue variant comparison/approval and sitemap pan/zoom if not completed, interactive design review without new backend storage. |
| FILE-03 | Next deployment | Provider-direct browser download using official Drive `webContentLink` for eligible binary files; capability check, correct Google browser account, no CRiB file-byte relay where supported. |
| FILE-04 | Next deployment | Google-native exports via documented `exportLinks` or bounded fallback; account/format/permission limits. |
| FILE-05 | Next deployment | In-app previews for permitted text/images/PDF initially, then appropriate audio/video and document formats; provider-direct preferred, no persistence, safe MIME/sandbox handling, no executing untrusted HTML/SVG. |
| FILE-12 | Next deployment | Bounded streaming fallback to reduce RAM, cancellation/timeouts/size/concurrency safeguards; still consumes Render bandwidth. Never just raise existing download cap. |
| NAV-16 | Next deployment | Keyboard file-manager shortcuts and further advanced browsing, list/grid if not completed. |
| SET-05 | Next deployment | Account settings including safe name/password change if approved; explicit account linking, no silent replacement. |
| SET-06B | Next deployment | Complete translations from JSON key catalogue, selector in profile quick menu and settings; no fake incomplete languages. |
| DB-09 | Later | Dashboard widget selection/reordering if approved. Default useful stats first. |
| NAV-10 | Later | Optional dual-pane layout selectable in settings; single-pane familiar default. |
| FILE-06 | Next assessment | Upload both drag/drop and native file-selection prompt, multiple files/progress, resumable where practical. Prefer device-to-provider direct, least-privilege scope and explicit consent. |
| FILE-07 | Next assessment | Create folders, rename and copy/duplicate only after agreed write permissions. |
| FILE-08 | Next assessment | Same-provider move via provider API, safe destination/conflict handling. |
| FILE-09 | Next assessment | Trash and restore instead of permanent delete by default; confirmation and provider capability checks. |
| FILE-10 | Next assessment | Cross-provider transfers later/final act, explicit authorization, no permanent CRiB file storage. |
| CORE-11 | Next assessment | Multiple simultaneous accounts per provider, true counts, account selector and isolation. |
| CORE-12 | Next assessment | OneDrive/Dropbox integrations on shared provider abstraction. |
| CORE-13 | Next assessment | Sharing/permission management, no public sharing by default. |
| SET-07 | Next assessment | In-app and optional security email notifications default on; configurable opt-out with consequence warning. Essential account emails (e.g. password reset) not opt-out; do not fake email delivery. |
| SET-08 | Next assessment | Extended accessibility preferences: text size, contrast, reduced motion, density; basic accessibility always required now. |
| SET-09 | Next assessment | Email delivery/secure password recovery and MFA/2FA; Google account recovery remains Google's responsibility; Render Free SMTP restrictions, investigate free HTTPS email service only after approval. |
| FILE-13 | Later | Transfer progress UI for downloads/uploads/moves, central progress manager only if needed; no persistent operation/file history. |
| PROD-01 | Later/proposed | Favourites/pins, bulk operations, conflict UI and other productivity features from unanswered questionnaire; no approval assumed and no persistent cloud metadata by default. |
| DEV-10 | Later | Advanced developer diagnostics and feature flags, only if explicitly approved; no secrets or user info. |

## Direct-transfer investigation

1. Trial provider-to-device downloads with a dedicated account. Request Drive's output-only `webContentLink` for eligible binary files and open it as a user-initiated HTTPS navigation. Recheck download capability and handle missing links, wrong browser Google account, redirects and provider denial. Treat provider links as transient and keep them out of logs. [Drive files reference](https://developers.google.com/workspace/drive/api/reference/rest/v3/files)
2. Evaluate provider-supplied `exportLinks` for Google-native documents by requested MIME type. Test browser account selection, export limits and filenames. Compare with authenticated `files.export`. Keep bounded server-side streaming as a fallback with permission checks, timeouts, size enforcement and cancellation. [Download and export guide](https://developers.google.com/workspace/drive/api/guides/manage-downloads)
3. Evaluate provider-native previews using the trusted `webViewLink`. For direct browser API transfers, assess CORS, token lifetime, browser exposure and whether the provider supports a file-specific authorized URL. Never embed the server's refresh token or OAuth client secret. Drive API access tokens authorize a scope, so a client-side token flow needs a separate security decision.
4. Prototype direct uploads only after explicit scope approval. Investigate user-selected files and resumable uploads, including expiry of session URLs, interrupted transfers and browser memory. Prefer the least privilege scope supported by the agreed workflow. [Drive upload guide](https://developers.google.com/workspace/drive/api/guides/manage-uploads)
