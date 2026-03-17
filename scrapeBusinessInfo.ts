import { parse, HTMLElement } from 'node-html-parser';

/**
 * Interface for extracted business information
 */
export interface BusinessInfo {
  businessName: string;
  description: string;
  industry: string;
  services: string[];
  extractionNotes?: string;
}

/**
 * Main function: Extracts business information from a website URL
 * 
 * Strategy: JSON-LD -> OpenGraph -> Visible Text
 * Never throws. Always returns BusinessInfo with extraction notes.
 */
export async function scrapeBusinessInfo(url: string): Promise<BusinessInfo> {
  // Initialize empty result
  const result: BusinessInfo = {
    businessName: '',
    description: '',
    industry: '',
    services: [],
    extractionNotes: '',
  };

  try {
    // Step 1: Normalize URL
    const normalizedUrl = normalizeUrl(url);

    // Step 2: Fetch HTML with timeout
    const html = await fetchWithTimeout(normalizedUrl, 5000);

    // Step 3: Parse HTML
    const root = parse(html);

    // Step 4: Try JSON-LD extraction (most reliable)
    const jsonLdResult = extractFromJsonLd(root);
    if (isValidBusinessInfo(jsonLdResult)) {
      Object.assign(result, jsonLdResult);
      result.extractionNotes = 'Successfully extracted from JSON-LD structured data.';
      return result;
    }

    // Step 5: Fallback to OpenGraph + Meta tags
    const ogResult = extractFromOpenGraph(root);
    if (ogResult.businessName || ogResult.description) {
      Object.assign(result, ogResult);
      result.extractionNotes = 'Extracted from OpenGraph and meta tags.';
    }

    // Step 6: Fallback to visible text for description
    if (!result.description || result.description.split(' ').length < 40) {
      const textResult = extractFromVisibleText(root);
      if (textResult.description && textResult.description.split(' ').length >= 40) {
        result.description = textResult.description;
        result.extractionNotes += ' Description supplemented with page content.';
      }
    }

    // Step 7: Try to extract services from headings if missing
    if (result.services.length < 2) {
      const headingServices = extractServicesFromHeadings(root);
      if (headingServices.length > 0) {
        result.services = headingServices;
      }
    }

    // Step 8: Validate result and set final notes
    validateAndNoteResult(result);

    return result;
  } catch (error) {
    // Catch all errors
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    result.extractionNotes = `Error during extraction: ${errorMessage}`;
    return result;
  }
}

/**
 * Normalize URL: add https:// if missing
 */
function normalizeUrl(url: string): string {
  if (!url) {
    throw new Error('URL cannot be empty');
  }

  let normalized = url.trim();

  if (!normalized.startsWith('http://') && !normalized.startsWith('https://')) {
    normalized = `https://${normalized}`;
  }

  // Validate URL format
  try {
    new URL(normalized);
  } catch (e) {
    throw new Error(`Invalid URL format: ${url}`);
  }

  return normalized;
}

/**
 * Fetch with timeout and content-type validation
 */
