# Business Info Scraper

Extracts business information (name, description, industry, services) from a website URL.

## Strategy

The scraper prioritizes structured data (JSON-LD) because it is standardized and widely used for SEO. If structured data is incomplete or missing, the scraper falls back to OpenGraph and meta tags. As a last resort it analyzes visible text content to extract a sufficiently long description.

If services are still missing, the function scans page headings (H2, H3) for keywords like "service", "solution", or "offer" to identify likely service items.

This layered strategy provides reliable extraction while remaining compatible with the constraint of using native fetch without browser automation.

## What It Does

```typescript
const result = await scrapeBusinessInfo('https://example.com');

// Returns:
{
  businessName: "Example Corp",
  description: "We provide digital solutions...",
  industry: "Technology",
  services: ["Consulting", "Development"],
  extractionNotes: "Extracted from JSON-LD structured data."
}
```

Never throws. Always returns a `BusinessInfo` object, even if extraction fails. Uses `extractionNotes` to explain what worked and what didn't.

## How It Works

The function tries three methods in order:

1. **JSON-LD structured data** (best)
   - Looks for `<script type="application/ld+json">`
   - Most reliable, standardized format
   
2. **OpenGraph + meta tags** (fallback)
   - Looks for `<meta property="og:title">`, `<meta name="description">`
   - Works on most websites

3. **Visible text** (last resort)
   - Extracts paragraphs with 40+ words
   - Works on simple websites

If data is missing or incomplete, it's noted in `extractionNotes` — never faked.

## Setup

```bash
npm install
```

## Tests

```bash
npm test
```

All 12 tests pass with mocked network calls (no live websites hit).

Test cases cover:
- Successful extraction from JSON-LD
- HTTP errors (404, 500)
- Invalid URLs
- OpenGraph fallback
- Network timeouts
- Non-HTML content (PDFs, etc.)
- Malformed data recovery
- Always valid structure returned

## Build

```bash
npm run build
```

Compiles TypeScript to `dist/` folder.

## Limitations

### JavaScript-rendered sites
This tool uses simple HTML parsing. Websites that load content with JavaScript (React, Vue, Angular) won't work fully. Examples: Netflix, Gmail, modern single-page apps.

### Services extraction
Many websites don't list services in structured data. When services are missing, the function notes it in `extractionNotes` instead of making up data.

### Timeouts
Default timeout is 5 seconds. Very slow websites may time out.

## Why node-html-parser?

- Pure JavaScript (no C++ bindings)
- Fast and simple
- No need for browser automation (Puppeteer/Playwright)
- Safe for serverless environments

## Error Handling

All errors are caught and reported:

| Issue | Behavior |
|-------|----------|
| Bad URL | Returns empty fields, notes error |
| 404/500 error | Graceful degradation, notes HTTP status |
| Timeout | Notes timeout, returns partial data if available |
| Non-HTML | Rejects (PDF, JSON, etc.), notes content type |
| Malformed HTML | Skips bad data, tries next method |

## Files

- `scrapeBusinessInfo.ts` — Main function
- `scrapeBusinessInfo.test.ts` — 12 tests
- `README.md` — This file
- `package.json` — Dependencies
- `tsconfig.json` — TypeScript config
- `vitest.config.ts` — Test config

## Real-World Results

Works well on:
- Websites with JSON-LD schema
- Business directories
- E-commerce sites
- Blogs with good metadata

Partial data on:
- News sites
- Large tech company homepages
- Social media sites

Limited on:
- JavaScript-heavy sites
- Single-page applications
- Sites with aggressive anti-scraping