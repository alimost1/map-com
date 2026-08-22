import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, '../../data/map_com.db');

let database = null;

async function initDatabase() {
  try {
    const db = await open({
      filename: DB_PATH,
      driver: sqlite3.Database
    });
    
    // Enable foreign keys
    await db.exec('PRAGMA foreign_keys = ON;');
    
    // Create tables
    await db.exec(`
      CREATE TABLE IF NOT EXISTS contacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phone TEXT UNIQUE NOT NULL,
        name TEXT,
        source TEXT,
        tags TEXT,
        latitude REAL,
        longitude REAL,
        address TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS campaigns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        message TEXT NOT NULL,
        instance_name TEXT,
        status TEXT DEFAULT 'draft',
        scheduled_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        started_at DATETIME,
        completed_at DATETIME,
        sent_count INTEGER DEFAULT 0,
        failed_count INTEGER DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS campaign_contacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        campaign_id INTEGER NOT NULL,
        contact_id INTEGER NOT NULL,
        status TEXT DEFAULT 'pending',
        variant TEXT,
        sent_at DATETIME,
        error TEXT,
        FOREIGN KEY (campaign_id) REFERENCES campaigns(id),
        FOREIGN KEY (contact_id) REFERENCES contacts(id),
        UNIQUE(campaign_id, contact_id)
      );

      CREATE TABLE IF NOT EXISTS logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        level TEXT NOT NULL,
        message TEXT NOT NULL,
        meta TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    console.log('✅ Database initialized successfully');
    return db;
  } catch (error) {
    console.error('❌ Database initialization failed:', error.message);
    throw error;
  }
}

async function getDB() {
  if (!database) {
    try {
      database = await initDatabase();
    } catch (error) {
      console.error('Failed to initialize database:', error.message);
      throw error;
    }
  }
  if (!database) {
    throw new Error('Database not initialized');
  }
  return database;
}

export async function runQuery(query, params = []) {
  const db = await getDB();
  try {
    return await database.run(query, params);
  } catch (error) {
    console.error('Query error:', error.message);
    console.error('Query:', query);
    console.error('Params:', params);
    throw error;
  }
}

export async function getQuery(query, params = []) {
  const db = await getDB();
  try {
    return await database.get(query, params);
  } catch (error) {
    console.error('Query error:', error.message);
    console.error('Query:', query);
    console.error('Params:', params);
    throw error;
  }
}

export async function allQuery(query, params = []) {
  const db = await getDB();
  try {
    return await database.all(query, params);
  } catch (error) {
    console.error('Query error:', error.message);
    console.error('Query:', query);
    console.error('Params:', params);
    throw error;
  }
}

export async function initDatabaseIfNeeded() {
  if (!database) {
    await initDatabase();
  }
  return getDB();
}

export async function getRawDB() {
  return getDB();
}

export async function closeDatabase() {
  if (database) {
    await database.close();
    database = null;
    console.log('Database connection closed');
  }
}

export { database };

export async function addLog(level, message, meta = null) {
  const database = await getDB();
  try {
    return await database.run(
      `INSERT INTO logs (level, message, meta) VALUES (?, ?, ?)`,
      [level, message, meta ? JSON.stringify(meta) : null]
    );
  } catch (error) {
    console.error('Log error:', error.message);
  }
}

export async function addContactsToCampaign(campaignId, contactIds) {
  const database = await getDB();
  const stmt = await database.prepare(
    `INSERT OR IGNORE INTO campaign_contacts (campaign_id, contact_id) VALUES (?, ?)`
  );
  
  for (const contactId of contactIds) {
    await stmt.run(campaignId, contactId);
  }
  await stmt.finalize();
}

export async function createCampaign(campaign) {
  const database = await getDB();
  const result = await database.run(
    `INSERT INTO campaigns (name, message, instance_name, status, scheduled_at)
     VALUES (?, ?, ?, ?, ?)`,
    [campaign.name, campaign.message, campaign.instanceName || 'promo',
     campaign.status || 'draft', campaign.scheduledAt || null]
  );
  return result.lastID;
}

export async function getCampaigns() {
  const database = await getDB();
  return database.all('SELECT * FROM campaigns ORDER BY created_at DESC');
}

export async function getCampaignContacts(campaignId) {
  const database = await getDB();
  return database.all(`
    SELECT c.*, cc.status, cc.variant, cc.sent_at, cc.error
    FROM contacts c
    JOIN campaign_contacts cc ON c.id = cc.contact_id
    WHERE cc.campaign_id = ?
  `, [campaignId]);
}

export async function updateCampaignStatus(campaignId, status, data = {}) {
  const database = await getDB();
  const fields = ['status = ?'];
  const params = [status];
  
  if (data.startedAt) { fields.push('started_at = ?'); params.push(data.startedAt); }
  if (data.completedAt) { fields.push('completed_at = ?'); params.push(data.completedAt); }
  if (data.sentCount !== undefined) { fields.push('sent_count = ?'); params.push(data.sentCount); }
  if (data.failedCount !== undefined) { fields.push('failed_count = ?'); params.push(data.failedCount); }
  
  params.push(campaignId);
  await database.run(`UPDATE campaigns SET ${fields.join(', ')} WHERE id = ?`, params);
}

export async function logCampaignResult(campaignId, contactId, result) {
  const database = await getDB();
  await database.run(
    `UPDATE campaign_contacts SET status = ?, variant = ?, sent_at = ?, error = ?
     WHERE campaign_id = ? AND contact_id = ?`,
    [result.status, result.variant || null, result.sentAt || new Date().toISOString(),
     result.error || null, campaignId, contactId]
  );
}

export async function getContacts(filters = {}) {
  const database = await getDB();
  let query = 'SELECT * FROM contacts WHERE 1=1';
  const params = [];
  
  if (filters.tags) {
    query += ' AND tags LIKE ?';
    params.push(`%${filters.tags}%`);
  }
  if (filters.limit) {
    query += ' LIMIT ?';
    params.push(filters.limit);
  }
  
  return database.all(query, params);
}

export { getDB };
export { initDatabase };
export { database as db };