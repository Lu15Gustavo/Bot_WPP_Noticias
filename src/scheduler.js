/**
 * scheduler.js
 * Agenda o envio diário do resumo de notícias usando node-cron.
 */

const cron = require('node-cron');
const fs   = require('fs');
const path = require('path');
const { fetchNews }     = require('./newsService');
const { summarizeNews } = require('./aiService');
const { sendMessage, waitForClientReady }   = require('./bot');
const { getAllRecipients } = require('./subscribersService');

const MAX_NEWS        = parseInt(process.env.MAX_NEWS || '10', 10);
const TIMEZONE        = 'America/Sao_Paulo';
const STATE_FILE      = path.resolve(__dirname, '../.scheduler-state.json');

let isDigestRunning = false;

function getTodayInTimezone() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getCurrentMinutesInTimezone() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());

  const hour = Number(parts.find((part) => part.type === 'hour')?.value);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value);

  if (Number.isNaN(hour) || Number.isNaN(minute)) return null;
  return (hour * 60) + minute;
}

function parseTimeToMinutes(timeStr) {
  const [hour, minute] = String(timeStr).split(':').map(Number);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return null;
  return (hour * 60) + minute;
}

function readState() {
  try {
    if (!fs.existsSync(STATE_FILE)) {
      return {};
    }
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function writeState(nextState) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(nextState, null, 2), 'utf8');
}

function hasSentToday() {
  const state = readState();
  return state.lastSentDate === getTodayInTimezone();
}

function markSentToday() {
  writeState({
    lastSentDate: getTodayInTimezone(),
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Converte "HH:MM" para expressão cron "MM HH * * *"
 */
function timeToCron(timeStr) {
  const [hour, minute] = timeStr.split(':').map(Number);
  if (isNaN(hour) || isNaN(minute)) {
    console.warn('[scheduler] SEND_TIME inválido, usando padrão 08:00');
    return '0 8 * * *';
  }
  return `${minute} ${hour} * * *`;
}

/**
 * Executa o fluxo completo:
 * 1. Busca notícias via RSS
 * 2. Resume com GPT-4o
 * 3. Envia via WhatsApp
 */
async function runDailyDigest(options = {}) {
  const { force = false, trigger = 'cron' } = options;
  const recipientPhones = getAllRecipients();

  if (isDigestRunning) {
    console.log(`[scheduler] Execução já em andamento. Ignorando disparo (${trigger}).`);
    return;
  }

  if (recipientPhones.length === 0) {
    console.error('[scheduler] Nenhum destinatário configurado. Use RECIPIENT_PHONE ou RECIPIENT_PHONES no .env');
    return;
  }

  if (!force && hasSentToday()) {
    console.log(`[scheduler] Resumo de hoje já foi enviado. Ignorando disparo (${trigger}).`);
    return;
  }

  isDigestRunning = true;
  console.log('\n[scheduler] ====== Iniciando resumo diário ======');
  try {
    await waitForClientReady();

    const news    = await fetchNews(MAX_NEWS);
    const summary = await summarizeNews(news, MAX_NEWS);

    let sentCount = 0;
    for (const phone of recipientPhones) {
      try {
        await sendMessage(phone, summary);
        sentCount += 1;
      } catch (err) {
        console.error(`[scheduler] Falha ao enviar para ${phone}:`, err.message);
      }
    }

    if (sentCount === 0) {
      throw new Error('Nenhum envio foi concluído com sucesso.');
    }

    markSentToday();
    console.log(`[scheduler] Resumo diário enviado com sucesso para ${sentCount}/${recipientPhones.length} contato(s)!`);
  } catch (err) {
    console.error('[scheduler] Erro ao gerar/enviar resumo:', err.message);
  } finally {
    isDigestRunning = false;
  }
  console.log('[scheduler] =====================================\n');
}

async function runMissedDigestIfNeeded(sendTime) {
  const nowMinutes = getCurrentMinutesInTimezone();
  const sendMinutes = parseTimeToMinutes(sendTime);

  if (nowMinutes === null || sendMinutes === null) {
    console.warn('[scheduler] Não foi possível validar envio pendente no boot (horário inválido).');
    return;
  }

  if (hasSentToday()) {
    console.log('[scheduler] Resumo de hoje já enviado anteriormente.');
    return;
  }

  if (nowMinutes >= sendMinutes) {
    console.log('[scheduler] Horário já passou e ainda não houve envio hoje. Enviando agora...');
    await runDailyDigest({ trigger: 'startup-catchup' });
  } else {
    console.log('[scheduler] Ainda não chegou o horário de envio de hoje.');
  }
}

/**
 * Registra o job no cron e também oferece disparo manual imediato.
 * @param {boolean} runNow - Se true, executa imediatamente além de agendar.
 */
function startScheduler(runNow = false) {
  const sendTime  = process.env.SEND_TIME || '08:00';
  const cronExpr  = timeToCron(sendTime);

  console.log(`[scheduler] Resumo agendado para ${sendTime} todos os dias (cron: "${cronExpr}")`);

  cron.schedule(cronExpr, () => runDailyDigest({ trigger: 'cron' }), {
    timezone: TIMEZONE,
  });

  if (runNow) {
    console.log('[scheduler] Executando imediatamente (modo de teste)...');
    runDailyDigest({ force: true, trigger: 'manual' });
    return;
  }

  runMissedDigestIfNeeded(sendTime);
}

module.exports = { startScheduler, runDailyDigest };
