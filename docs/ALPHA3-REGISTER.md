# Alpha 3 corrective release register

Based on the Alpha 2 merge at `d194141`. Each row describes the implementation and the acceptance evidence on the synthetic workspace. The private handover and live account captures are excluded from the repository.

| ID | Result | Correction and evidence |
| --- | --- | --- |
| FIX-01 | Fixed | The desktop shell follows the dynamic viewport. At 1280×650 the footer formerly ended at y=928; the corrected shell fits within 650 px. |
| FIX-02 | Fixed | Header, sidebar profile and footer stay in view when the desktop content pane scrolls. A compact sticky navigation bar serves narrower windows. |
| FIX-03 | Fixed | Resizing a connected dashboard between short and tall windows retained its controls and made no additional Drive requests. |
| FIX-04 | Fixed | Cards use flexible tracks with minimum widths. The workspace and public screens were resized through the eleven listed viewport sizes. |
| FIX-05 | Fixed | Public content and footer share available height. The landing grid and authentication form no longer need desktop prototype minima or fixed top margins. |
| FIX-06 | Fixed | Registration uses a dark promotional surface with readable foreground text. Chromium checked at least 4.5:1 for the dark panel text. |
| FIX-07 | Fixed | The brand mark uses contrasting foreground/background tokens. Local Lucide masks inherit the surrounding text colour. The mark’s shape is preserved. |
| FIX-08 | Corrected | Inspected rendered examples of both appearances and tested system changes, auth-panel contrast and focus states. Native browser menus and complete accessibility conformance remain outside this check. |
| FIX-09 | Fixed | Removed the minimal sidebar’s accent stripe. The minimal light and dark screenshots show the resulting sidebar. |
| FIX-10 | Fixed | Separate header and last-row radii round the table without clipping the independent action menu. Verified the last-row menu on a short desktop. |
| FIX-11 | Fixed | The catalogue uses three locally bundled provider-supplied brand assets with source attribution. |
| FIX-12 | Corrected | Labelled native selects use theme colours, spacing and a chevron. Keyboard and OS selection behaviour remain available; the open native picker varies by platform. |
| FIX-13 | Fixed | Drive queries finish alphabetical folders before alphabetical files. The regression passes a folder continuation token, then checks the folder-to-file transition. |
| FIX-14 | Fixed | Navigation precedes the filter toolbar. Basic type/date controls and expandable filters reflow with the pane. |
| FIX-15 | Fixed | Sort and the labelled list/grid group occupy the right end on a wide window. Both buttons expose the active state. |
| FIX-16 | Fixed | Updated table density, text size, column alignment and borders. Compare screenshots of desktop list views in both styles. |
| FIX-17 | Fixed | Grid cards align the name and menu at the top. The underlying grid is transparent in dark mode, which the matrix now asserts. |
| FIX-18 | Fixed | Sizes appear in rows, cards and details when supplied. Folder or unknown size displays a dash. The listing and detail views identify Google Drive. |
| FIX-19 | Fixed | Decimal KB/MB/GB/TB reflect provider byte counts. Tests distinguish a decimal GB from the exact 20 MiB transfer ceiling. |
| FIX-20 | Fixed | Profile now offers Account, Settings, Help & feedback and Sign out. |
| FIX-21 | Fixed | Privacy, Terms and Changelog remain available in the footer. The changelog and return journey passes. |
| FIX-22 | Fixed | Settings groups device appearance and account navigation. The style survives reload, and system theme follows the browser. |
| FIX-23 | Fixed | Cloud connections shows Google Drive plus planned OneDrive and Dropbox. Expired and disconnected accounts have no active-count badge. |
| FIX-24 | Fixed | Landing, dashboard, provider selection and management share one catalogue renderer. Consent uses the same Drive mark. |
| FIX-25 | Fixed | About CRiB explains sign-in, read-only consent and temporary processing. |
| FIX-26 | Fixed | A compact provider panel and responsive About section replace the oversized presentation. Verified the public layout while signed out. |
| FIX-27 | Implemented | SVG route nodes, grouped regions, arrows, branch highlighting, keyboard and pointer panning, zoom, fit/reset and a text alternative. |
| FIX-28 | Implemented | Design Lab covers foundations, navigation, controls, resource rows/cards, account/provider states, notices, disclosures and public layouts. |
| FIX-29 | Implemented | 39 reference-labelled examples include current, proposed and retired variants. Examples reuse production components and use only synthetic data. |
| FIX-30 | Implemented | The catalogue supports category and text filtering, appearance switching and constrained previews. The map has a responsive viewport and keyboard controls. |

[Verification](ALPHA3-VERIFICATION.md) · [Synthetic screenshots](screenshots/alpha3/) · [Deferred requirements](ROADMAP.md)
