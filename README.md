# Bone marrow dashboard

Cloudflare Pages advanced mode. Publish the docs directory, with no build step. The special _worker.js file must run as the Pages Worker. Do not use a static file server for production.

1. Create a new, empty D1 database. Under the Pages project settings, add a production D1 binding named DB. Keep preview databases separate.
2. Add ACCESS_CODE as an encrypted production secret. Never put it in Git or client code.
3. Deploy the branch after configuring the bindings. First API access creates tables and seeds the roster and targets. No import or Sheets connection.
4. Check /api/dashboard for a zero case count and /api/manage for HTTP 401 before unlocking. Verify create, edit and lock with synthetic data in a separate preview database.

Run node test.mjs with Node 24 for isolated SQLite tests. Holiday dates follow the previous dashboard through 2028. Review them annually. The service uses Eastern dates, counts business days after accession, and accepts accessions from December 28, 2026 onward.

The dashboard is public, including staff names and aggregate metrics for small groups. Use only approved non-identifying tracking IDs. A shared code offers no individual attribution. Sessions expire after 12 hours or on lock. To revoke all sessions, delete rows from sessions in D1. Changing the code alone does not clear existing sessions. Review hosting, access and data policies before clinical use. The old spreadsheet and its published link are independent of this deployment.

## Editing pages

Edit src/ and docs/_worker.js, run node build.mjs, then node test.mjs. Commit the generated HTML and CSP headers together. No build command is required on Pages. Unbound project preview hosts serve synthetic data and enable an isolated sample editor in session storage. It uses a separate public demo code. Production requires DB and ACCESS_CODE and has no sample fallback.
