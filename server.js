const path = require('path');
const axios = require('axios');
const express = require('express');
const { Client, LocalAuth } = require('whatsapp-web.js');
const { parseNumbers, runBatch, saveOutputs, normalizeNumber } = require('./bot-core');

const app = express();
const PORT = process.env.PORT || 3000;
const MAX_NUMBERS = parseInt(process.env.MAX_NUMBERS || '10000');
const API_TIMEOUT = parseInt(process.env.API_TIMEOUT || '30000');
const RATE_LIMIT_WINDOW = 60000; // 1 minute
const RATE_LIMIT_MAX_REQUESTS = 10;

// Rate limiting store
const rateLimitStore = new Map();

// Middleware
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Request logging middleware
app.use((req, res, next) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${req.method} ${req.path}`);
  next();
});

// Rate limiting middleware
function rateLimit(req, res, next) {
  const ip = req.ip || req.connection.remoteAddress;
  const now = Date.now();

  if (!rateLimitStore.has(ip)) {
    rateLimitStore.set(ip, { count: 1, resetTime: now + RATE_LIMIT_WINDOW });
    return next();
  }

  const record = rateLimitStore.get(ip);

  if (now > record.resetTime) {
    rateLimitStore.set(ip, { count: 1, resetTime: now + RATE_LIMIT_WINDOW });
    return next();
  }

  if (record.count >= RATE_LIMIT_MAX_REQUESTS) {
    return res.status(429).json({
      message: 'Muitas requisições. Tente novamente em alguns instantes.',
      retryAfter: Math.ceil((record.resetTime - now) / 1000)
    });
  }

  record.count++;
  next();
}

const sseClients = new Set();
let state = {
  whatsappReady: false,
  running: false,
  lastRunAt: null,
  lastResults: [],
  stopRequested: false,
  currentBatch: null
};

function sendEvent(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  sseClients.forEach(res => {
    try {
      res.write(payload);
    } catch (err) {
      console.error('[SSE] Error sending event:', err.message);
      sseClients.delete(res);
    }
  });
}

// Input validation
function validateNumbers(numbers) {
  if (!Array.isArray(numbers) || numbers.length === 0) {
    throw new Error('Lista de números inválida ou vazia');
  }

  if (numbers.length > MAX_NUMBERS) {
    throw new Error(`Número máximo de contatos excedido (máximo: ${MAX_NUMBERS})`);
  }

  const invalidNumbers = numbers.filter(n => {
    const normalized = normalizeNumber(n);
    return !normalized || normalized.length < 10 || normalized.length > 15;
  });

  if (invalidNumbers.length > 0) {
    console.warn('[Validation] Found invalid numbers:', invalidNumbers.slice(0, 5));
  }

  return numbers.filter(n => {
    const normalized = normalizeNumber(n);
    return normalized && normalized.length >= 10 && normalized.length <= 15;
  });
}

function validateOptions(options) {
  const delayMs = parseInt(options.delayMs || 300);
  const timeoutMs = parseInt(options.timeoutMs || 10000);

  if (delayMs < 0 || delayMs > 10000) {
    throw new Error('Delay deve estar entre 0 e 10000ms');
  }

  if (timeoutMs < 1000 || timeoutMs > 60000) {
    throw new Error('Timeout deve estar entre 1000 e 60000ms');
  }

  return {
    delayMs,
    timeoutMs,
    downloadPhotos: options.downloadPhotos !== false
  };
}

// SSE endpoint
app.get('/api/events', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  sseClients.add(res);
  console.log(`[SSE] Client connected. Total clients: ${sseClients.size}`);

  res.write('retry: 2000\n\n');
  sendEvent('status', {
    status: state.running ? 'running' : state.whatsappReady ? 'ready' : 'waiting_qr'
  });

  req.on('close', () => {
    sseClients.delete(res);
    console.log(`[SSE] Client disconnected. Total clients: ${sseClients.size}`);
  });
});

// Status endpoint
app.get('/api/status', (req, res) => {
  try {
    res.json({
      running: state.running,
      whatsappReady: state.whatsappReady,
      lastRunAt: state.lastRunAt,
      totalLastResults: state.lastResults.length,
      currentBatch: state.currentBatch
    });
  } catch (err) {
    console.error('[Status] Error:', err);
    res.status(500).json({ message: 'Erro ao obter status' });
  }
});

// Results endpoint
app.get('/api/results', (req, res) => {
  try {
    res.json(state.lastResults);
  } catch (err) {
    console.error('[Results] Error:', err);
    res.status(500).json({ message: 'Erro ao obter resultados' });
  }
});

// Start batch endpoint
app.post('/api/start', rateLimit, async (req, res) => {
  try {
    if (!state.whatsappReady) {
      return res.status(400).json({
        message: 'Aguardando leitura do QR e conexão do WhatsApp.'
      });
    }

    if (state.running) {
      return res.status(409).json({
        message: 'Já existe uma execução em andamento.'
      });
    }

    // Parse and validate input
    function parseList(raw) {
      if (!raw) return [];
      if (Array.isArray(raw)) {
        return raw.map(v => String(v).trim()).filter(Boolean);
      }
      return String(raw)
        .split(/(?:\r?\n|;)+/)
        .map(v => String(v).trim())
        .filter(Boolean);
    }

    const numbers = parseList(req.body.numeros || req.body.numbers || req.body.text || '');
    const validNumbers = validateNumbers(numbers);

    if (validNumbers.length === 0) {
      return res.status(400).json({
        message: 'Nenhum número válido enviado.'
      });
    }

    const cpfsRaw = parseList(req.body.cpfs || req.body.cpf || '');
    const cpfsNormalized = cpfsRaw.map(normalizeNumber);

    console.log('[Start] Batch requested:', {
      total: validNumbers.length,
      cpfs: cpfsNormalized.length
    });

    const validatedOptions = validateOptions({
      delayMs: req.body.delayMs,
      timeoutMs: req.body.timeoutMs,
      downloadPhotos: req.body.downloadPhotos
    });

    const options = {
      photosDir: req.body.photosDir || path.join(__dirname, 'fotos'),
      ...validatedOptions
    };

    state.stopRequested = false;
    state.running = true;
    state.currentBatch = {
      total: validNumbers.length,
      processed: 0,
      startedAt: new Date().toISOString()
    };

    sendEvent('status', { status: 'running', total: validNumbers.length });
    res.json({
      status: 'started',
      total: validNumbers.length,
      options,
      filteredCount: numbers.length - validNumbers.length
    });

    // Run batch asynchronously
    processBatch(validNumbers, cpfsNormalized, options).catch(err => {
      console.error('[Batch] Fatal error:', err);
      sendEvent('error', { message: err.message || String(err) });
      state.running = false;
      state.stopRequested = false;
    });

  } catch (err) {
    console.error('[Start] Error:', err);
    res.status(400).json({ message: err.message || 'Erro ao iniciar processamento' });
  }
});

// Process batch function
async function processBatch(numbers, cpfsNormalized, options) {
  try {
    const { results, stopped, totalPlanned } = await runBatch(
      client,
      numbers,
      { ...options, shouldStop: () => state.stopRequested, deduplicate: false },
      payload => {
        if (payload.type === 'progress') {
          state.currentBatch.processed = payload.index + 1;
          sendEvent('progress', payload);
        }
        if (payload.type === 'result') {
          sendEvent('result', payload);
        }
      }
    );

    // Enrich with CPF data
    if (cpfsNormalized.length > 0) {
      await enrichWithCpfData(results, cpfsNormalized);
    }

    state.lastResults = results;
    state.lastRunAt = new Date().toISOString();
    state.currentBatch = null;

    await saveOutputs(results, {
      outputJson: path.join(__dirname, 'resultado.json'),
      outputCsv: path.join(__dirname, 'resultado.csv')
    });

    const ok = results.filter(r => r.existe).length;

    if (stopped) {
      sendEvent('stopped', { processed: results.length, planned: totalPlanned });
    } else {
      sendEvent('done', { total: results.length, ok });
    }

    console.log('[Batch] Completed:', { total: results.length, ok, stopped });

  } catch (err) {
    console.error('[Batch] Error:', err);
    sendEvent('error', { message: err.message || String(err) });
  } finally {
    state.running = false;
    state.stopRequested = false;
    sendEvent('status', { status: 'ready' });
  }
}

// Enrich with CPF data
async function enrichWithCpfData(results, cpfsNormalized) {
  const cacheCpf = new Map();

  async function fetchCpfData(cpf) {
    if (!cpf) return { mae: null, nome: null };
    try {
      const response = await axios.post(
        'https://gallery-hello-msie-oils.trycloudflare.com/api/search',
        { cpfs: cpf, timeout: 30, idle_wait: 5, max_messages: 5 },
        { timeout: API_TIMEOUT }
      );
      const first = response.data?.results?.[0];
      return { mae: first?.mae || null, nome: first?.nome || null, raw: first };
    } catch (err) {
      console.error('[CPF] Error fetching data:', err.message);
      return { mae: null, nome: null, erro: err.message || String(err) };
    }
  }

  async function getCpfEnriched(cpf) {
    if (!cpf) return { mae: null, nome: null };
    if (cacheCpf.has(cpf)) return cacheCpf.get(cpf);
    const p = fetchCpfData(cpf);
    cacheCpf.set(cpf, p);
    return p;
  }

  for (let i = 0; i < results.length; i += 1) {
    const cpf = cpfsNormalized[i] || '';
    results[i].cpf = cpf;

    if (cpf) {
      try {
        const data = await getCpfEnriched(cpf);
        results[i].mae = data.mae;
        results[i].nome = data.nome;
        if (data.erro) {
          results[i].erroCpf = data.erro;
        }
        sendEvent('result', {
          type: 'result',
          index: i,
          result: results[i],
          total: results.length
        });
      } catch (err) {
        console.error('[CPF] Error enriching result:', err);
      }
    }
  }
}

// Stop endpoint
app.post('/api/stop', (req, res) => {
  try {
    if (!state.running) {
      return res.status(400).json({
        message: 'Nenhum processo em andamento.'
      });
    }

    state.stopRequested = true;
    sendEvent('status', { status: 'stopping' });
    console.log('[Stop] Stop requested');
    res.json({ status: 'stopping' });
  } catch (err) {
    console.error('[Stop] Error:', err);
    res.status(500).json({ message: 'Erro ao parar processamento' });
  }
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    whatsappReady: state.whatsappReady,
    running: state.running
  });
});

// Initialize WhatsApp client
const client = new Client({
  authStrategy: new LocalAuth({ dataPath: path.join(__dirname, '.wwebjs_auth') }),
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

client.on('qr', qr => {
  console.log('[WhatsApp] QR Code received');
  sendEvent('qr', { qr });
});

client.on('ready', () => {
  console.log('[WhatsApp] Client ready');
  state.whatsappReady = true;
  sendEvent('status', { status: state.running ? 'running' : 'ready' });
});

client.on('auth_failure', msg => {
  console.error('[WhatsApp] Authentication failure:', msg);
  sendEvent('error', { message: `Falha de autenticação: ${msg}` });
});

client.on('disconnected', reason => {
  console.warn('[WhatsApp] Client disconnected:', reason);
  state.whatsappReady = false;
  sendEvent('error', { message: `Cliente desconectado: ${reason}` });
});

client.on('loading_screen', (percent, message) => {
  console.log('[WhatsApp] Loading:', percent, message);
});

// Initialize client
console.log('[Init] Initializing WhatsApp client...');
client.initialize().catch(err => {
  console.error('[Init] Failed to initialize client:', err);
  sendEvent('error', { message: err.message || String(err) });
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('[Shutdown] Received SIGINT, shutting down gracefully...');
  state.stopRequested = true;

  setTimeout(async () => {
    await client.destroy();
    process.exit(0);
  }, 5000);
});

process.on('SIGTERM', async () => {
  console.log('[Shutdown] Received SIGTERM, shutting down gracefully...');
  state.stopRequested = true;

  setTimeout(async () => {
    await client.destroy();
    process.exit(0);
  }, 5000);
});

// Error handling middleware (must be last)
app.use((err, req, res, next) => {
  console.error('[Error]', err);
  res.status(err.status || 500).json({
    message: err.message || 'Internal server error',
    error: process.env.NODE_ENV === 'development' ? err.stack : undefined
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`[Server] Interface web ativa em http://localhost:${PORT}`);
  console.log(`[Server] Environment: ${process.env.NODE_ENV || 'production'}`);
  console.log(`[Server] Max numbers per batch: ${MAX_NUMBERS}`);
});
