/**
 * bot.js
 * Gerencia o cliente WhatsApp via whatsapp-web.js (QR Code / sessão local).
 */

const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const path   = require('path');
const fs     = require('fs');
const { addSubscriber, removeSubscriber, readSubscribers } = require('./subscribersService');

const SESSION_PATH = path.resolve(__dirname, '../.wwebjs_auth_v2');

function cleanupChromiumLockFiles() {
  const sessionDir = path.resolve(SESSION_PATH, 'session');
  const lockCandidates = [
    'lockfile',
    'DevToolsActivePort',
    'SingletonLock',
    'SingletonSocket',
    'SingletonCookie',
  ];

  for (const fileName of lockCandidates) {
    const target = path.resolve(sessionDir, fileName);
    try {
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    } catch (err) {
      console.warn(`[bot] Não foi possível remover lockfile ${fileName}: ${err.message}`);
    }
  }
}

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: SESSION_PATH }),
  puppeteer: {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  },
});

client.on('qr', (qr) => {
  console.log('\n[bot] Escaneie o QR Code abaixo com seu WhatsApp:\n');
  qrcode.generate(qr, { small: true });
});

client.on('authenticated', () => console.log('[bot] Autenticado com sucesso! Sessão salva.'));
client.on('ready',         () => console.log('[bot] WhatsApp conectado e pronto!'));
client.on('auth_failure',  (msg) => { console.error('[bot] Falha na autenticação:', msg); process.exit(1); });
client.on('disconnected',  (reason) => {
  console.warn('[bot] Desconectado:', reason);
  setTimeout(() => {
    cleanupChromiumLockFiles();
    client.initialize();
  }, 10_000);
});

let subscriptionListenerInitialized = false;
let reinitializePromise = null;

function isClientReady() {
  return Boolean(client.info);
}

function waitForClientReady(timeoutMs = 45_000) {
  if (isClientReady()) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timeout aguardando cliente WhatsApp ficar pronto.'));
    }, timeoutMs);

    const onReady = () => {
      cleanup();
      resolve();
    };

    const onFailure = (reason) => {
      cleanup();
      reject(new Error(`Falha de autenticação durante espera: ${reason}`));
    };

    const onDisconnected = (reason) => {
      cleanup();
      reject(new Error(`Cliente desconectado durante espera: ${reason}`));
    };

    function cleanup() {
      clearTimeout(timer);
      client.off('ready', onReady);
      client.off('auth_failure', onFailure);
      client.off('disconnected', onDisconnected);
    }

    client.on('ready', onReady);
    client.on('auth_failure', onFailure);
    client.on('disconnected', onDisconnected);
  });
}

async function reinitializeClient(reason = 'unknown') {
  if (reinitializePromise) {
    return reinitializePromise;
  }

  reinitializePromise = (async () => {
    console.warn(`[bot] Reinicializando cliente WhatsApp (${reason})...`);

    try {
      await client.destroy();
    } catch {
      // Ignora erros ao destruir sessão antiga.
    }

    cleanupChromiumLockFiles();
    client.initialize();
    await waitForClientReady(60_000);
    console.log('[bot] Cliente WhatsApp reinicializado com sucesso.');
  })();

  try {
    await reinitializePromise;
  } finally {
    reinitializePromise = null;
  }
}

function isRetryableSendError(err) {
  const msg = String(err?.message || '').toLowerCase();
  return (
    msg.includes('detached frame') ||
    msg.includes('execution context was destroyed') ||
    msg.includes('target closed') ||
    msg.includes('session closed') ||
    msg.includes('not attached to an active page')
  );
}

