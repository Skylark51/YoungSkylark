# YoungSkylark

English-language research notebook and browser toolkit by Youngseob Lee. Production domain https://youngskylark.com/.

## Public site

Research overview, six publications linked to their publishers, biography, writing, a mean-vs-median guide, and 40 working browser tools. Profile information and portrait were sourced from the owner's public Chemipia Google Sites profile. Desktop layout uses left navigation and a right contextual sidebar. Mobile navigation collapses into a drawer.

## Publishing

Cloudflare Pages Advanced mode uses root _worker.js and site-template.js. D1 binding DB stores draft, published, and archived articles. Access protects /admin* and /api/admin/* for the owner's configured email. The server verifies Access JWT signatures, issuer, audience, expiry, and email. It also restricts administrator requests to the production host and checks CSRF and Origin for writes. Missing configuration fails closed. Draft previews are private and excluded from search.

Initialize the D1 database using cms-schema.sql, then configure DB, ADMIN_EMAIL, ACCESS_TEAM_DOMAIN, and ACCESS_AUD in Pages production settings. Keep Pages runtime Fail closed. Deploy again after changing bindings or variables. All repository files remain at the root. No build command or external package is required.

Admin editor supports drafts, publishing, archive/restore, references, DOI links, Markdown, sub/sup formatting, and version-based conflict detection. Editing an image currently requires a remote HTTPS URL. Binary image upload is not implemented.

## Search and ads

Canonical/OG URLs use the production domain. /sitemap.xml includes static pages and published posts, while robots.txt advertises it and excludes admin/API paths. Search Console verification and AdSense site review still require the owner's Google account session.

Ad placements are reserved in the right sidebar, at the end of long articles, and below tool panels. They are disabled until the actual AdSense publisher and ad units are configured. Server configuration keys are ADSENSE_CLIENT, ADSENSE_SIDEBAR_SLOT, ADSENSE_ARTICLE_SLOT, and ADSENSE_ENABLED. Only validated public ad settings are exposed by /api/site-settings. Set up the applicable consent message and update privacy disclosures before enabling live ads. No ads appear in the administrator editor or around tool input/download controls.

## Verification

worker-test.mjs runs in Node with built-in node:sqlite and tests JWT authentication, CSRF, CRUD, version conflicts, draft isolation, archive/restore, HTML escaping, and sitemap output. It uses an in-memory database and generated test signing keys. No production credentials are included.

Browser tools process their inputs locally. Number summaries support up to 20,000 finite values, decimal dots, and scientific notation. Sample SD uses n-1 and population SD uses n. Text counts use Unicode code points and documented word rules.

## Sidebar utilities

site-widgets.js adds filtered page-view totals, New York and Seoul clocks, and a USD/KRW daily reference rate. Small screens use a collapsed Live widgets panel. GET /api/widgets reads D1 aggregate totals and a cached Frankfurter daily rate; POST /api/views validates the production Origin, supported public paths, bot filtering, and short-lived duplicate suppression. Apply the view_counts and view_dedup statements in cms-schema.sql before deployment. No raw IP/user-agent values are persisted. VIEW_COUNT_SALT is optional; a random secret configured in Pages makes duplicate suppression consistent between isolates. Without it, an unpredictable per-isolate secret gives best-effort suppression. View counts begin when the counter is enabled and are not unique visitors.

Publications use Times New Roman with per-paper summaries, underlined author identity, and linked publication navigation.

The Views widget includes a daily cumulative SVG chart with a date selector. The most recent 30 KST days retain the all-time cumulative baseline, with zero-view days carried forward. A first-day history has one honest data point. The research publication navigation is pinned above utility widgets. Research descriptions and post prose use justified alignment.

## Korean publishing workspace

The administrator UI is Korean and supports rich HTML, Markdown, and HTML source modes. Rich HTML is sanitized on both client and server. Keep purify.min.js pinned to its official distribution. New D1 tables in cms-schema.sql and cms-public-schema.sql provide post settings, categories, templates, media, comments, reactions, reader access, and short-lived request counters. Apply both schemas before deploying. Uploaded files are capped at 1 MiB and served only when an eligible article references them. Administrator previews fetch private files into temporary browser blob URLs and use an opaque sandbox with scripts allowed only for the pinned math renderer.

Public, private, password, neighbor, and mutual-reader access are enforced server-side. Passwords use PBKDF2 verifiers; reader codes are one-time displayed and stored only as hashes. Scheduled posts become eligible according to their UTC timestamp when requested; no recurring automation is installed. Public indexes, search, feeds, and media enforce access and scheduling. Google Search Console and AdSense account setup remain blocked on the owner’s Google login.

The owner’s six actual TOC graphics appear beside publication summaries, with 2025 JIF source links. The mistaken sidebar publication navigation was removed. Public site search is placed at the top of the right sidebar. Public GitHub links were removed.

## Useful Tools

40 tools in six topic groups, with a five-column desktop icon grid and responsive smaller layouts. The 37 new calculator pages share tools-catalog.js, toolkit-calculations.js, toolkit.js and toolkit.css. Existing percentage, word-count and number-summary URLs remain supported. Inputs stay in the browser. Results support copying and text/CSV download; compounding and regression include SVG charts. Scientific energy constants use NIST CODATA 2022. Financial assumptions, units and calculation limitations appear on the relevant tool pages. toolkit-test.mjs checks independent reference values, edge cases and all catalogue examples.
