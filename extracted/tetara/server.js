const express = require('express');
const path = require('path');
const { initWhatsAppClient, checkNumbers } = require('./bot-core');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Rate limiting for API endpoints
const requestCounts = new Map();
const RATE_LIMIT_WINDOW = 60000; // 1 minute
const MAX_REQUESTS = 10;

function rateLimit(req, res, next) {
  const ip = req.ip || req.connection.remoteAddress;
  const now = Date.now();
  
  if (!requestCounts.has(ip)) {
    requestCounts.set(ip, []);
  }
  
  const requests = requestCounts.get(ip).filter(time => now - time < RATE_LIMIT_WINDOW);
  
  if (requests.length >= MAX_REQUESTS) {
    return res.status(429).json({ 
      success: false, 
      message: 'Muitas requisições. Tente novamente em alguns instantes.' 
    });
  }
  
  requests.push(now);
  requestCounts.set(ip, requests);
  next();
}

// Clean up old rate limit entries periodically
setInterval(() => {
  const now = Date.now();
  for (const [ip, times] of requestCounts.entries()) {
    const validTimes = times.filter(time => now - time < RATE_LIMIT_WINDOW);
    if (validTimes.length === 0) {
      requestCounts.delete(ip);
    } else {
      requestCounts.set(ip, validTimes);
    }
  }
}, RATE_LIMIT_WINDOW);

/**
 * Application state
 */
const state = {
  whatsappReady: false,
  running: false,
  stopRequested: false,
  lastResults: [],
  currentProgress: {
    processed: 0,
    withPhoto: 0,
    withoutPhoto: 0,
    total: 0
  }
};

/**
 * SSE clients management
 */
const sseClients = [];

function sendEvent(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  sseClients.forEach(client => {
    try {
      client.write(payload);
    } catch (error) {
      console.error('[SSE] Error sending event:', error.message);
    }
  });
}

function broadcastStatus() {
  const status = state.running ? 'running' : state.whatsappReady ? 'ready' : 'waiting_qr';
  sendEvent('status', { status });
}

/**
 * Initialize WhatsApp client
 */
let client = null;

async function setupWhatsApp() {
  try {
    console.log('[WhatsApp] Initializing client...');
    
    client = await initWhatsAppClient({
      onQR: (qr) => {
        console.log('[WhatsApp] QR Code generated');
        sendEvent('qr', { qr });
      },
      onReady: () => {
        console.log('[WhatsApp] Client ready!');
        state.whatsappReady = true;
        broadcastStatus();
      },
      onDisconnected: () => {
        console.log('[WhatsApp] Client disconnected');
        state.whatsappReady = false;
        broadcastStatus();
      }
    });
  } catch (error) {
    console.error('[WhatsApp] Initialization error:', error);
  }
}

// Initialize WhatsApp on startup
setupWhatsApp();

/**
 * API Routes
 */

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    status: 'healthy',
    whatsappReady: state.whatsappReady,
    running: state.running,
    uptime: process.uptime(),
    memory: process.memoryUsage()
  });
});

// SSE endpoint for real-time updates
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  sseClients.push(res);
  console.log(`[SSE] Client connected. Total clients: ${sseClients.length}`);

  // Send initial status
  broadcastStatus();
  
  if (state.running) {
    sendEvent('progress', state.currentProgress);
  }

  req.on('close', () => {
    const index = sseClients.indexOf(res);
    if (index !== -1) {
      sseClients.splice(index, 1);
    }
    console.log(`[SSE] Client disconnected. Total clients: ${sseClients.length}`);
  });
});

// Get current state
app.get('/api/state', (req, res) => {
  res.json({
    success: true,
    whatsappReady: state.whatsappReady,
    running: state.running,
    progress: state.currentProgress,
    resultsCount: state.lastResults.length
  });
});

// Get results
app.get('/api/results', (req, res) => {
  res.json({
    success: true,
    results: state.lastResults,
    total: state.lastResults.length
  });
});

// Download results
app.get('/api/download/:format', (req, res) => {
  const { format } = req.params;
  
  if (state.lastResults.length === 0) {
    return res.status(404).json({ 
      success: false, 
      message: 'Nenhum resultado disponível para download.' 
    });
  }

  try {
    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', 'attachment; filename="resultados.json"');
      res.send(JSON.stringify(state.lastResults, null, 2));
    } else if (format === 'csv') {
      const csv = ['Numero,Normalizado,Existe,Foto,Erro'].concat(
        state.lastResults.map(r => 
          `${r.numero},${r.numeroNormalizado},${r.existe ? 'Sim' : 'Não'},${r.fotoUrl ? 'Sim' : 'Não'},${r.erro || ''}`
        )
      ).join('\n');
      
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="resultados.csv"');
      res.send(csv);
    } else {
      res.status(400).json({ 
        success: false, 
        message: 'Formato inválido. Use "json" ou "csv".' 
      });
    }
  } catch (error) {
    console.error('[Download] Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Erro ao gerar arquivo de download.' 
    });
  }
});

