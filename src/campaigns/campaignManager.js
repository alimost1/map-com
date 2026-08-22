import crypto from 'crypto';
import { getDB, createCampaign, addContactsToCampaign, getCampaignContacts, updateCampaignStatus, logCampaignResult, addLog, getContacts } from '../utils/database.js';
import { sendTextMessage, sendImageMessage, sendDocumentMessage } from '../utils/evolution.js';
import { delay, normalizePhone } from '../scrapers/phoneScraper.js';

class CampaignManager {
  constructor(options = {}) {
    this.instanceName = options.instanceName || 'promo';
    this.baseUrl = options.baseUrl || 'https://evolution.executioneveryday.com';
    this.apiKey = options.apiKey;
    this.delayMin = options.delayMin || 1000;
    this.delayMax = options.delayMax || 4000;
    this.retryAttempts = options.retryAttempts || 2;
  }

  async createCampaign(campaignData) {
    const campaignId = await createCampaign({
      name: campaignData.name,
      message: campaignData.message,
      instanceName: campaignData.instanceName || this.instanceName,
      status: 'draft',
      scheduledAt: campaignData.scheduledAt || null
    });
    await addLog('info', `Campaign created: ${campaignData.name}`, { campaignId });
    return campaignId;
  }

  async addContacts(campaignId, contacts) {
    // Add contacts to database and link to campaign
    const contactIds = [];
    for (const contact of contacts) {
      const contactId = await this.addContact(contact);
      if (contactId) contactIds.push(contactId);
    }
    
    if (contactIds.length > 0) {
      await addContactsToCampaign(campaignId, contactIds);
    }
    
    return contactIds;
  }

  async addContact(contact) {
    const database = await getDB();
    
    // Normalize phone
    const phone = contact.phone.replace(/[^0-9]/g, '');
    
    try {
      // First check if contact exists
      const existing = await database.get('SELECT id FROM contacts WHERE phone = ?', [phone]);
      if (existing) {
        return existing.id;
      }
      
      const result = await database.run(
        `INSERT INTO contacts (phone, name, source, tags, latitude, longitude, address)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [phone, contact.name || null, contact.source || 'map', 
         contact.tags || null, contact.latitude || null, 
         contact.longitude || null, contact.address || null]
      );
      return result.lastID;
    } catch (error) {
      console.error('Error adding contact:', error.message);
      return null;
    }
  }

  pickVariant(message, phone, campaignId) {
    if (message && Array.isArray(message.variants)) {
      const seed = crypto.createHash('sha256').update(`${campaignId}:${phone}`).digest();
      const idx = seed.readUInt32BE(0) % message.variants.length;
      return { text: message.variants[idx], variant: String.fromCharCode(65 + idx) };
    }
    return { text: String(message || ''), variant: 'A' };
  }

  async sendCampaign(campaignId, options = {}) {
    const database = await getDB();
    
    // Get campaign details
    const campaign = await database.get('SELECT * FROM campaigns WHERE id = ?', [campaignId]);
    if (!campaign) throw new Error('Campaign not found');
    
    // Get contacts
    const contacts = await database.all(`
      SELECT c.*, cc.id as cc_id
      FROM contacts c
      JOIN campaign_contacts cc ON c.id = cc.contact_id
      WHERE cc.campaign_id = ? AND cc.status = 'pending'
    `, [campaignId]);
    
    if (!contacts.length) {
      throw new Error('No pending contacts for this campaign');
    }
    
    await updateCampaignStatus(campaignId, 'sending', { startedAt: new Date().toISOString() });
    await addLog('info', `Campaign started: ${campaign.name}`, { campaignId });
    
    let sent = 0;
    let failed = 0;
    
    for (const contact of contacts) {
      const phone = normalizePhone(contact.phone);
      
      // Pick variant if A/B testing
      const message = this.pickVariant(campaign.message, contact.phone, campaign.id);
      
      let attempt = 0;
      let lastError = null;
      
      while (attempt < (this.retryAttempts || 2)) {
        try {
          let result;
          
          if (campaign.type === 'image' && campaign.imageUrl) {
            const result = await sendImageMessage(
              campaign.instance_name || this.instanceName,
              phone,
              campaign.imageUrl,
              message.text,
              this.apiKey,
              this.baseUrl
            );
            result = result.data;
          } else if (campaign.type === 'document' && campaign.documentUrl) {
            const result = await sendDocumentMessage(
              campaign.instance_name || this.instanceName,
              phone,
              campaign.documentUrl,
              campaign.fileName || 'document.pdf',
              message.text,
              this.apiKey,
              this.baseUrl
            );
            result = result.data;
          } else {
            const result = await sendTextMessage(
              campaign.instance_name || this.instanceName,
              phone,
              message.text,
              this.apiKey,
              this.baseUrl
            );
            result = result.data;
          }
          
          await logCampaignResult(campaignId, contact.id, {
            status: 'sent',
            variant: message.variant || 'A',
            sentAt: new Date().toISOString()
          });
          
          sent++;
          break;
          
        } catch (error) {
          lastError = error.message || String(error);
          attempt++;
          
          if (attempt < (this.retryAttempts || 2)) {
            await delay(2000);
          }
        }
      }
      
      if (lastError) {
        await logCampaignResult(campaignId, contact.id, {
          status: 'failed',
          variant: message.variant || 'A',
          sentAt: new Date().toISOString(),
          error: lastError
        });
        failed++;
      }
      
      // Update progress
      await updateCampaignStatus(campaignId, 'sending', { sentCount: sent, failedCount: failed });
      
      // Throttle between messages
      const d = Math.floor(Math.random() * (this.delayMax - this.delayMin + 1)) + this.delayMin;
      await delay(d);
    }
    
    const finalStatus = failed === contacts.length ? 'failed' : 'sent';
    await updateCampaignStatus(campaignId, finalStatus, { 
      completedAt: new Date().toISOString(),
      sentCount: sent,
      failedCount: failed
    });
    
    await addLog('info', `Campaign completed: ${campaign.name}`, { 
      campaignId, sent, failed, total: contacts.length 
    });
    
    return { sent, failed, total: contacts.length };
  }
}

export async function createCampaignManager(options) {
  const manager = new CampaignManager(options);
  return manager;
}

export { CampaignManager };