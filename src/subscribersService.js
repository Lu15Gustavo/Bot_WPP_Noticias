const fs = require('fs');
const path = require('path');

const SUBSCRIBERS_FILE = path.resolve(__dirname, '../subscribers.json');

function normalizePhone(phoneLike) {
  const digits = String(phoneLike || '').replace(/\D/g, '');
  if (!digits) return null;
  return `${digits}@c.us`;
}

function readSubscribers() {
  try {
    if (!fs.existsSync(SUBSCRIBERS_FILE)) {
      return [];
    }

    const parsed = JSON.parse(fs.readFileSync(SUBSCRIBERS_FILE, 'utf8'));
    if (!Array.isArray(parsed)) return [];

    return parsed
      .map((phone) => normalizePhone(phone))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function writeSubscribers(subscribers) {
  const uniqueSubscribers = [...new Set(
    subscribers
      .map((phone) => normalizePhone(phone))
      .filter(Boolean)
  )];

  fs.writeFileSync(SUBSCRIBERS_FILE, JSON.stringify(uniqueSubscribers, null, 2), 'utf8');
}

function addSubscriber(phoneLike) {
  const normalized = normalizePhone(phoneLike);
  if (!normalized) return { added: false, reason: 'invalid' };

  const current = readSubscribers();
  if (current.includes(normalized)) {
    return { added: false, reason: 'exists', phone: normalized };
  }

  current.push(normalized);
  writeSubscribers(current);
  return { added: true, phone: normalized };
}

function removeSubscriber(phoneLike) {
  const normalized = normalizePhone(phoneLike);
  if (!normalized) return { removed: false, reason: 'invalid' };

  const current = readSubscribers();
  const next = current.filter((phone) => phone !== normalized);

  if (next.length === current.length) {
    return { removed: false, reason: 'not-found', phone: normalized };
  }

  writeSubscribers(next);
  return { removed: true, phone: normalized };
}

function listEnvRecipients() {
  const fromList = String(process.env.RECIPIENT_PHONES || '')
    .split(',')
    .map((phone) => normalizePhone(phone))
    .filter(Boolean);

  if (fromList.length > 0) {
    return [...new Set(fromList)];
  }

  const single = normalizePhone(process.env.RECIPIENT_PHONE || '');
  return single ? [single] : [];
}

function getAllRecipients() {
  const fromEnv = listEnvRecipients();
  const fromSubscribers = readSubscribers();

  return [...new Set([...fromEnv, ...fromSubscribers])];
}

module.exports = {
  addSubscriber,
  removeSubscriber,
  readSubscribers,
  getAllRecipients,
  normalizePhone,
};
