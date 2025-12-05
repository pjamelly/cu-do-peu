const fs = require('fs');
const path = require('path');
const axios = require('axios');

/**
 * Normalize phone number by removing all non-digit characters
 */
function normalizeNumber(n) {
  return (n || '').replace(/\D+/g, '');
}

/**
 * Parse numbers from various input formats
 */
function parseNumbers(input) {
  if (!input) return [];
  const lines = Array.isArray(input) ? input : String(input).split(/\r?\n/);
  return lines
    .flatMap(line => String(line).split(/[;,]/))
    .map(value => String(value).trim())
    .filter(Boolean);
}

/**
 * Load numbers from CSV file
 */
function loadNumbersFromCsv(csvPath) {
  if (!fs.existsSync(csvPath)) {
    throw new Error(`Arquivo CSV não encontrado em ${csvPath}`);
  }
  return parseNumbers(fs.readFileSync(csvPath, 'utf8'));
}

/**
 * Sleep for specified milliseconds
 */
async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Execute promise with timeout
 */
async function withTimeout(promise, ms, label = 'timeout') {
  if (!ms) return promise;
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(label)), ms)
    )
  ]);
}

/**
 * Download photo from URL with retry logic
 */
async function downloadPhoto(url, filename, retries = 3) {
  let lastError;

  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 15000,
        maxRedirects: 5
      });

      await fs.promises.mkdir(path.dirname(filename), { recursive: true });
      await fs.promises.writeFile(filename, response.data);
      return true;
    } catch (err) {
      lastError = err;
      console.warn(`[Download] Attempt ${attempt + 1}/${retries} failed:`, err.message);

      if (attempt < retries - 1) {
        await sleep(1000 * (attempt + 1)); // Exponential backoff
      }
    }
  }

  throw lastError || new Error('Failed to download photo');
}

/**
 * Fetch WhatsApp profile with improved retry logic and error handling
 */
async function fetchProfile(client, rawNumber, options = {}) {
  const numeroNormalizado = normalizeNumber(rawNumber);
  const photosDir = options.photosDir || path.join(process.cwd(), 'fotos');
  const downloadPhotos = options.downloadPhotos !== false;
  const baseTimeoutMs = Number(options.timeoutMs || 10000);
  const photoTimeoutMs = Math.max(baseTimeoutMs, 12000);
  const numberTimeoutMs = baseTimeoutMs;

  // Retry configuration
  const photoAttempts = 4;
  const photoDelayMs = 500;
  const photoBackoff = 1.5;
  const numberAttempts = 3;
  const numberDelayMs = 500;

  // Validation
  if (!numeroNormalizado || numeroNormalizado.length < 10) {
    return {
      numero: rawNumber,
      numeroNormalizado,
      existe: false,
      fotoUrl: null,
      fotoArquivo: null,
      chatLink: null,
      erro: 'numero invalido'
    };
  }

  const waId = `${numeroNormalizado}@c.us`;
  let numberId = null;
  let lastNumberError = null;

  // Step 1: Check if number exists on WhatsApp with retry
  for (let attempt = 0; attempt < numberAttempts; attempt++) {
    try {
      numberId = await withTimeout(
        client.getNumberId(waId),
        numberTimeoutMs,
        'timeout_getNumberId'
      );

      if (numberId) {
        break; // Success
      }
    } catch (err) {
      lastNumberError = err.message || 'erro_getNumberId';
      console.warn(`[Profile] getNumberId attempt ${attempt + 1}/${numberAttempts} failed for ${numeroNormalizado}:`, lastNumberError);

      if (attempt < numberAttempts - 1) {
        await sleep(numberDelayMs * (attempt + 1));
      }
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
      erro: lastNumberError || 'nao_existe'
    };
  }

  // Step 2: Try to fetch profile photo with multiple strategies
  const jid = numberId._serialized || waId;
  const candidateJids = [
    jid,
    `${numeroNormalizado}@c.us`,
    `${numeroNormalizado}@s.whatsapp.net`
  ];

  let fotoUrl = null;
  let erroFoto = null;

  // Try multiple times with different JIDs
  for (let attempt = 0; attempt < photoAttempts; attempt++) {
    for (const candidateJid of candidateJids) {
      // Strategy 1: Direct getProfilePicUrl
      try {
        fotoUrl = await withTimeout(
          client.getProfilePicUrl(candidateJid),
          photoTimeoutMs,
          'timeout_getProfilePicUrl'
        );

        if (fotoUrl) break;
      } catch (err) {
        erroFoto = err.message || 'erro_getProfilePicUrl';
      }

      // Strategy 2: Via contact object
      if (!fotoUrl) {
        try {
          const contact = await withTimeout(
            client.getContactById(candidateJid),
            photoTimeoutMs,
            'timeout_getContact'
          );

          if (contact) {
            fotoUrl = await withTimeout(
              contact.getProfilePicUrl(),
              photoTimeoutMs,
              'timeout_getProfilePicUrl_contact'
            );
          }
        } catch (err) {
          if (!erroFoto) {
            erroFoto = err.message || 'erro_getProfilePicUrl_contact';
          }
        }
      }

      if (fotoUrl) break;
    }

    if (fotoUrl) break;

    // Exponential backoff between attempts
    if (attempt < photoAttempts - 1) {
      await sleep(photoDelayMs * Math.pow(photoBackoff, attempt));
    }
  }

  // Step 3: Download photo if URL was found
  let fotoArquivo = null;

  if (fotoUrl && downloadPhotos) {
    try {
      fotoArquivo = path.join(photosDir, `${numeroNormalizado}.jpg`);
      await downloadPhoto(fotoUrl, fotoArquivo);
    } catch (err) {
      console.error(`[Download] Failed to download photo for ${numeroNormalizado}:`, err.message);
      erroFoto = err.message || String(err);
      fotoArquivo = null; // Failed to download
    }
  }

  const chatLink = `https://wa.me/${numeroNormalizado}`;

  return {
    numero: rawNumber,
    numeroNormalizado,
    existe: true,
    fotoUrl,
    fotoArquivo,
    chatLink,
    erroFoto: fotoUrl ? null : erroFoto
  };
}

