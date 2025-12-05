const fs = require('fs');
const path = require('path');
const axios = require('axios');

// Global cache for profile data
const profileCache = new Map();
const CACHE_TTL = 3600000; // 1 hour in milliseconds

function normalizeNumber(n) {
  return (n || '').replace(/\D+/g, '');
}

function parseNumbers(input) {
  if (!input) return [];
  const lines = Array.isArray(input) ? input : String(input).split(/\r?\n/);
  return lines
    .flatMap(line => String(line).split(/[;,]/))
    .map(value => String(value).trim())
    .filter(Boolean);
}

function loadNumbersFromCsv(csvPath) {
  if (!fs.existsSync(csvPath)) {
    throw new Error(`Arquivo CSV nao encontrado em ${csvPath}`);
  }
  return parseNumbers(fs.readFileSync(csvPath, 'utf8'));
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function withTimeout(promise, ms, label) {
  if (!ms) return promise;
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(label || 'timeout')), ms)
    )
  ]);
}

async function downloadPhoto(url, filename) {
  try {
    const response = await axios.get(url, { 
      responseType: 'arraybuffer',
      timeout: 15000,
      maxContentLength: 10 * 1024 * 1024 // 10MB max
    });
    await fs.promises.mkdir(path.dirname(filename), { recursive: true });
    await fs.promises.writeFile(filename, response.data);
  } catch (err) {
    console.error(`Error downloading photo from ${url}:`, err.message);
    throw err;
  }
}

async function fetchProfile(client, rawNumber, options = {}) {
  const numeroNormalizado = normalizeNumber(rawNumber);
  const photosDir = options.photosDir || path.join(process.cwd(), 'fotos');
  const downloadPhotos = options.downloadPhotos !== false;
  const baseTimeoutMs = Number(options.timeoutMs || 10000);
  const photoTimeoutMs = Math.max(baseTimeoutMs, 12000);
  const numberTimeoutMs = baseTimeoutMs;
  const photoAttempts = 6;
  const photoDelayMs = 300;
  const photoBackoff = 1.8;
  const numberAttempts = 3;
  const numberDelayMs = 300;

  if (!numeroNormalizado) {
    return { numero: rawNumber, numeroNormalizado, existe: false, fotoUrl: null, fotoArquivo: null, chatLink: null, erro: 'numero invalido' };
  }

  // Check cache first
  const cacheKey = numeroNormalizado;
  const cached = profileCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp) < CACHE_TTL) {
    console.log(`Cache hit for ${numeroNormalizado}`);
    return { ...cached.data, numero: rawNumber };
  }

  const waId = `${numeroNormalizado}@c.us`;
  let numberId = null;
  for (let t = 0; t < numberAttempts; t += 1) {
    try {
      numberId = await withTimeout(client.getNumberId(waId), numberTimeoutMs, 'timeout_getNumberId');
      if (numberId) break;
    } catch (err) {
      if (t === numberAttempts - 1) {
        return { numero: rawNumber, numeroNormalizado, existe: false, fotoUrl: null, fotoArquivo: null, chatLink: null, erro: err.message || 'erro_getNumberId' };
      }
    }
    await sleep(numberDelayMs);
  }

  if (!numberId) {
    return { numero: rawNumber, numeroNormalizado, existe: false, fotoUrl: null, fotoArquivo: null, chatLink: null, erro: 'nao_existe' };
  }

  const jid = numberId._serialized || waId;
  const candidateJids = [
    jid,
    `${numeroNormalizado}@c.us`,
    `${numeroNormalizado}@s.whatsapp.net`,
    `+${numeroNormalizado}@c.us`
  ];

  let fotoUrl = null;
  let erroFoto = null;

  for (let t = 0; t < photoAttempts; t += 1) {
    for (const cand of candidateJids) {
      try {
        fotoUrl = await withTimeout(client.getProfilePicUrl(cand), photoTimeoutMs, 'timeout_getProfilePicUrl');
      } catch (err) {
        erroFoto = err.message || 'erro_getProfilePicUrl';
      }

      if (!fotoUrl) {
        try {
          const contact = await withTimeout(client.getContactById(cand), photoTimeoutMs, 'timeout_getContact');
          if (contact) {
            fotoUrl = await withTimeout(contact.getProfilePicUrl(), photoTimeoutMs, 'timeout_getProfilePicUrl_contact');
          }
        } catch (err) {
          if (!erroFoto) erroFoto = err.message || 'erro_getProfilePicUrl_contact';
        }
      }

      if (fotoUrl) break;
    }
    if (fotoUrl) break;
    await sleep(photoDelayMs * Math.pow(photoBackoff, t));
  }

  let fotoArquivo = null;
  if (fotoUrl && downloadPhotos) {
    try {
      fotoArquivo = path.join(photosDir, `${numeroNormalizado}.jpg`);
      await downloadPhoto(fotoUrl, fotoArquivo);
    } catch (err) {
      erroFoto = err.message || String(err);
    }
  }

  const chatLink = `https://wa.me/${numeroNormalizado}`;
  const result = { numero: rawNumber, numeroNormalizado, existe: true, fotoUrl, fotoArquivo, chatLink, erroFoto: fotoUrl ? null : erroFoto };
  
  // Cache the result
  profileCache.set(cacheKey, {
    data: result,
    timestamp: Date.now()
  });
  
  return result;
}

