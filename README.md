# YoungSkylark

An English-language static website with three working browser tools and a short original guide.

## Included

- Percentage calculator with percentage-of, share, and change modes.
- Word and character counter with documented Unicode and token-counting rules.
- Number summary with mean, median, minimum, maximum, range, population SD, sample SD, and CSV export.
- A worked mean-vs-median guide, an About page, and a privacy note.
- Responsive layout, keyboard focus styles, labeled inputs, accessible result messages, category filters, and search.

Inputs are processed in the browser. No third-party packages, fonts, trackers, API calls, or ads are included. Every file is in the repository root. No build step is required.

## Preview

Open index.html in a modern browser, or serve the repository root with any static web server. No dependencies need to be installed.

## Deploy with Cloudflare Pages

Connect this repository to a Pages project, use the main branch, choose no framework, leave the build command empty, and use the repository root as the output directory (use / if the dashboard requires a value).

Check the temporary pages.dev address before adding your purchased domain under Custom domains. This repository does not configure DNS or create a hosting account.

## Before connecting the final domain

The domain was not supplied when this version was made. After it is known, add canonical URLs, og:url metadata, and a sitemap.xml using the actual public HTTPS URLs. The robots.txt currently permits crawling but does not name an unconfigured sitemap.

Ads, analytics, consent controls, and AdSense approval are not configured. Update the privacy notice and any required consent controls before adding them.

## Calculation details

Percentage change is (final - initial) / abs(initial) * 100. A zero initial value is rejected.
Text words use Unicode letter/number tokens, with internal apostrophes and hyphens. Character totals use Unicode code points rather than grapheme clusters. Submission systems may count differently.
Number input accepts comma or whitespace separators, decimal dots, and scientific notation. Commas are always separators, so do not use thousands separators. Sample SD uses n-1, population SD uses n. One-value samples return N/A for sample SD.
Arithmetic uses JavaScript finite floating-point numbers. Display uses 10 significant digits. Extremely large values that overflow the supported calculations are rejected.

## Feedback

Report reproducible problems in the GitHub issue tracker without confidential data.
