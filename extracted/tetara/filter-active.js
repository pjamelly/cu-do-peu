const fs = require('fs');
const path = require('path');
const { Client, LocalAuth } = require('whatsapp-web.js');
const { parseNumbers, runBatch } = require('./bot-core');

const CONFIG = {
  inputPath: process.env.FILE_PATH || path.join(__dirname, 'telefones-extraidos-55.txt'),
  outputPath: process.env.OUTPUT_PATH || path.join(__dirname, 'telefones-ativos.txt'),
  delayMs: Number(process.env.DELAY_MS || 300),
  timeoutMs: Number(process.env.TIMEOUT_MS || 8000)
};

function loadInput(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Arquivo nao encontrado: ${filePath}`);
  }
  return parseNumbers(fs.readFileSync(filePath, 'utf8'));
}

async function main() {
  console.log(`Lendo numeros de ${CONFIG.inputPath}...`);
  const numbers = loadInput(CONFIG.inputPath);
  if (!numbers.length) throw new Error('Nenhum numero encontrado.');

  const client = new Client({
    authStrategy: new LocalAuth({ dataPath: path.join(__dirname, '.wwebjs_auth') }),
    puppeteer: { headless: true }
  });

  client.on('qr', qr => {
    console.log('Escaneie o QR abaixo para conectar:');
    console.log(qr);
  });

  client.on('ready', async () => {
    console.log('Conectado. Verificando numeros...');
    const { results, stopped } = await runBatch(
      client,
      numbers,
      {
        downloadPhotos: false,
        delayMs: CONFIG.delayMs,
        timeoutMs: CONFIG.timeoutMs
      },
      progress => {
        if (progress.type === 'progress') {
          console.log(`Consultando ${progress.numero} (${progress.index + 1}/${progress.total})`);
        }
      }
    );

    const ativos = results.filter(r => r.existe).map(r => r.numeroNormalizado || r.numero);
    await fs.promises.writeFile(CONFIG.outputPath, ativos.join('\n'));
    const stopMsg = stopped ? ' (interrompido)' : '';
    console.log(`Pronto.${stopMsg} ${ativos.length}/${results.length} numeros com WhatsApp ativo.`);
    console.log(`Lista salva em ${CONFIG.outputPath}`);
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
