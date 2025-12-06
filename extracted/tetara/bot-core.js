const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');
const axios = require('axios');

/**
 * Normalize phone number by removing non-digit characters
 * @param {string} n - Phone number
 * @returns {string} Normalized number
 */
function normalizeNumber(n) {
  return String(n).replace(/\D/g, '');
}

/**
 * Parse numbers from various input formats
 * @param {string|array} input - Input data
 * @returns {array} Array of numbers
 */
function parseNumbers(input) {
  if (Array.isArray(input)) {
    return input.map(n => normalizeNumber(n)).filter(Boolean);
  }
  
  if (typeof input === 'string') {
    return input
      .split(/[\n;,]+/)
      .map(n => normalizeNumber(n))
      .filter(Boolean);
  }
  
  return [];
}

/**
 * Load numbers from CSV file
 * @param {string} csvPath - Path to CSV file
 * @returns {array} Array of numbers
 */
function loadNumbersFromCSV(csvPath) {
  if (!fs.existsSync(csvPath)) {
    throw new Error(`Arquivo CSV não encontrado: ${csvPath}`);
  }
  
  const content = fs.readFileSync(csvPath, 'utf-8');
  return parseNumbers(content);
}

/**
 * Sleep utility
 * @param {number} ms - Milliseconds to sleep
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Timeout wrapper for promises
 * @param {Promise} promise - Promise to wrap
 * @param {number} ms - Timeout in milliseconds
 * @param {string} errorMsg - Error message on timeout
 */
function withTimeout(promise, ms, errorMsg = 'timeout') {
  return Promise.race([
    promise,
    new Promise((_, reject) => 
      setTimeout(() => reject(new Error(errorMsg)), ms)
    )
  ]);
}

/**
 * Download image from URL
 * @param {string} url - Image URL
 * @returns {Buffer} Image buffer
 */
async function downloadImage(url) {
  try {
    const response = await axios.get(url, { 
      responseType: 'arraybuffer',
      timeout: 10000
    });
    return Buffer.from(response.data);
  } catch (error) {
    console.error('[Download] Error downloading image:', error.message);
    return null;
  }
}

/**
 * Initialize WhatsApp client
 * @param {object} callbacks - Event callbacks
 * @returns {Promise<Client>} WhatsApp client
 */
async function initWhatsAppClient(callbacks = {}) {
  const { onQR, onReady, onDisconnected } = callbacks;

  const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--disable-gpu'
      ]
    }
  });

  client.on('qr', (qr) => {
    console.log('[WhatsApp] QR Code received');
    qrcode.generate(qr, { small: true });
    if (onQR) onQR(qr);
  });

  client.on('ready', () => {
    console.log('[WhatsApp] Client is ready!');
    if (onReady) onReady();
  });

  client.on('authenticated', () => {
    console.log('[WhatsApp] Client authenticated');
  });

  client.on('auth_failure', (msg) => {
    console.error('[WhatsApp] Authentication failure:', msg);
  });

  client.on('disconnected', (reason) => {
    console.log('[WhatsApp] Client disconnected:', reason);
    if (onDisconnected) onDisconnected(reason);
  });

  await client.initialize();
  return client;
}

/**
 * Check a single phone number for WhatsApp profile photo
 * @param {Client} client - WhatsApp client
 * @param {string} rawNumber - Phone number to check
 * @param {object} options - Options
 * @returns {object} Result object
 */
