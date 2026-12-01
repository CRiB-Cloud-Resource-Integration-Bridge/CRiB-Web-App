# Development roadmap

## Next deployment

1. Trial provider-to-device downloads with a dedicated account. Request Drive's output-only `webContentLink` for eligible binary files and open it as a user-initiated HTTPS navigation. Recheck download capability and handle missing links, wrong browser Google account, redirects and provider denial. Treat provider links as transient and keep them out of logs. [Drive files reference](https://developers.google.com/workspace/drive/api/reference/rest/v3/files)
2. Evaluate provider-supplied `exportLinks` for Google-native documents by requested MIME type. Test browser account selection, export limits and filenames. Compare with authenticated `files.export`. Keep bounded server-side streaming as a fallback with permission checks, timeouts, size enforcement and cancellation. [Download and export guide](https://developers.google.com/workspace/drive/api/guides/manage-downloads)
3. Evaluate provider-native previews using the trusted `webViewLink`. For direct browser API transfers, assess CORS, token lifetime, browser exposure and whether the provider supports a file-specific authorized URL. Never embed the server's refresh token or OAuth client secret. Drive API access tokens authorize a scope, so a client-side token flow needs a separate security decision.
4. Prototype direct uploads only after explicit scope approval. Investigate user-selected files and resumable uploads, including expiry of session URLs, interrupted transfers and browser memory. Prefer the least privilege scope supported by the agreed workflow. [Drive upload guide](https://developers.google.com/workspace/drive/api/guides/manage-uploads)
5. Prioritize dark and system themes, profile/settings navigation, standard and minimal developer interfaces, translation-ready JSON, advanced search/filtering, live storage statistics and accessible keyboard productivity. Use provider statistics on demand. Draft privacy terms, retention disclosures and notification preferences before expanding data collection.

## Next assessment

Plan email delivery and password recovery, MFA/2FA, explicit verified account linking, multiple provider accounts, further providers, within-provider file management and cross-provider transfers. Sequence these after identity, scope, cancellation and ownership testing. Defer broad accessibility and productivity enhancements for independent usability studies while fixing core access barriers as discovered.
