import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { scrapeBusinessInfo, BusinessInfo } from './scrapeBusinessInfo';

// Mock global fetch
global.fetch = vi.fn();

describe('scrapeBusinessInfo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Test 1: Successful extraction from JSON-LD
  it('should successfully extract business info from JSON-LD structured data', async () => {
    const mockHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Tony's Pizza Place</title>
        <script type="application/ld+json">
        {
          "@context": "https://schema.org",
          "@type": "LocalBusiness",
          "name": "Tony's Authentic Pizza",
          "description": "We serve authentic Italian pizzas made with fresh ingredients imported directly from Italy. Our wood-fired oven has been used for over thirty years. Our team of experienced pizzaiolos craft each pizza with care and precision. We also offer fresh pasta, salads, and desserts.",
          "image": "https://example.com/photo.jpg",
          "address": {
            "@type": "PostalAddress",
            "streetAddress": "123 Main St",
            "addressLocality": "New York",
            "postalCode": "10001"
          },
          "telephone": "+1-212-555-1234",
          "knowsAbout": ["Pizza Making", "Italian Cuisine", "Wood-fired Oven Cooking"],
          "areaServed": "New York"
        }
        </script>
      </head>
      <body>
        <h1>Welcome to Tony's Pizza</h1>
      </body>
      </html>
    `;

    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html; charset=utf-8']]),
      text: async () => mockHtml,
    });

    const result = await scrapeBusinessInfo('tonys-pizza.com');

    expect(result.businessName).toBe("Tony's Authentic Pizza");
    expect(result.description).toContain('authentic Italian pizzas');
    expect(result.description.split(/\s+/).length).toBeGreaterThanOrEqual(40);
    expect(result.services.length).toBeGreaterThanOrEqual(2);
    expect(result.extractionNotes).toContain('JSON-LD');
  });

  // Test 2: Handling 404 error gracefully
  it('should handle 404 errors gracefully without throwing', async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 404,
      statusText: 'Not Found',
    });

    const result = await scrapeBusinessInfo('nonexistent-business.com');

    expect(result.businessName).toBe('');
    expect(result.description).toBe('');
    expect(result.services).toEqual([]);
    expect(result.extractionNotes).toContain('HTTP 404');
  });

  // Test 3: Handling bad URL format
  it('should handle invalid URLs gracefully', async () => {
    const result = await scrapeBusinessInfo('not a valid url!!!');

    expect(result.businessName).toBe('');
    expect(result.description).toBe('');
    expect(result.extractionNotes).toContain('Error');
  });

  // Test 4: Partial data extraction (only OpenGraph, no JSON-LD)
  it('should degrade gracefully with partial data from OpenGraph only', async () => {
    const mockHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Coffee Shop</title>
        <meta property="og:title" content="Blue Mountain Coffee Roasters" />
        <meta property="og:description" content="Premium coffee beans roasted fresh daily. We source our beans from sustainable farms around the world and roast them to perfection. Our skilled baristas create the perfect cup every morning for all our valued customers worldwide. Quality and excellence are our priorities." />
        <meta name="description" content="Best coffee in town" />
      </head>
      <body>
        <h1>Welcome</h1>
        <p>We are a small coffee shop</p>
      </body>
      </html>
    `;

    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html']]),
      text: async () => mockHtml,
    });

    const result = await scrapeBusinessInfo('coffee-shop.com');

    expect(result.businessName).toBe('Blue Mountain Coffee Roasters');
    expect(result.description).toContain('Premium coffee beans');
    expect(result.description.split(/\s+/).length).toBeGreaterThanOrEqual(40);
    // Services might be empty, which is OK - function should note it
    expect(result.extractionNotes).toContain('WARNING');
  });

  // Test 5: Timeout handling
  it('should handle network timeout gracefully', async () => {
    (global.fetch as any).mockImplementationOnce(() => {
      const error = new DOMException('The operation was aborted', 'AbortError');
      return Promise.reject(error);
    });

    const result = await scrapeBusinessInfo('slow-website.com');

    expect(result.businessName).toBe('');
    expect(result.extractionNotes).toContain('Error');
  });

  // Test 6: Non-HTML content type (PDF)
  it('should reject non-HTML content gracefully', async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'application/pdf']]),
    });

    const result = await scrapeBusinessInfo('file.pdf');

    expect(result.businessName).toBe('');
    expect(result.extractionNotes).toContain('Non-HTML');
  });

  // Test 7: Empty or minimal HTML
  it('should handle empty HTML response gracefully', async () => {
    const mockHtml = ``;

    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html']]),
      text: async () => mockHtml,
    });

    const result = await scrapeBusinessInfo('empty-page.com');

    // Should not throw, should return empty or partial
    expect(result).toHaveProperty('businessName');
    expect(result).toHaveProperty('description');
    expect(result).toHaveProperty('extractionNotes');
  });

  // Test 8: Malformed JSON-LD (should skip and try fallback)
  it('should skip malformed JSON-LD and fallback to OpenGraph', async () => {
    const mockHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Business Name</title>
        <script type="application/ld+json">
        { "invalid json that breaks parsing ]
        </script>
        <meta property="og:title" content="MyBusiness Corp" />
        <meta property="og:description" content="This is a comprehensive description of our business that includes enough words to satisfy the minimum word count requirement of forty words for proper extraction." />
      </head>
      <body>
        <h1>Welcome</h1>
      </body>
      </html>
    `;

    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html']]),
      text: async () => mockHtml,
    });

    const result = await scrapeBusinessInfo('business.com');

    // Should have extracted from fallback (OpenGraph)
    expect(result.businessName).toBe('MyBusiness Corp');
    expect(result.description).toContain('comprehensive description');
  });

  // Test 9: Extraction from visible text when structured data missing
  it('should extract description from visible text when structured data is missing', async () => {
    const mockHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>LocalBiz</title>
      </head>
      <body>
        <h1>Welcome to Our Business</h1>
        <p>This is a short intro.</p>
        <p>We provide comprehensive consulting services to help businesses transform their operations and achieve sustainable growth. Our team of experienced professionals brings decades of combined expertise across multiple industries. We specialize in digital transformation, process optimization, and strategic planning. Our clients trust us to deliver measurable results and lasting value.</p>
        <p>Contact us today!</p>
      </body>
      </html>
    `;

    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'text/html']]),
      text: async () => mockHtml,
    });

    const result = await scrapeBusinessInfo('localbiz.com');

    // Should have extracted description from visible text
    expect(result.description).toContain('consulting services');
    expect(result.description.split(/\s+/).length).toBeGreaterThanOrEqual(40);
    expect(result.extractionNotes).toContain('page content');
  });

  // Test 10: HTTP 500 error handling
  it('should handle 500 server errors gracefully', async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
    });

    const result = await scrapeBusinessInfo('broken-server.com');

    expect(result.businessName).toBe('');
    expect(result.extractionNotes).toContain('HTTP 500');
  });

  // Test 11: Valid return structure
  it('should always return a valid BusinessInfo object structure', async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 404,
    });

    const result = await scrapeBusinessInfo('any-url.com');

    expect(result).toHaveProperty('businessName');
    expect(result).toHaveProperty('description');
    expect(result).toHaveProperty('industry');
    expect(result).toHaveProperty('services');
    expect(result).toHaveProperty('extractionNotes');
    expect(typeof result.businessName).toBe('string');
    expect(typeof result.description).toBe('string');
    expect(typeof result.industry).toBe('string');
    expect(Array.isArray(result.services)).toBe(true);
    expect(typeof result.extractionNotes).toBe('string');
  });

  // Test 12: DNS failure handling
  it('should handle DNS resolution failures gracefully', async () => {
    const dnsError = new TypeError("Failed to fetch");
    (global.fetch as any).mockRejectedValueOnce(dnsError);

    const result = await scrapeBusinessInfo('invalid-domain-that-doesnt-exist-12345.com');

    expect(result.businessName).toBe('');
    expect(result.extractionNotes).toContain('Error');
  });
});