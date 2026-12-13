# YoungSkylark

Independent English-language blog, research profile and 40 browser tools by Youngseob Lee. Production: https://youngskylark.com/. Public pages are English; the publishing workspace is Korean.

## Runtime and deployment

Cloudflare Pages Advanced mode serves the root _worker.js. No package installation or build directory is required; the build command is empty and the output directory is /. The main branch deploys automatically. Keep the Pages runtime set to Fail closed. Bindings and environment changes take effect on the next deployment.

Production requires D1 binding DB and administrator configuration ADMIN_EMAIL, ACCESS_TEAM_DOMAIN and ACCESS_AUD. Access protects /admin* and /api/admin/* for the configured owner. The worker independently verifies RS256 signatures, issuer, audience, expiry and the email allowlist, rejects administrator requests on other hosts, and checks Origin and CSRF on writes. Drafts and previews remain private and excluded from indexes.

## Database

For a new installation apply cms-schema.sql and cms-public-schema.sql, then the platform migration if its columns are not already present. For the existing production database apply cms-platform-migration.sql once. Inspect table_info before reapplying ALTER TABLE statements. Never drop the production database to initialize new features.

The platform adds SQL pagination and indexed full-text search, category hierarchy, series, media relationships, revisions, aggregate traffic dimensions and operating records. Public visibility, publication time and search permission are filtered before LIMIT. Public sitemap output is split into bounded pages when needed, so the former 1,000-post fetch limit does not silently hide older eligible articles.

## Publishing workspace

/admin supports rich HTML, Markdown and HTML source, text formatting, real subscript/superscript, justified prose, tables, equations, code, images, video and document attachments. Rich HTML is sanitized on the client and server. purify.min.js is pinned to its official distribution. Equation rendering lazily loads pinned KaTeX and mhchem from jsDelivr. Private previews fetch owner-authorized media into temporary blob URLs inside an opaque sandbox.

Archive/restore and version conflicts protect content edits. Published or scheduled content is not silently rewritten by draft autosave. Browser recovery copies omit passwords, reader codes, authentication tokens and CSRF tokens. Protected articles use PBKDF2 password verifiers; reader codes are shown once and stored hashed. Public, private, password, neighbor and mutual-reader rules are enforced server-side. Scheduled posts become eligible according to their UTC publication timestamp when requested; no recurring automation is installed.

## Media storage

Production R2 bucket youngskylark-media is private and bound as MEDIA_BUCKET. Do not enable a public r2.dev URL or public bucket domain. File requests go through the worker and retain article access rules. Existing small D1 uploads remain readable.

MEDIA_STORAGE_BUDGET_BYTES is 9000000000 (9 decimal GB); MEDIA_MAX_UPLOAD_BYTES is 1073741824 (1 GiB per file). The application must include completed files, active upload reservations and legacy D1 media in the storage allowance. Environment settings may lower the limits. Uploads use 8 MiB multipart requests rather than one giant request. R2 operation allowances are separate from the storage cap; the cap is not a guarantee of zero charges. The bucket has Cloudflare's enabled seven-day incomplete multipart-abort lifecycle rule.

R2 was enabled with the owner's explicit approval of the service terms and usage billing. Current pricing: https://developers.cloudflare.com/r2/pricing/. Do not enable a paid Workers plan or unrelated services as part of normal deployment.

## Portable backups

The Korean backup screen exports a full ZIP64 archive with paginated article JSON and actual attachment bytes. The separate large-backup button uses Chrome/Edge file-system saving to stream directly to disk; the standard flow creates a visible download link and is limited to 128 MiB in memory and rejects media totals above 100 MiB before downloading them. Archive entries are flat, use UTF-8 filenames and include per-file CRC32 checks. Read failures, repeated cursors and truncated files stop the export. Keep this archive private because it includes private drafts and media.

Current automatic restore plans cover article JSON and force restored content to drafts. Category, series, site and template metadata is included for manual recreation. Extracted media originals are available for migration; automatic binary re-upload and replacement of old attachment IDs are not implemented. Passwords, reader codes, authentication salts and OAuth secrets are not exported.

## Public site

The three-column black-and-white layout separates categories, article discovery and right-sidebar utilities. Research remains its own page with six real publication graphics, brief summaries, Times New Roman typography, underlined owner authorship and linked 2025 JIF sources. A publication TOC is its graphical abstract; there is no mistaken publication navigation widget. Ordinary long articles may have a heading-based contents block inside the body.

Site search stays at the top of the right sidebar. Existing filtered page-view totals and cumulative chart, New York/Seoul clocks and USD/KRW daily reference rate are retained as configurable modules. Counts begin when collection was enabled; no historic counts are invented. They are filtered views and estimated devices rather than identified people. Public GitHub links have been removed.

Tools remain at their existing URLs. Their inputs are processed locally in the browser. All 40 tools are listed by tools-catalog.js; the 37 later tools share toolkit-calculations.js, toolkit.js and toolkit.css. Calculations document their units, assumptions and limits. No form input is sent to the content database. Scientific energy constants use NIST CODATA 2022.

## Google search, analytics and advertising

Canonical URLs use youngskylark.com. robots.txt advertises /sitemap.xml and excludes administrator/API routes. RSS is available at /feed.xml. A deployed sitemap does not itself guarantee Google indexing. The existing AdSense ads.txt publisher verification is preserved. Search Console verification/submission and AdSense review status require the owner's Google account.

Google report adapters support real GA4, Search Console and AdSense APIs. Missing credentials produce an explicit disconnected state and no fabricated figures. See google-integration-setup.md for environment names, read-only OAuth scopes, account permissions and data limitations. Adapters alone do not create a Google property, install a public analytics tag or approve a site for ads.

Ad placements are independently addressable at article top, middle, bottom and sidebar. The 40 tool pages also provide a bottom placement outside their controls. The four real responsive display units are configured in the Korean administrator: top 3919160059, middle 2606078389, bottom 6441381613 and sidebar 1157265342. YoungSkylark Auto ads is configured for mobile and desktop vignettes with a 10-minute frequency; additional interaction triggers and automatic in-page banners are disabled. The public loader initializes the standard Google script before scrolling so eligible tool-navigation clicks can trigger vignettes. Site approval and ad availability still control actual delivery. Short articles omit the middle placement. Ads remain disabled until a real publisher ID and real ad-unit IDs are configured and the applicable consent message is ready. No ads are loaded in the administrator editor or private preview. Labels and placement boundaries keep ads distinct from calculator controls and download buttons. CSV earnings are imported data, not a live AdSense connection; estimated Google earnings differ from settled payments.

## Verification

worker-test.mjs and cms-public-test.mjs use an in-memory SQLite database and generated test signing keys. They exercise authentication, CSRF, publication access, CRUD, conflicts, archive/restore, search and feed/sitemap privacy. Platform tests cover large collections and R2 upload/quota behavior. google-integrations-test.mjs verifies API contracts, date/ID validation, token caching and secret-safe errors without production credentials. toolkit-test.mjs checks independent numeric reference values, edge cases, every catalogue example and all 40 links.

No credentials belong in this repository. Keep backups, source manuscripts and personal working files out of public commits.

## Research and publication management

The Korean administrator includes 연구·논문 관리. Research profile fields, ordered publications, individual author underlines, impact factors with JIF years and sources, and TOC image selection/uploads are stored in the existing D1 cms_settings record research-content. The original six publications are the initial fallback. Saving uses an optimistic version check and immediately updates the server-rendered /research page. Public text keeps real sub/sup markup and publication typography. No database schema migration is required.

TOC uploads use the existing authenticated R2 multipart uploader and must be JPEG, PNG, WebP or GIF, at most 20 MiB. A saved visible publication grants public image access; unsaved or hidden-only TOC images remain private unless an independently public post also references them. Hidden publications remain in the administrator. Research data is included in backup metadata; automatic article restore does not overwrite this profile. research-test.mjs covers authentication, CSRF, conflicts, ordering, formatting, unsafe input and media access.