async function fetchWithTimeout(
  url: string,
  timeoutMs: number
): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });

    // Check HTTP status
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }

    // Check content type
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) {
      throw new Error(`Non-HTML content type: ${contentType}`);
    }

    const html = await response.text();

    if (!html || html.trim().length === 0) {
      throw new Error('Empty response body');
    }

    return html;
  } catch (error) {
    if (error instanceof TypeError && error.message.includes('aborted')) {
      throw new Error(`Request timeout after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Extract from JSON-LD structured data (highest priority)
 */
function extractFromJsonLd(root: HTMLElement): Partial<BusinessInfo> {
  try {
    const jsonLdScripts = root.querySelectorAll('script[type="application/ld+json"]');

    for (const script of jsonLdScripts) {
      try {
        const jsonData = JSON.parse(script.text);
        const businessInfo = parseJsonLdData(jsonData);

        if (businessInfo.businessName || businessInfo.description) {
          return businessInfo;
        }
      } catch (parseError) {
        // Malformed JSON-LD, continue to next script
        continue;
      }
    }

    return {};
  } catch (error) {
    return {};
  }
}

/**
 * Parse JSON-LD data object, including support for @graph wrapper
 */
function parseJsonLdData(data: any): Partial<BusinessInfo> {
  const result: Partial<BusinessInfo> = {};

  // Handle @graph wrapper (common in structured data)
  if (data['@graph'] && Array.isArray(data['@graph'])) {
    for (const node of data['@graph']) {
      const parsed = parseJsonLdData(node);
      if (parsed.businessName || parsed.description) {
        return parsed;
      }
    }
  }

  // Extract business name
  if (data.name) {
    result.businessName = typeof data.name === 'string' ? data.name : '';
  }

  // Extract description
  if (data.description) {
    result.description = typeof data.description === 'string' ? data.description : '';
  }

  // Extract industry/type
  if (data['@type']) {
    result.industry = Array.isArray(data['@type']) 
      ? data['@type'][0] 
      : typeof data['@type'] === 'string' 
        ? data['@type'] 
        : '';
  } else if (data.additionalType) {
    result.industry = typeof data.additionalType === 'string' ? data.additionalType : '';
  }

  // Extract services
  result.services = extractServicesFromJsonLd(data);

  return result;
}

/**
 * Extract services array from JSON-LD
 */
function extractServicesFromJsonLd(data: any): string[] {
  const services: string[] = [];

  // Try multiple service-related fields
  const serviceFields = ['knowsAbout', 'areaServed', 'offers', 'mainEntity'];

  for (const field of serviceFields) {
    if (data[field]) {
      const fieldData = data[field];

      if (Array.isArray(fieldData)) {
        fieldData.forEach((item: any) => {
          if (typeof item === 'string' && item.trim()) {
            services.push(item.trim());
          } else if (item && typeof item === 'object' && item.name) {
            services.push(item.name);
          }
        });
      } else if (typeof fieldData === 'string' && fieldData.trim()) {
        services.push(fieldData.trim());
      } else if (fieldData && typeof fieldData === 'object' && fieldData.name) {
        services.push(fieldData.name);
      }

      // Stop early if we have enough
      if (services.length >= 2) break;
    }
  }

  return services.length >= 2 ? services : [];
}

/**
 * Extract from OpenGraph and meta tags (second priority)
 */
function extractFromOpenGraph(root: HTMLElement): Partial<BusinessInfo> {
  const result: Partial<BusinessInfo> = {
    services: [],
  };

  try {
    // Extract business name
    const ogTitle = root.querySelector('meta[property="og:title"]');
    if (ogTitle) {
      const content = ogTitle.getAttribute('content');
      if (content) result.businessName = content;
    }

    // Fallback: title tag
    if (!result.businessName) {
      const titleTag = root.querySelector('title');
      if (titleTag) {
        result.businessName = titleTag.text.trim();
      }
    }

    // Extract description
    const ogDescription = root.querySelector('meta[property="og:description"]');
    if (ogDescription) {
      const content = ogDescription.getAttribute('content');
      if (content) result.description = content;
    }

    // Fallback: meta description
    if (!result.description) {
      const metaDescription = root.querySelector('meta[name="description"]');
      if (metaDescription) {
        const content = metaDescription.getAttribute('content');
        if (content) result.description = content;
      }
    }

    // Try to extract industry/keywords
    const keywordsTag = root.querySelector('meta[name="keywords"]');
    if (keywordsTag) {
      const keywords = keywordsTag.getAttribute('content');
      if (keywords) {
        result.industry = keywords.split(',')[0].trim();
      }
    }

    return result;
  } catch (error) {
    return result;
  }
}

/**
 * Extract from visible text (lowest priority)
 */
function extractFromVisibleText(root: HTMLElement): Partial<BusinessInfo> {
  const result: Partial<BusinessInfo> = {};

  try {
    const paragraphs = root.querySelectorAll('p');
    let bestDescription = '';
    let bestWordCount = 0;

    // Find longest paragraph with at least 40 words
    for (const p of paragraphs) {
      const text = p.text.trim();
      const wordCount = text.split(/\s+/).length;

      if (wordCount >= 40 && wordCount > bestWordCount) {
        bestDescription = text;
        bestWordCount = wordCount;
      }
    }

    if (bestDescription) {
      result.description = bestDescription;
    }

    return result;
  } catch (error) {
    return result;
  }
}

/**
 * Extract services from page headings as fallback
 */
function extractServicesFromHeadings(root: HTMLElement): string[] {
  const services: string[] = [];

  try {
    const headings = root.querySelectorAll('h2, h3');

    for (const heading of headings) {
      const text = heading.text.trim();

      // Look for headings that contain service-related keywords
      if (/service|solution|offer|feature|product|capability|expertise/i.test(text)) {
        if (text.length > 3 && text.length < 100) {
          services.push(text);
        }
      }

      // Stop if we have enough services
      if (services.length >= 2) break;
    }
  } catch (error) {
    // Silently fail if heading extraction doesn't work
  }

  return services;
}

/**
 * Check if BusinessInfo has minimum valid data
 */
function isValidBusinessInfo(info: Partial<BusinessInfo>): boolean {
  const hasName = info.businessName && info.businessName.trim().length > 0;
  const hasDescription = 
    info.description && 
    info.description.split(/\s+/).length >= 40;
  const hasServices = Array.isArray(info.services) && info.services.length >= 2;

  return !!(hasName && hasDescription && hasServices);
}

/**
 * Validate result and set appropriate extraction notes
 */
function validateAndNoteResult(result: BusinessInfo): void {
  const notes: string[] = [];

  // Check each field
  if (!result.businessName || result.businessName.trim().length === 0) {
    notes.push('WARNING: Business name is missing.');
  }

  if (!result.description || result.description.trim().length === 0) {
    notes.push('WARNING: Description is missing.');
  } else {
    const wordCount = result.description.split(/\s+/).length;
    if (wordCount < 40) {
      notes.push(`WARNING: Description is only ${wordCount} words (minimum 40 required).`);
    }
  }

  if (!Array.isArray(result.services) || result.services.length < 2) {
    const count = Array.isArray(result.services) ? result.services.length : 0;
    notes.push(`WARNING: Only ${count} service(s) found (minimum 2 required).`);
  }

  if (!result.industry || result.industry.trim().length === 0) {
    notes.push('Note: Industry information not available.');
  }

  // If no existing notes, set validation notes
  if (!result.extractionNotes || result.extractionNotes.length === 0) {
    result.extractionNotes = notes.length > 0 
      ? notes.join(' ' )
      : 'Extraction complete with partial data.';
  } else if (notes.length > 0) {
    // Append validation warnings to existing notes
    result.extractionNotes += ' ' + notes.join(' ');
  }
}

// Default export
export default scrapeBusinessInfo;