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

## Public domain and search setup

The production site is https://youngskylark.com/ on Cloudflare Pages. Canonical and Open Graph URLs use the public domain and extensionless page paths. sitemap.xml lists the public pages and robots.txt advertises it. The root 404.html prevents missing paths from being served as a soft-404 homepage.

Search Console ownership verification, sitemap submission, and AdSense account connection require access to the corresponding Google account. Those account actions are not completed by the repository code. No ad or analytics scripts are included in this release.

## Calculation details

Percentage change is (final - initial) / abs(initial) * 100. A zero initial value is rejected.
Text words use Unicode letter/number tokens, with internal apostrophes and hyphens. Character totals use Unicode code points rather than grapheme clusters. Submission systems may count differently.
Number input accepts comma or whitespace separators, decimal dots, and scientific notation. Commas are always separators, so do not use thousands separators. Sample SD uses n-1, population SD uses n. One-value samples return N/A for sample SD.
Arithmetic uses JavaScript finite floating-point numbers. Display uses 10 significant digits. Extremely large values that overflow the supported calculations are rejected.

## Feedback

Report reproducible problems in the GitHub issue tracker without confidential data.
