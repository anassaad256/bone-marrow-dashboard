# Bone Marrow Dashboard • isolated review build

Based on anassaad256/bone-marrow-dashboard at e7f4eb132d74ef7bfc363e84b82bb200d501908e. Deployment candidate; no historical import. Use an empty, separate D1 database for each environment. Set production D1 binding MARROW_DB and encrypted secret MARROW_ACCESS_CODE; set preview D1 binding MARROW_PREVIEW and encrypted secret MARROW_PREVIEW_CODE. Bind a dedicated empty D1 as MARROW_PREVIEW and a secret MARROW_PREVIEW_CODE in Pages Preview only. The first API request initializes its schema. The requested December 28, 2026 start is an operational date, not a rejection rule for older accession dates. Only synthetic records belong in this preview.

## Local server

Use Node 22 or 24. From this folder run `npm ci`. Create a local file named `.dev.vars` containing ACCESS_CODE= followed by the requested shared code, or set the ACCESS_CODE environment variable on first launch. Run `npm run preview`. Open http://127.0.0.1:8799/ for the dashboard or /manage for entry. Ctrl+C stops the server. The local database persists in .wrangler and begins empty. Never publish .dev.vars. The binding is a local placeholder. No remote credentials are needed.

## Fast entry

Select a prefix. Today's Detroit date, age category and next number are prefilled. Type over the highlighted suffix to skip numbers. Change accession to change the year. Save without assigning a pathologist, or click a pathologist name to assign and save at once (Alt+1 or Alt+2). The dropdown supports additional names. The first sequence for each prefix and year starts at 1. For an ongoing service, override the first suggestion for each prefix with the actual sequence. Never use this suggestion as an authoritative accession number.

Use N to start BKI and / to search. Existing rows autosave on change of selection, leaving an edited cell or Enter. Click a date cell or press Alt+Down for the calendar. Today or T sets a date. Use MM/DD, MM/DD/YYYY or ISO. Clear a date to remove it. Esc cancels unsaved edits. Click Completed to reopen a signed case. Paste tab-delimited rows without headers into a new case number cell in displayed column order. Age follows prefix. Review and select Save pasted rows. Each row saves independently. Conflicts remain visible. Reload if another browser has updated the record.

## Scope and testing

The offline HTML demonstration has synthetic examples, in-memory changes and a client-side demo lock. The local Worker verifies the code server-side, rate-limits login attempts and issues an HttpOnly session cookie with a seven-day server expiry. Navigating from staff screens to Dashboard revokes it. Public dashboard data includes pending case numbers, dates and assignments. Completed case numbers are omitted from that feed. Review public access and shared-code risk before any clinical use. Management APIs require a session.

The original dashboard source is adapted directly in docs/index.html. The only data substitutions are the D1 adapter, roster and targets. The print layout, calculation functions, original holiday list and one-hour interval remain. Same-browser saves also trigger refresh. Other clients refresh hourly or manually. No third-party fonts, scripts or CSS are required. Use python build.py after editing app.js, shared.js, manage.html or worker.js. Prebuilt files are in docs.

For a repeatable test, run a fresh local instance in a disposable copy. The test adds synthetic data and changes settings. Install Python Playwright and Chromium. Set ORIGINAL to the original docs/index.html from the commit above and run python verify.py. The test intercepts the original sheet request locally. It checks access controls, case entry, numbering, dates, edits, connection failure, concurrency, paste, roster, targets, and four rendered dashboard comparisons on 458 fabricated rows. The test uses fixed 2025 examples and expects an empty test DB. It never contacts the real spreadsheet.

Interaction counts from the open pending grid with default staff and today's accession date are two clicks to create and one click to record a missing milestone. These are browser automation counts. No timed human comparison against Google Sheets or hosted performance test was conducted.