async function sendMessage(to, text) {
  if (!to) throw new Error('RECIPIENT_PHONE não configurado no .env');

  const rawNumber = to.replace('@c.us', '').replace(/\D/g, '');

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await waitForClientReady();

      console.log(`[bot] Resolvendo ID do número ${rawNumber}...`);
      const numberId = await client.getNumberId(rawNumber);
      if (!numberId) throw new Error(`Número ${rawNumber} não encontrado no WhatsApp.`);

      console.log(`[bot] Enviando mensagem para ${numberId._serialized}...`);
      await client.sendMessage(numberId._serialized, text);
      console.log('[bot] Mensagem enviada com sucesso!');
      return;
    } catch (err) {
      if (attempt === 1 && isRetryableSendError(err)) {
        console.warn(`[bot] Erro transitório no envio para ${rawNumber}: ${err.message}`);
        await reinitializeClient('retry-send-message');
        continue;
      }
      throw err;
    }
  }
}

function initBot() {
  return new Promise((resolve, reject) => {
    cleanupChromiumLockFiles();
    client.once('ready', resolve);
    client.once('auth_failure', reject);
    client.initialize();
  });
}

function setupSubscriptionListener() {
  if (subscriptionListenerInitialized) return;
  subscriptionListenerInitialized = true;

  const subscribeKeyword = String(process.env.SUBSCRIBE_KEYWORD || 'ENTRAR').trim().toUpperCase();
  const unsubscribeKeyword = String(process.env.UNSUBSCRIBE_KEYWORD || 'SAIR').trim().toUpperCase();

  async function handleSubscriptionMessage(msg) {
    try {
      // Ignora mensagens enviadas pelo próprio bot e grupos
      if (msg.fromMe) return;
      if (!msg?.from || msg.from.endsWith('@g.us')) return;

      const content = String(msg.body || '').trim().toUpperCase();
      console.log(`[bot] Mensagem recebida de ${msg.from}: "${content}"`);
      if (!content) return;

      if (content === subscribeKeyword) {
        const result = addSubscriber(msg.from);
        if (result.added) {
          await msg.reply('✅ Você foi inscrito no bot de notícias! Você receberá o resumo diário automaticamente.');
          console.log(`[bot] Novo inscrito: ${result.phone}`);
        } else {
          await msg.reply('ℹ️ Você já estava inscrito no bot de notícias.');
          console.log(`[bot] Já inscrito: ${msg.from}`);
        }
        return;
      }

      if (content === unsubscribeKeyword) {
        const result = removeSubscriber(msg.from);
        if (result.removed) {
          await msg.reply('🛑 Você foi removido da lista de notícias.');
          console.log(`[bot] Inscrição removida: ${result.phone}`);
        } else {
          await msg.reply('ℹ️ Você não estava inscrito.');
          console.log(`[bot] Tentativa de remoção (não inscrito): ${msg.from}`);
        }
      }
    } catch (err) {
      console.error('[bot] Erro no listener de inscrição:', err.message);
    }
  }

  // 'message' cobre mensagens recebidas de contatos existentes
  client.on('message', handleSubscriptionMessage);

  // 'message_create' cobre mensagens de novos contatos (não salvos na agenda)
  // necessário em versões recentes do whatsapp-web.js com multi-device
  client.on('message_create', handleSubscriptionMessage);

  console.log(`[bot] Listener de inscrição ativo (${subscribeKeyword}/${unsubscribeKeyword}).`);
}

function showSubscriptionQr() {
  const botNumber = String(client.info?.wid?.user || '').replace(/\D/g, '');
  const subscribeKeyword = encodeURIComponent(String(process.env.SUBSCRIBE_KEYWORD || 'ENTRAR').trim());

  if (!botNumber) {
    console.warn('[bot] Não foi possível gerar QR de inscrição: número do bot indisponível.');
    return;
  }

  const subscribeUrl = `https://wa.me/${botNumber}?text=${subscribeKeyword}`;

  console.log('\n[bot] QR de inscrição para novos usuários:\n');
  qrcode.generate(subscribeUrl, { small: true });
  console.log(`[bot] Link de inscrição: ${subscribeUrl}`);
  console.log(`[bot] Ao abrir, a pessoa só precisa enviar: ${decodeURIComponent(subscribeKeyword)}`);
  console.log(`[bot] Inscritos atuais: ${readSubscribers().length}\n`);
}

module.exports = {
  client,
  initBot,
  sendMessage,
  setupSubscriptionListener,
  showSubscriptionQr,
  waitForClientReady,
};
