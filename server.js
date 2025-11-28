const path = require('path');
const axios = require('axios');
const express = require('express');
const { Client, LocalAuth } = require('whatsapp-web.js');
const { parseNumbers, runBatch, saveOutputs, normalizeNumber } = require('./bot-core');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const sseClients = new Set();
let state = {
  whatsappReady: false,
  running: false,
  lastRunAt: null,
  lastResults: [],
  stopRequested: false
};

function sendEvent(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  sseClients.forEach(res => res.write(payload));
}

app.get('/api/events', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  sseClients.add(res);
  res.write('retry: 2000\n\n');
  sendEvent('status', { status: state.running ? 'running' : state.whatsappReady ? 'ready' : 'waiting_qr' });

  req.on('close', () => {
    sseClients.delete(res);
  });
});

app.get('/api/status', (req, res) => {
  res.json({
    running: state.running,
    whatsappReady: state.whatsappReady,
    lastRunAt: state.lastRunAt,
    totalLastResults: state.lastResults.length
  });
});

app.get('/api/results', (req, res) => {
  res.json(state.lastResults);
});

app.post('/api/start', async (req, res) => {
  if (!state.whatsappReady) {
    return res.status(400).json({ message: 'Aguardando leitura do QR e conexao do WhatsApp.' });
  }
  if (state.running) {
    return res.status(409).json({ message: 'Ja existe uma execucao em andamento.' });
  }

  // Aceita string com quebras de linha ou ponto e virgula, ou um array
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
  if (!numbers.length) {
    return res.status(400).json({ message: 'Nenhum numero enviado.' });
  }

  const cpfsRaw = parseList(req.body.cpfs || req.body.cpf || '');
  const cpfsNormalized = cpfsRaw.map(normalizeNumber);
  console.log('[start] recebidos', { numeros: numbers.length, cpfs: cpfsNormalized.length });

  const options = {
    photosDir: req.body.photosDir || path.join(__dirname, 'fotos'),
    downloadPhotos: req.body.downloadPhotos !== false,
    delayMs: Number(req.body.delayMs || 300),
    timeoutMs: Number(req.body.timeoutMs || 10000)
  };

  state.stopRequested = false;
  state.running = true;
  sendEvent('status', { status: 'running', total: numbers.length });
  res.json({ status: 'started', total: numbers.length, options });

  try {
    const { results, stopped, totalPlanned } = await runBatch(
      client,
      numbers,
      { ...options, shouldStop: () => state.stopRequested, deduplicate: false },
      payload => {
        if (payload.type === 'progress') {
          sendEvent('progress', payload);
        }
        if (payload.type === 'result') {
          sendEvent('result', payload);
        }
      }
    );

    // Enriquecer com CPF e mae (API externa) apenas quando ha WhatsApp ativo E foto
    async function fetchCpfData(cpf) {
      if (!cpf) return { mae: null, nome: null };
      try {
        const response = await axios.post(
          'https://gallery-hello-msie-oils.trycloudflare.com/api/search',
          { cpfs: cpf, timeout: 30, idle_wait: 5, max_messages: 5 },
          { timeout: 30000 }
        );
        const first = response.data?.results?.[0];
        return { mae: first?.mae || null, nome: first?.nome || null, raw: first };
      } catch (err) {
        return { mae: null, nome: null, erro: err.message || String(err) };
      }
    }

    if (cpfsNormalized.length) {
      const cacheCpf = new Map(); // evita consultas repetidas para o mesmo CPF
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
        const data = await getCpfEnriched(cpf);
        results[i].mae = data.mae;
        results[i].nome = data.nome;
        if (data.erro) {
          results[i].erroCpf = data.erro;
        }
        sendEvent('result', { type: 'result', index: i, result: results[i], total: results.length });
      }
    }

    state.lastResults = results;
    state.lastRunAt = new Date().toISOString();
    await saveOutputs(results, { outputJson: path.join(__dirname, 'resultado.json'), outputCsv: path.join(__dirname, 'resultado.csv') });

    const ok = results.filter(r => r.existe).length;
    if (stopped) {
      sendEvent('stopped', { processed: results.length, planned: totalPlanned });
    } else {
      sendEvent('done', { total: results.length, ok });
    }
  } catch (err) {
    sendEvent('error', { message: err.message || String(err) });
  } finally {
    state.running = false;
    state.stopRequested = false;
    sendEvent('status', { status: 'ready' });
  }
});

app.post('/api/stop', (req, res) => {
  if (!state.running) {
    return res.status(400).json({ message: 'Nenhum processo em andamento.' });
  }
  state.stopRequested = true;
  sendEvent('status', { status: 'stopping' });
  res.json({ status: 'stopping' });
});

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: path.join(__dirname, '.wwebjs_auth') }),
  puppeteer: { headless: true }
});

client.on('qr', qr => sendEvent('qr', { qr }));
client.on('ready', () => {
  state.whatsappReady = true;
  sendEvent('status', { status: state.running ? 'running' : 'ready' });
});
client.on('auth_failure', msg => sendEvent('error', { message: `Falha de autenticacao: ${msg}` }));
client.on('disconnected', reason => sendEvent('error', { message: `Cliente desconectado: ${reason}` }));

client.initialize().catch(err => {
  sendEvent('error', { message: err.message || String(err) });
});

app.listen(PORT, () => {
  console.log(`Interface web ativa em http://localhost:${PORT}`);
});
