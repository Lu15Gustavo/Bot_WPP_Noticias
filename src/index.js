/**
 * index.js — Entry point do Bot WPP Notícias
 *
 * Uso:
 *   node src/index.js          → agendamento normal (envia no horário configurado)
 *   node src/index.js --now    → envia o resumo imediatamente (útil para testes)
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { initBot, setupSubscriptionListener, showSubscriptionQr } = require('./bot');
const { startScheduler } = require('./scheduler');

// Verifica variáveis obrigatórias
const requiredEnvVars = ['OPENAI_API_KEY'];
const missing = requiredEnvVars.filter((v) => !process.env[v]);

if (missing.length > 0) {
  console.error(
    `\n[index] ❌ Variáveis de ambiente obrigatórias não encontradas: ${missing.join(', ')}`
  );
  console.error('[index] Copie o arquivo .env.example para .env e preencha os valores.\n');
  process.exit(1);
}

// --now permite disparar o resumo imediatamente (modo de teste)
const runNow = process.argv.includes('--now');

(async () => {
  try {
    console.log('[index] Inicializando bot WhatsApp...');
    await initBot();
    setupSubscriptionListener();

    if (String(process.env.SHOW_SUBSCRIPTION_QR || 'true').toLowerCase() !== 'false') {
      showSubscriptionQr();
    }

    console.log('[index] Bot pronto. Iniciando agendador...');
    startScheduler(runNow);

    if (!runNow) {
      console.log(`[index] Aguardando horário configurado (${process.env.SEND_TIME || '08:00'})...`);
    }
  } catch (err) {
    console.error('[index] Erro fatal ao iniciar o bot:', err.message);
    process.exit(1);
  }
})();
