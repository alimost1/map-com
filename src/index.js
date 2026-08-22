import { Command } from 'commander';
import { initDatabase } from './utils/database.js';
import { createCampaignManager } from './campaigns/campaignManager.js';
import { delay } from './scrapers/phoneScraper.js';
import fs from 'fs/promises';
import path from 'path';

const program = new Command();

program
  .name('map-com')
  .description('Map-com: Scrape phones and send WhatsApp campaigns via Evolution API')
  .version('1.0.0');

// Global options
program
  .option('-c, --config <path>', 'Config file path')
  .option('-v, --verbose', 'Verbose output');

// Initialize database on startup
async function initialize() {
  await initDatabase();
  console.log('✅ Database initialized');
}

// Scraper commands
program
  .command('scrape')
  .description('Scrape phone numbers from various sources')
  .option('-u, --url <url>', 'URL to scrape')
  .option('-q, --query <query>', 'Search query')
  .option('-o, --output <file>', 'Output JSON file')
  .option('--source <source>', 'Source type: website, api, google-maps')
  .action(async (options) => {
    await initialize();
    const { PhoneScraper } = await import('./scrapers/phoneScraper.js');
    const scraper = new PhoneScraper({ delay: 3000 });
    
    let results = [];
    
    if (options.url) {
      console.log(`Scraping: ${options.url}`);
      // Generic website scraping would need selectors
      console.log('Please provide selectors for generic scraping');
    }
    
    if (options.output) {
      await fs.writeFile(options.output, JSON.stringify(results, null, 2));
      console.log(`Results saved to ${options.output}`);
    }
  });

// Google Maps scraper command
program
  .command('scrape:google-maps')
  .description('Scrape phone numbers from Google Maps')
  .requiredOption('-c, --category <category>', 'Category: real_estate, restaurants, hotels, cafes, shops, services, doctors, lawyers, schools')
  .option('-l, --location <location>', 'Location (city, country)', 'Marrakech, Morocco')
  .option('-m, --max <number>', 'Maximum results', '20')
  .option('-o, --output <file>', 'Output JSON file')
  .option('--headless', 'Run headless', true)
  .action(async (options) => {
    await initialize();
    const { scrapeCategory } = await import('./scrapers/googleMapsScraperPuppeteer.js');
    
    console.log(`🔍 Scraping Google Maps for "${options.category}" in ${options.location}...`);
    const results = await scrapeCategory(options.category, options.location, parseInt(options.max), {
      headless: options.headless,
    });
    
    console.log(`\n✅ Found ${results.length} places with phone numbers:`);
    results.forEach((place, i) => {
      console.log(`${i + 1}. ${place.name}`);
      console.log(`   📞 ${place.phone}`);
      console.log(`   📍 ${place.address}`);
      if (place.website) console.log(`   🌐 ${place.website}`);
      if (place.rating) console.log(`   ⭐ ${place.rating} (${place.reviews || 0} reviews)`);
      console.log('');
    });
    
    if (options.output) {
      await fs.writeFile(options.output, JSON.stringify(results, null, 2));
      console.log(`\n💾 Results saved to ${options.output}`);
    }
    
    // Ask if user wants to import to database
    console.log('\nTo import these contacts to the database, run:');
    console.log(`  map-com contacts:import -f ${options.output || 'results.json'} -s google_maps`);
  });

// Campaign commands
program
  .command('campaign:create')
  .description('Create a new WhatsApp campaign')
  .requiredOption('-n, --name <name>', 'Campaign name')
  .requiredOption('-m, --message <message>', 'Message text (or JSON for variants)')
  .option('-i, --instance <name>', 'Evolution instance name', 'promo')
  .option('-s, --scheduled <datetime>', 'Scheduled datetime (ISO format)')
  .option('-t, --tags <tags>', 'Comma-separated tags to filter contacts')
  .action(async (options) => {
    await initialize();
    const { createCampaignManager } = await import('./campaigns/campaignManager.js');
    
    const manager = await createCampaignManager({
      instanceName: options.instance,
      baseUrl: 'https://evolution.executioneveryday.com',
      apiKey: process.env.EVOLUTION_API_KEY || 'E21F1E96C693-4144-95FB-C83A66A548C7'
    });
    
    let message = options.message;
    try {
      // Try to parse as JSON for variants
      message = JSON.parse(options.message);
    } catch {
      // Use as plain text
    }
    
    const campaignId = await manager.createCampaign({
      name: options.name,
      message,
      instanceName: options.instance,
      scheduledAt: options.scheduled
    });
    
    console.log(`✅ Campaign created with ID: ${campaignId}`);
  });

program
  .command('campaign:add-contacts')
  .description('Add contacts to a campaign from file or stdin')
  .requiredOption('-c, --campaign <id>', 'Campaign ID')
  .option('-f, --file <path>', 'JSON/CSV file with contacts')
  .option('--stdin', 'Read contacts from stdin (JSON array)')
  .action(async (options) => {
    await initialize();
    const { createCampaignManager } = await import('./campaigns/campaignManager.js');
    
    const manager = await createCampaignManager({
      instanceName: 'promo'
    });
    
    let contacts = [];
    
    if (options.stdin) {
      const stdin = await fs.readFile('/dev/stdin', 'utf-8');
      contacts = JSON.parse(stdin);
    } else if (options.file) {
      const content = await fs.readFile(options.file, 'utf-8');
      if (options.file.endsWith('.csv')) {
        // Simple CSV parsing
        const lines = content.trim().split('\n');
        const headers = lines[0].split(',').map(h => h.trim());
        for (let i = 1; i < lines.length; i++) {
          const values = lines[i].split(',').map(v => v.trim());
          const contact = {};
          headers.forEach((h, idx) => { contact[h] = values[idx]; });
          contacts.push(contact);
        }
      } else {
        contacts = JSON.parse(content);
      }
    }
    
    if (!contacts.length) {
      console.error('No contacts provided');
      process.exit(1);
    }
    
    const contactIds = await manager.addContacts(options.campaign, contacts);
    console.log(`✅ Added ${contactIds.length} contacts to campaign ${options.campaign}`);
  });