/**
 * Run batch processing with improved error handling and progress tracking
 */
async function runBatch(client, numbers, options = {}, onProgress = () => {}) {
  const deduplicate = options.deduplicate !== false;
  const unique = [];

  // Deduplicate numbers if enabled
  if (deduplicate) {
    const seen = new Set();
    for (const raw of numbers) {
      const normalized = normalizeNumber(raw);
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        unique.push(raw);
      }
    }
    console.log(`[Batch] Deduplicated: ${numbers.length} -> ${unique.length} unique numbers`);
  } else {
    unique.push(...numbers);
  }

  const delayMs = Number(options.delayMs || 0);
  const timeoutMs = Number(options.timeoutMs || 8000);
  const shouldStop = typeof options.shouldStop === 'function' ? options.shouldStop : () => false;
  const results = [];
  let stopped = false;
  let successCount = 0;
  let errorCount = 0;

  console.log(`[Batch] Starting batch processing: ${unique.length} numbers`);
  console.log(`[Batch] Options: delay=${delayMs}ms, timeout=${timeoutMs}ms`);

  for (let i = 0; i < unique.length; i += 1) {
    const numero = unique[i];
    const numeroNormalizado = normalizeNumber(numero);
    const startedAt = Date.now();

    // Notify progress
    onProgress({
      type: 'progress',
      index: i,
      total: unique.length,
      numero,
      successCount,
      errorCount
    });

    // Check if stop was requested
    if (shouldStop()) {
      console.log(`[Batch] Stop requested at ${i + 1}/${unique.length}`);
      stopped = true;
      onProgress({ type: 'stopped', index: i, total: unique.length });
      break;
    }

    // Process number
    let result;
    try {
      const rawResult = await fetchProfile(client, numero, options);
      const duracaoMs = Date.now() - startedAt;

      result = {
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
        duracaoMs
      };

      if (rawResult && rawResult.erro === 'timeout') {
        result.erro = 'timeout';
        errorCount++;
      } else if (rawResult.existe) {
        successCount++;
      } else {
        errorCount++;
      }

    } catch (err) {
      console.error(`[Batch] Unexpected error processing ${numero}:`, err);
      const duracaoMs = Date.now() - startedAt;

      result = {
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
        duracaoMs
      };

      errorCount++;
    }

    results.push(result);
    onProgress({ type: 'result', index: i, result, total: unique.length });

    // Delay between requests (except for last one)
    if (delayMs > 0 && i < unique.length - 1) {
      await sleep(delayMs);
    }

    // Log progress every 10 items
    if ((i + 1) % 10 === 0 || i === unique.length - 1) {
      console.log(`[Batch] Progress: ${i + 1}/${unique.length} (${successCount} success, ${errorCount} errors)`);
    }
  }

  console.log(`[Batch] Completed: ${results.length} processed, ${successCount} success, ${errorCount} errors`);

  return {
    results,
    stopped,
    totalPlanned: unique.length,
    successCount,
    errorCount
  };
}

/**
 * Save results to JSON and CSV files
 */
async function saveOutputs(resultsArg, opts = {}) {
  const results = Array.isArray(resultsArg) ? resultsArg : resultsArg.results || [];
  const outputJson = opts.outputJson || path.join(process.cwd(), 'resultado.json');
  const outputCsv = opts.outputCsv || path.join(process.cwd(), 'resultado.csv');

  try {
    // Ensure directory exists
    await fs.promises.mkdir(path.dirname(outputJson), { recursive: true });
    await fs.promises.mkdir(path.dirname(outputCsv), { recursive: true });

    // Save JSON
    await fs.promises.writeFile(
      outputJson,
      JSON.stringify(results, null, 2),
      'utf8'
    );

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

    await fs.promises.writeFile(
      outputCsv,
      [header, ...lines].join('\n'),
      'utf8'
    );

    console.log(`[Output] Results saved: ${outputJson}, ${outputCsv}`);

    return { outputJson, outputCsv };

  } catch (err) {
    console.error('[Output] Error saving results:', err);
    throw err;
  }
}

module.exports = {
  normalizeNumber,
  parseNumbers,
  loadNumbersFromCsv,
  runBatch,
  fetchProfile,
  saveOutputs,
  sleep,
  withTimeout
};
