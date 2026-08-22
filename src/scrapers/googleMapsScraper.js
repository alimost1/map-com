import axios from 'axios';
import * as cheerio from 'cheerio';
import { delay, normalizePhone } from './phoneScraper.js';

const GOOGLE_MAPS_BASE = 'https://www.google.com/maps/search/';

async function searchPlaces(query, options = {}) {
  const { maxResults = 20, location = 'Marrakech, Morocco', language = 'fr' } = options;
  
  const searchUrl = `${GOOGLE_MAPS_BASE}${encodeURIComponent(query + ' ' + location)}?hl=${language}`;
  
  try {
    const response = await axios.get(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      timeout: 30000,
    });
    
    const $ = cheerio.load(response.data);
    const places = [];
    
    // Google Maps loads data dynamically, so we need to extract from script tags
    // or use the structured data in the page
    $('script').each((i, el) => {
      const content = $(el).html();
      if (content && content.includes('place_id')) {
        try {
          // Try to extract place data from the script
          const matches = content.match(/"([^"]*place_id[^"]*)"/g);
          if (matches) {
            console.log('Found place_id references');
          }
        } catch (e) {
          // Ignore parsing errors
        }
      }
    });
    
    // For now, return empty - Google Maps requires more sophisticated scraping
    // (Selenium/Puppeteer or using Google Places API)
    return [];
  } catch (error) {
    console.error('Google Maps search error:', error.message);
    return [];
  }
}

async function getPlaceDetails(placeId, options = {}) {
  const { language = 'fr' } = options;
  
  try {
    // Use Google Places API if available, otherwise scrape
    const url = `https://www.google.com/maps/place/?q=place_id:${placeId}&hl=${language}`;
    
    const response = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept-Language': 'fr-FR,fr;q=0.9',
      },
      timeout: 30000,
    });
    
    const $ = cheerio.load(response.data);
    
    // Extract phone number from the page
    const phoneSelectors = [
      'button[data-item-id="phone"]',
      '[data-tooltip="Copy phone number"]',
      '.rogA2c .Io6YTe',
      'span[aria-label*="phone"]',
    ];
    
    let phone = null;
    for (const selector of phoneSelectors) {
      const el = $(selector).first();
      if (el.length) {
        phone = el.text().trim() || el.attr('aria-label') || el.attr('data-item-id');
        if (phone) break;
      }
    }
    
    // Extract name
    const name = $('h1').first().text().trim() || $('.DUwDvf').first().text().trim();
    
    // Extract address
    const addressSelectors = [
      '[data-item-id="address"]',
      '.Io6YTe.fontBodyMedium',
      'button[data-tooltip="Copy address"]',
    ];
    
    let address = null;
    for (const selector of addressSelectors) {
      const el = $(selector).first();
      if (el.length) {
        address = el.text().trim();
        if (address) break;
      }
    }
    
    return { name, phone: normalizePhone(phone), address, placeId };
  } catch (error) {
    console.error('Place details error:', error.message);
    return null;
  }
}

async function scrapeCategory(category, location, maxResults = 20) {
  const queries = {
    'real estate': ['agence immobilière', 'immobilier', 'agence immobiliere'],
    'restaurants': ['restaurant', 'resto'],
    'hotels': ['hôtel', 'hotel', 'riad'],
    'cafes': ['café', 'cafe'],
    'shops': ['magasin', 'boutique', 'commerce'],
    'services': ['service', 'artisan'],
  };
  
  const searchTerms = queries[category] || [category];
  const allResults = [];
  
  for (const term of searchTerms) {
    console.log(`Searching for: ${term} in ${location}`);
    const results = await searchPlaces(term, { location, maxResults });
    allResults.push(...results);
    
    if (allResults.length >= maxResults) break;
    await delay(2000); // Rate limiting
  }
  
  // Deduplicate by place_id or phone
  const seen = new Set();
  return allResults.filter(place => {
    const key = place.placeId || place.phone;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, maxResults);
}

export { searchPlaces, getPlaceDetails, scrapeCategory };