program
  .command('campaign:send')
  .description('Send a campaign immediately')
  .requiredOption('-c, --campaign <id>', 'Campaign ID')
  .action(async (options) => {
    await initialize();
    const { createCampaignManager } = await import('./campaigns/campaignManager.js');
    
    const manager = await createCampaignManager({
      instanceName: 'promo',
      baseUrl: 'https://evolution.executioneveryday.com',
      apiKey: process.env.EVOLUTION_API_KEY || 'E21F1E96C693-4144-95FB-C83A66A548C7'
    });
    
    console.log(`Sending campaign ${options.campaign}...`);
    const result = await manager.sendCampaign(options.campaign);
    console.log(`✅ Campaign sent: ${result.sent} sent, ${result.failed} failed`);
  });

program
  .command('campaign:list')
  .description('List all campaigns')
  .action(async () => {
    await initialize();
    const { getCampaigns } = await import('./utils/database.js');
    const campaigns = await getCampaigns();
    
    console.log('\nCampaigns:');
    console.table(campaigns.map(c => ({
      ID: c.id,
      Name: c.name,
      Status: c.status,
      Sent: c.sent_count || 0,
      Failed: c.failed_count || 0,
      Created: c.created_at
    })));
  });

program
  .command('contacts:import')
  .description('Import contacts from CSV/JSON file')
  .requiredOption('-f, --file <path>', 'Input file (CSV or JSON)')
  .option('-s, --source <name>', 'Source name for contacts', 'import')
  .option('--tags <tags>', 'Comma-separated tags')
  .action(async (options) => {
    await initialize();
    
    const content = await fs.readFile(options.file, 'utf-8');
    let contacts = [];
    
    if (options.file.endsWith('.csv')) {
      const lines = content.trim().split('\n');
      const headers = lines[0].split(',').map(h => h.trim());
      for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(',').map(v => v.trim());
        const contact = {};
        headers.forEach((h, idx) => { contact[h] = values[idx]; });
        contacts.push(contact);
      }
    } else {
      contacts = JSON.parse(content);
    }
    
    const tags = options.tags ? options.tags.split(',') : [];
    for (const contact of contacts) {
      contact.source = options.source;
      contact.tags = [...tags, ...(contact.tags || [])].join(',');
    }
    
    const { getDB } = await import('./utils/database.js');
    const db = await getDB();
    
    let imported = 0;
    for (const contact of contacts) {
      const phone = contact.phone?.replace(/[^0-9]/g, '');
      if (!phone) continue;
      
      const result = await db.run(
        `INSERT OR IGNORE INTO contacts (phone, name, source, tags, latitude, longitude, address)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [phone, contact.name || null, contact.source || options.source, 
         contact.tags || null, contact.latitude || null, 
         contact.longitude || null, contact.address || null]
      );
      if (result.changes > 0) imported++;
    }
    
    console.log(`✅ Imported ${imported} new contacts`);
  });

program
  .command('contacts:list')
  .description('List contacts')
  .option('-l, --limit <number>', 'Limit results', '50')
  .option('--tags <tags>', 'Filter by tags')
  .action(async (options) => {
    await initialize();
    const { getContacts } = await import('./utils/database.js');
    const contacts = await getContacts({ 
      limit: parseInt(options.limit),
      tags: options.tags
    });
    
    console.log('\nContacts:');
    console.table(contacts.map(c => ({
      ID: c.id,
      Phone: c.phone,
      Name: c.name || '-',
      Source: c.source,
      Tags: c.tags || '-',
      Created: c.created_at
    })));
  });

program
  .command('test:whatsapp')
  .description('Test WhatsApp connection and send test message')
  .option('-n, --number <phone>', 'Phone number to test', '212641390881')
  .option('-i, --instance <name>', 'Instance name', 'promo')
  .action(async (options) => {
    await initialize();
    const { sendTextMessage, getInstanceStatus } = await import('./utils/evolution.js');
    
    console.log('Checking instance status...');
    const status = await getInstanceStatus(options.instance);
    console.log('Instance status:', status);
    
    console.log(`Sending test message to ${options.number}...`);
    const result = await sendTextMessage(options.instance, options.number, 
      'Test message from map-com app 🚀');
    console.log('Message sent:', result);
  });

program
  .command('webhook:setup')
  .description('Configure Evolution webhook')
  .option('-i, --instance <name>', 'Instance name', 'promo')
  .option('-u, --url <url>', 'Webhook URL', 'https://whatsapp.executioneveryday.com/api/v2/webhooks/evolution')
  .action(async (options) => {
    await initialize();
    const { setWebhook } = await import('./utils/evolution.js');
    
    const result = await setWebhook(options.instance, options.url, ['MESSAGES_UPSERT']);
    console.log('✅ Webhook configured:', result);
  });

program.parse();