async function checkSingleNumber(client, rawNumber, options = {}) {
  const {
    numberAttempts = 3,
    numberTimeoutMs = 8000,
    photoAttempts = 4,
    photoTimeoutMs = 6000,
    photoDelayMs = 400,
    photoBackoff = 1.5,
    numberDelayMs = 400
  } = options;

  const numeroNormalizado = normalizeNumber(rawNumber);

  // Validate number format
  if (!numeroNormalizado || numeroNormalizado.length < 10) {
    return { 
      numero: rawNumber, 
      numeroNormalizado, 
      existe: false, 
      fotoUrl: null, 
      fotoArquivo: null, 
      chatLink: null, 
      erro: 'numero_invalido' 
    };
  }

  const waId = numeroNormalizado + '@c.us';
  let numberId = null;

  // Try to get number ID with retries
  for (let attempt = 0; attempt < numberAttempts; attempt++) {
    try {
      numberId = await withTimeout(
        client.getNumberId(waId), 
        numberTimeoutMs, 
        'timeout_getNumberId'
      );
      
      if (numberId) break;
      
    } catch (error) {
      console.error(`[Check] Error getting number ID (attempt ${attempt + 1}):`, error.message);
      
      if (attempt === numberAttempts - 1) {
        return { 
          numero: rawNumber, 
          numeroNormalizado, 
          existe: false, 
          fotoUrl: null, 
          fotoArquivo: null, 
          chatLink: null, 
          erro: error.message || 'erro_getNumberId' 
        };
      }
      
      await sleep(numberDelayMs * (attempt + 1));
    }
  }

  // Number doesn't exist on WhatsApp
  if (!numberId) {
    return { 
      numero: rawNumber, 
      numeroNormalizado, 
      existe: false, 
      fotoUrl: null, 
      fotoArquivo: null, 
      chatLink: null, 
      erro: 'nao_existe' 
    };
  }

  // Number exists, try to get profile photo
  let fotoUrl = null;
  const candidates = [numberId._serialized, waId];

  for (let attempt = 0; attempt < photoAttempts; attempt++) {
    for (const candidate of candidates) {
      try {
        fotoUrl = await withTimeout(
          client.getProfilePicUrl(candidate), 
          photoTimeoutMs, 
          'timeout_getProfilePicUrl'
        );
        
        if (fotoUrl) break;
        
      } catch (error) {
        // Silently continue to next attempt
      }
    }

    if (fotoUrl) break;

    // Exponential backoff
    const delay = photoDelayMs * Math.pow(photoBackoff, attempt);
    await sleep(delay);
  }

  const chatLink = `https://wa.me/${numeroNormalizado}`;

  return {
    numero: rawNumber,
    numeroNormalizado,
    existe: true,
    fotoUrl: fotoUrl || null,
    fotoArquivo: null,
    chatLink,
    erro: null
  };
}

/**
 * Check multiple phone numbers
 * @param {Client} client - WhatsApp client
 * @param {array} numbers - Array of phone numbers
 * @param {array} cpfs - Array of CPFs (optional)
 * @param {object} options - Options
 * @returns {array} Array of results
 */
async function checkNumbers(client, numbers, cpfs = [], options = {}) {
  const {
    shouldStop = () => false,
    onProgress = null,
    deduplicate = true,
    delayBetweenNumbers = 500
  } = options;

  // Deduplicate numbers if requested
  const uniqueNumbers = deduplicate 
    ? [...new Set(numbers.map(normalizeNumber))]
    : numbers;

  console.log(`[Check] Processing ${uniqueNumbers.length} numbers`);

  const results = [];

  for (let i = 0; i < uniqueNumbers.length; i++) {
    // Check if stop was requested
    if (shouldStop()) {
      console.log('[Check] Stop requested, aborting...');
      break;
    }

    const number = uniqueNumbers[i];
    console.log(`[Check] Processing ${i + 1}/${uniqueNumbers.length}: ${number}`);

    try {
      const result = await checkSingleNumber(client, number, options);
      results.push(result);

      // Call progress callback
      if (onProgress) {
        onProgress(result);
      }

      // Delay between numbers to avoid rate limiting
      if (i < uniqueNumbers.length - 1) {
        await sleep(delayBetweenNumbers);
      }

    } catch (error) {
      console.error(`[Check] Error processing ${number}:`, error);
      
      const errorResult = {
        numero: number,
        numeroNormalizado: normalizeNumber(number),
        existe: false,
        fotoUrl: null,
        fotoArquivo: null,
        chatLink: null,
        erro: error.message || 'erro_desconhecido'
      };
      
      results.push(errorResult);
      
      if (onProgress) {
        onProgress(errorResult);
      }
    }
  }

  console.log(`[Check] Completed. Processed ${results.length} numbers`);
  return results;
}

/**
 * Save results to JSON file
 * @param {array} results - Results array
 * @param {string} outputPath - Output file path
 */
function saveResults(results, outputPath) {
  try {
    const dir = path.dirname(outputPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    
    fs.writeFileSync(outputPath, JSON.stringify(results, null, 2), 'utf-8');
    console.log(`[Save] Results saved to ${outputPath}`);
  } catch (error) {
    console.error('[Save] Error saving results:', error);
    throw error;
  }
}

module.exports = {
  initWhatsAppClient,
  checkSingleNumber,
  checkNumbers,
  loadNumbersFromCSV,
  parseNumbers,
  normalizeNumber,
  downloadImage,
  saveResults
};