async function fetchWithTimeout(fn, timeoutMs) {
  if (!timeoutMs) return fn();
  return Promise.race([
    fn(),
    new Promise(resolve => setTimeout(() => resolve({ erro: 'timeout' }), timeoutMs))
  ]);
}

async function runBatch(client, numbers, options = {}, onProgress = () => {}) {
  const deduplicate = options.deduplicate !== false;
  const unique = [];
  if (deduplicate) {
    const seen = new Set();
    for (const raw of numbers) {
      const normalized = normalizeNumber(raw);
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        unique.push(raw);
      }
    }
  } else {
    unique.push(...numbers);
  }

  const delayMs = Number(options.delayMs || 0);
  const timeoutMs = Number(options.timeoutMs || 8000);
  const shouldStop = typeof options.shouldStop === 'function' ? options.shouldStop : () => false;
  const results = [];
  let stopped = false;

  console.log(`Starting batch processing for ${unique.length} numbers`);

  for (let i = 0; i < unique.length; i += 1) {
    const numero = unique[i];
    const numeroNormalizado = normalizeNumber(numero);
    const startedAt = Date.now();
    onProgress({ type: 'progress', index: i, total: unique.length, numero });

    if (shouldStop()) {
      console.log(`Batch processing stopped at index ${i}`);
      stopped = true;
      onProgress({ type: 'stopped', index: i, total: unique.length });
      break;
    }

    try {
      const rawResult = await fetchProfile(client, numero, options);
      const result = {
        numero,
        numeroNormalizado,
        cpf: null,
        nome: null,
        mae: null,
        existe: false,
        fotoUrl: null,
        fotoArquivo: null,
        chatLink: null,
        ...rawResult,
        duracaoMs: Date.now() - startedAt
      };

      if (rawResult && rawResult.erro === 'timeout') {
        result.erro = 'timeout';
      }

      results.push(result);
      onProgress({ type: 'result', index: i, result, total: unique.length });
    } catch (err) {
      console.error(`Error processing ${numero}:`, err.message);
      results.push({
        numero,
        numeroNormalizado,
        cpf: null,
        nome: null,
        mae: null,
        existe: false,
        fotoUrl: null,
        fotoArquivo: null,
        chatLink: null,
        erro: err.message || 'erro_desconhecido',
        duracaoMs: Date.now() - startedAt
      });
    }

    if (delayMs > 0 && i < unique.length - 1) {
      await sleep(delayMs);
    }
  }

  console.log(`Batch processing completed. Processed ${results.length} numbers`);
  return { results, stopped, totalPlanned: unique.length };
}

async function saveOutputs(resultsArg, opts = {}) {
  const results = Array.isArray(resultsArg) ? resultsArg : resultsArg.results || [];
  const outputJson = opts.outputJson || path.join(process.cwd(), 'resultado.json');
  const outputCsv = opts.outputCsv || path.join(process.cwd(), 'resultado.csv');

  try {
    // Ensure directory exists
    await fs.promises.mkdir(path.dirname(outputJson), { recursive: true });
    await fs.promises.mkdir(path.dirname(outputCsv), { recursive: true });

    // Save JSON
    await fs.promises.writeFile(outputJson, JSON.stringify(results, null, 2), 'utf8');
    console.log(`Results saved to JSON: ${outputJson}`);

    // Save CSV
    const header = 'numero;numero_normalizado;cpf;nome;mae;existe;foto_url;foto_arquivo;chat_link;erro;duracao_ms';
    const lines = results.map(r => {
      const fields = [
        r.numero || '',
        r.numeroNormalizado || '',
        r.cpf || '',
        r.nome || '',
        r.mae || '',
        r.existe ? 'true' : 'false',
        r.fotoUrl || '',
        r.fotoArquivo || '',
        r.chatLink || '',
        r.erro || '',
        r.duracaoMs || ''
      ];
      return fields.map(f => `"${String(f).replace(/"/g, '""')}"`).join(';');
    });

    await fs.promises.writeFile(outputCsv, [header, ...lines].join('\n'), 'utf8');
    console.log(`Results saved to CSV: ${outputCsv}`);
  } catch (err) {
    console.error('Error saving outputs:', err);
    throw err;
  }
}

// Clear old cache entries periodically
setInterval(() => {
  const now = Date.now();
  let cleared = 0;
  for (const [key, value] of profileCache.entries()) {
    if (now - value.timestamp > CACHE_TTL) {
      profileCache.delete(key);
      cleared++;
    }
  }
  if (cleared > 0) {
    console.log(`Cleared ${cleared} expired cache entries`);
  }
}, CACHE_TTL);

module.exports = {
  normalizeNumber,
  parseNumbers,
  loadNumbersFromCsv,
  runBatch,
  fetchProfile,
  saveOutputs
};
