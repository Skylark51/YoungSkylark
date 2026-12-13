# YoungSkylark

English-language research notebook and browser toolkit by Youngseob Lee. Production domain https://youngskylark.com/.

## Public site

Research overview, six publications linked to their publishers, biography, writing, a mean-vs-median guide, and three working browser tools. Profile information and portrait were sourced from the owner's public Chemipia Google Sites profile. Desktop layout uses left navigation and a right contextual sidebar. Mobile navigation collapses into a drawer.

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