// Start verification
app.post('/api/start', rateLimit, async (req, res) => {
  try {
    // Validate WhatsApp connection
    if (!state.whatsappReady) {
      return res.status(400).json({ 
        success: false, 
        message: 'Aguardando leitura do QR e conexão do WhatsApp.' 
      });
    }

    // Check if already running
    if (state.running) {
      return res.status(409).json({ 
        success: false, 
        message: 'Já existe uma execução em andamento.' 
      });
    }

    // Parse input numbers
    const { numeros, cpfs, options = {} } = req.body;
    
    if (!numeros) {
      return res.status(400).json({ 
        success: false, 
        message: 'Nenhum número enviado.' 
      });
    }

    // Parse numbers from various formats
    let numbers = [];
    if (typeof numeros === 'string') {
      numbers = numeros.split(/[\n;,]+/).map(n => n.trim()).filter(Boolean);
    } else if (Array.isArray(numeros)) {
      numbers = numeros.map(n => String(n).trim()).filter(Boolean);
    }

    if (numbers.length === 0) {
      return res.status(400).json({ 
        success: false, 
        message: 'Nenhum número válido encontrado.' 
      });
    }

    console.log(`[Start] Processing ${numbers.length} numbers`);

    // Reset state
    state.running = true;
    state.stopRequested = false;
    state.lastResults = [];
    state.currentProgress = {
      processed: 0,
      withPhoto: 0,
      withoutPhoto: 0,
      total: numbers.length
    };

    broadcastStatus();
    sendEvent('progress', state.currentProgress);

    // Send immediate response
    res.json({ 
      success: true, 
      message: 'Verificação iniciada', 
      total: numbers.length 
    });

    // Process numbers asynchronously
    try {
      const results = await checkNumbers(
        client,
        numbers,
        cpfs || [],
        {
          ...options,
          shouldStop: () => state.stopRequested,
          deduplicate: false,
          onProgress: (result) => {
            state.lastResults.push(result);
            state.currentProgress.processed++;
            
            if (result.fotoUrl) {
              state.currentProgress.withPhoto++;
            } else {
              state.currentProgress.withoutPhoto++;
            }

            sendEvent('result', result);
            sendEvent('progress', state.currentProgress);
          }
        }
      );

      console.log(`[Complete] Processed ${results.length} numbers`);
      
      state.running = false;
      broadcastStatus();
      
      sendEvent('complete', {
        total: results.length,
        withPhoto: state.currentProgress.withPhoto,
        withoutPhoto: state.currentProgress.withoutPhoto
      });

    } catch (error) {
      console.error('[Processing] Error:', error);
      state.running = false;
      broadcastStatus();
      
      sendEvent('error', { 
        message: 'Erro durante o processamento: ' + error.message 
      });
    }

  } catch (error) {
    console.error('[Start] Error:', error);
    state.running = false;
    
    res.status(500).json({ 
      success: false, 
      message: 'Erro ao iniciar verificação: ' + error.message 
    });
  }
});

// Stop verification
app.post('/api/stop', (req, res) => {
  if (!state.running) {
    return res.status(400).json({ 
      success: false, 
      message: 'Nenhuma execução em andamento.' 
    });
  }

  console.log('[Stop] Stopping verification...');
  state.stopRequested = true;
  
  res.json({ 
    success: true, 
    message: 'Solicitação de parada enviada.' 
  });
});

// Clear results
app.post('/api/clear', (req, res) => {
  state.lastResults = [];
  state.currentProgress = {
    processed: 0,
    withPhoto: 0,
    withoutPhoto: 0,
    total: 0
  };

  res.json({ 
    success: true, 
    message: 'Resultados limpos.' 
  });
});

/**
 * Error handling
 */
app.use((err, req, res, next) => {
  console.error('[Error]', err);
  res.status(500).json({ 
    success: false, 
    message: 'Erro interno do servidor.' 
  });
});

/**
 * Start server
 */
const server = app.listen(PORT, () => {
  console.log(`\n🚀 Server running on http://localhost:${PORT}`);
  console.log(`📱 WhatsApp bot initializing...\n`);
});

/**
 * Graceful shutdown
 */
process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

function gracefulShutdown() {
  console.log('\n[Shutdown] Gracefully shutting down...');
  
  server.close(() => {
    console.log('[Shutdown] HTTP server closed');
    
    if (client) {
      client.destroy().then(() => {
        console.log('[Shutdown] WhatsApp client destroyed');
        process.exit(0);
      }).catch((error) => {
        console.error('[Shutdown] Error destroying client:', error);
        process.exit(1);
      });
    } else {
      process.exit(0);
    }
  });

  // Force shutdown after 10 seconds
  setTimeout(() => {
    console.error('[Shutdown] Forcing shutdown...');
    process.exit(1);
  }, 10000);
}
