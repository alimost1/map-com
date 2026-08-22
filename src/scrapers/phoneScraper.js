import axios from 'axios';
import * as cheerio from 'cheerio';

const DEFAULT_DELAY = 3000;

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function normalizePhone(phone) {
  return String(phone).replace(/[^0-9]/g, '');
}

export class PhoneScraper {
  constructor(options = {}) {
    this.delay = options.delay || DEFAULT_DELAY;
    this.timeout = options.timeout || 30000;
    this.userAgent = options.userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
    this.client = axios.create({
      timeout: this.timeout,
      headers: { 'User-Agent': this.userAgent },
      validateStatus: () => true
    });
  }

  async scrapeGoogleMaps(query, location = 'Marrakech, Morocco') {
    // This is a placeholder - Google Maps scraping requires special handling
    // For production, consider using Google Places API or a dedicated service
    console.warn('Google Maps scraping requires API key or specialized service');
    return [];
  }

  async scrapeWebsite(url, selectors) {
    try {
      await delay(this.delay);
      const response = await this.client.get(url, {
        headers: { 'User-Agent': this.userAgent }
      });
      
      const $ = cheerio.load(response.data);
      const results = [];
      
      $(selectors.container).each((i, el) => {
        const phone = $(el).find(selectors.phone).text().trim();
        const name = $(el).find(selectors.name).text().trim();
        const address = $(el).find(selectors.address).text().trim();
        
        if (phone) {
          results.push({
            phone: normalizePhone(phone),
            name: name || null,
            address: address || null,
            source: url
          });
        }
      });
      
      return results;
    } catch (error) {
      console.error(`Scraping error for ${url}:`, error.message);
      return [];
    }
  }

  async scrapeDirectory(baseUrl, pageUrls, selectors) {
    const allResults = [];
    
    for (const pageUrl of pageUrls) {
      console.log(`Scraping: ${pageUrl}`);
      const results = await this.scrapeWebsite(pageUrl, selectors);
      allResults.push(...results);
      
      if (pageUrls.indexOf(pageUrl) < pageUrls.length - 1) {
        await delay(this.delay);
      }
    }
    
    return allResults;
  }

  // Scrape from a JSON API endpoint
  async scrapeAPI(endpoint, params = {}) {
    try {
      await delay(this.delay);
      const response = await this.client.get(endpoint, { params });
      return response.data;
    } catch (error) {
      console.error(`API scraping error:`, error.message);
      return null;
    }
  }

  // Scrape phone numbers from text using regex
  static extractPhonesFromText(text) {
    const phoneRegex = /(?:\+?212|0)[5-9]\d{8}/g;
    const matches = text.match(phoneRegex) || [];
    return [...new Set(matches.map(normalizePhone))];
  }
}

// Morocco-specific phone number patterns
export const MOROCCO_PATTERNS = {
  mobile: /^(?:212|0)[6-7]\d{8}$/,
  landline: /^(?:212|0)5\d{8}$/,
  all: /^(?:212|0)[5-9]\d{8}$/
};

export function isValidMoroccanPhone(phone) {
  const normalized = normalizePhone(phone);
  return MOROCCO_PATTERNS.all.test(normalized);
}

export function getPhoneType(phone) {
  const normalized = normalizePhone(phone);
  if (MOROCCO_PATTERNS.mobile.test(normalized)) return 'mobile';
  if (MOROCCO_PATTERNS.landline.test(normalized)) return 'landline';
  return 'unknown';
}

export { normalizePhone, delay };
