const path = require('path');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const { loadNumbersFromCsv, runBatch, saveOutputs } = require('./bot-core');

const CONFIG = {
  csvPath: process.env.CSV_PATH || path.join(__dirname, 'numeros.csv'),
  outputJson: process.env.OUTPUT_JSON || path.join(__dirname, 'resultado.json'),
  outputCsv: process.env.OUTPUT_CSV || path.join(__dirname, 'resultado.csv'),
  photosDir: process.env.PHOTOS_DIR || path.join(__dirname, 'fotos'),
  downloadPhotos: process.env.DOWNLOAD_PHOTOS !== 'false',
  delayMs: Number(process.env.DELAY_MS || 400),
  timeoutMs: Number(process.env.TIMEOUT_MS || 8000)
};

async function main() {
  console.log('Lendo numeros do CSV...');
  const numbers = loadNumbersFromCsv(CONFIG.csvPath);
  if (!numbers.length) {
    throw new Error('Nenhum numero encontrado no CSV.');
  }

  const client = new Client({
    authStrategy: new LocalAuth({ dataPath: path.join(__dirname, '.wwebjs_auth') }),
    puppeteer: { headless: true }
  });

  client.on('qr', qr => qrcode.generate(qr, { small: true }));
  client.on('ready', async () => {
    console.log('Conectado no WhatsApp. Iniciando consultas...');

    const { results, stopped, totalPlanned } = await runBatch(
      client,
      numbers,
      {
        photosDir: CONFIG.photosDir,
        downloadPhotos: CONFIG.downloadPhotos,
        delayMs: CONFIG.delayMs,
        timeoutMs: CONFIG.timeoutMs
      },
      progress => {
        if (progress.type === 'progress') {
          console.log(`Consultando ${progress.numero} (${progress.index + 1}/${progress.total})...`);
        }
      }
    );

    await saveOutputs(results, { outputJson: CONFIG.outputJson, outputCsv: CONFIG.outputCsv });
    const stopMsg = stopped ? ' (interrompido pelo usuario)' : '';
    console.log(`Pronto!${stopMsg} Resultados em:\n- ${CONFIG.outputJson}\n- ${CONFIG.outputCsv}`);
    if (CONFIG.downloadPhotos) {
      console.log(`Fotos salvas (quando disponiveis) em: ${CONFIG.photosDir}`);
    }
    await client.destroy();
  });

  client.on('auth_failure', msg => console.error('Falha de autenticacao:', msg));
  client.on('disconnected', reason => console.log('Cliente desconectado:', reason));

  await client.initialize();
}

if (require.main === module) {
  main().catch(err => {
    console.error('Erro:', err.message);
    process.exit(1);
  });
}

module.exports = { main };
