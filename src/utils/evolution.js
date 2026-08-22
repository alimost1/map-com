import axios from 'axios';
import { fileURLToPath } from 'url';
import path from 'path';
import { readFile } from 'fs/promises';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, '../../config/evolution.json');

let config = null;

async function loadConfig() {
  if (!config) {
    const data = await readFile(CONFIG_PATH, 'utf-8');
    config = JSON.parse(data);
  }
  return config;
}

function normalizeNumber(number) {
  return String(number).replace(/[^0-9]/g, '');
}

function randomDelay(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function authHeaders(apiKey) {
  return { 
    apikey: apiKey,
    'Content-Type': 'application/json'
  };
}

export async function sendTextMessage(instanceName, number, text, apiKey = null, baseUrl = null) {
  const cfg = await loadConfig();
  const url = `${baseUrl || cfg.evolution_api_url}/message/sendText/${instanceName}`;
  const key = apiKey || cfg.api_key;
  
  const payload = {
    number: normalizeNumber(number),
    text,
    delay: randomDelay(1000, 4000),
  };
  
  const res = await axios.post(url, payload, { 
    headers: { apikey: key, 'Content-Type': 'application/json' },
    timeout: 30000,
    validateStatus: () => true
  });
  
  if (res.status >= 200 && res.status < 300) {
    return { ok: true, data: res.data };
  }
  throw new Error(`Evolution ${res.status}: ${JSON.stringify(res.data)}`);
}

export async function sendImageMessage(instanceName, number, imageUrl, caption = '', apiKey = null, baseUrl = null) {
  const cfg = await loadConfig();
  const url = `${baseUrl || cfg.evolution_api_url}/message/sendMedia/${instanceName}`;
  const key = apiKey || cfg.api_key;
  
  const payload = {
    number: normalizeNumber(number),
    mediatype: 'image',
    media: imageUrl,
    mimetype: 'image/png',
    fileName: 'image.png',
    caption,
    delay: randomDelay(1000, 4000),
  };
  
  const res = await axios.post(url, payload, { 
    headers: { apikey: key, 'Content-Type': 'application/json' },
    timeout: 30000,
    validateStatus: () => true
  });
  
  if (res.status >= 200 && res.status < 300) {
    return { ok: true, data: res.data };
  }
  throw new Error(`Evolution ${res.status}: ${JSON.stringify(res.data)}`);
}

export async function sendDocumentMessage(instanceName, number, documentUrl, fileName, caption = '', apiKey = null, baseUrl = null) {
  const cfg = await loadConfig();
  const url = `${baseUrl || cfg.evolution_api_url}/message/sendMedia/${instanceName}`;
  const key = apiKey || cfg.api_key;
  
  const payload = {
    number: normalizeNumber(number),
    mediatype: 'document',
    media: documentUrl,
    fileName,
    caption,
    delay: randomDelay(1000, 4000),
  };
  
  const res = await axios.post(url, payload, { 
    headers: { apikey: key, 'Content-Type': 'application/json' },
    timeout: 30000,
    validateStatus: () => true
  });
  
  if (res.status >= 200 && res.status < 300) {
    return { ok: true, data: res.data };
  }
  throw new Error(`Evolution ${res.status}: ${JSON.stringify(res.data)}`);
}

export async function getInstanceStatus(instanceName, apiKey = null, baseUrl = null) {
  const cfg = await loadConfig();
  const url = `${baseUrl || cfg.evolution_api_url}/instance/connectionState/${instanceName}`;
  const key = apiKey || cfg.api_key;
  
  const res = await axios.get(url, { 
    headers: { apikey: key },
    timeout: 10000,
    validateStatus: () => true
  });
  
  if (res.status >= 200 && res.status < 300) {
    return { ok: true, data: res.data };
  }
  throw new Error(`Evolution ${res.status}: ${JSON.stringify(res.data)}`);
}

export async function setWebhook(instanceName, webhookUrl, events = ['MESSAGES_UPSERT'], apiKey = null, baseUrl = null) {
  const cfg = await loadConfig();
  const url = `${baseUrl || cfg.evolution_api_url}/webhook/set/${instanceName}`;
  const key = apiKey || cfg.api_key;
  
  const payload = {
    webhook: {
      enabled: true,
      url: webhookUrl,
      events,
      byEvents: false,
      base64: false
    }
  };
  
  const res = await axios.post(url, payload, { 
    headers: { apikey: key, 'Content-Type': 'application/json' },
    timeout: 10000,
    validateStatus: () => true
  });
  
  if (res.status >= 200 && res.status < 300) {
    return { ok: true, data: res.data };
  }
  throw new Error(`Evolution ${res.status}: ${JSON.stringify(res.data)}`);
}