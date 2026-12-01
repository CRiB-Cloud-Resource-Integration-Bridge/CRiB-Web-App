'use strict';

const releaseHistory = [
  [
    "0.1.0-alpha.4",
    "1 December 2026 (candidate)",
    [
      "Fixed continuation handling for large Drive listings and added a restart action for expired cursors.",
      "Added separate sort criteria, direction and folder placement, with themed file controls.",
      "Refreshed product copy and accent colours. Expanded help, draft policies and release history.",
      "Google Drive remains the available provider. Authorization is read-only and downloads retain the 20 MiB safety ceiling."
    ]
  ],
  [
    "0.1.0-alpha.3",
    "1 December 2026",
    [
      "Kept desktop navigation, profile, search and footer visible while the content pane scrolls. Restored dark registration contrast.",
      "Grouped folders before files across Drive pages. Simplified list/grid controls and added file sizes, rounded tables and decimal units.",
      "Unified provider marks and connection states, simplified profile and settings, and reworked the public landing page.",
      "Replaced the text sitemap with a zoomable route graph and expanded the synthetic Design Lab."
    ]
  ],
  [
    "0.1.0-alpha.2",
    "1 December 2026",
    [
      "Added local Lucide icons, a searchable synthetic Design Lab and an unlinked visual route map.",
      "Replaced fixed workspace canvas sizing with fluid layout and compact navigation.",
      "Added connection-state cards, task-focused dashboard, draft policies and public feedback.",
      "Added file navigation history, item actions, metadata lookup and compact details.",
      "Added profile and account pages, device-local appearance controls, dark mode and compact minimal styling.",
      "Added live account storage, UTC date range, format and sort controls, English string catalogue and release provenance.",
      "Added list/grid browsing, independent row and menu controls, and synthetic UI regression evidence. Fixed wrapping of long account addresses at 320 pixels."
    ]
  ],
  [
    "0.1.0-alpha.1",
    "1 December 2026",
    [
      "Based on Nikola's deployed Node.js and PostgreSQL implementation. The working frontend has its own directory, and the published Assessment 1 prototype remains intact.",
      "Adjusted the existing layout for smaller screens and added visible search controls, accessible form labels, dismissible notices and disconnect confirmation.",
      "Added a release identifier and changelog in the app, file/folder filters, and downloads for eligible binary files up to 20 MB.",
      "Retained existing auth and Drive routes, connection encryption, database schema, deployment settings and Google scopes. Email delivery and recovery are deferred.",
      "Release audit corrected automatic Google/email account merging, callback state consumption, disconnect/revocation feedback and provider request timeouts. Download buffers and simultaneous provider transfers are bounded. Offline regression coverage includes tablet layout, pagination, expired grants, separate Drive accounts and password preservation."
    ]
  ]
];
