const fs = require('fs');
const path = require('path');
const axios = require('axios');
const XLSX = require('xlsx');

// ====== CONFIG ======
const API_BASE = process.env.API_BASE;         // Your WhatsApp API on same server
const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.CLIENT_SECRET;
const CLIENT_CID = process.env.CLIENT_CID;          // same cid you used before

const EXCEL_FILE = path.join(__dirname, 'customers.xls');  // <-- your frontend must save the XLSX as this
const STATE_FILE = path.join(__dirname, 'state.json');

// Dialing rules (adjust country code as needed)
const COUNTRY_CODE = '966'; // KSA example. Change if needed.

// Arabic status strings
const STATUS_MAINTENANCE = 'صيانات';
const STATUS_INTERESTED = 'مهتم';

// ====== STATE HANDLING ======

function loadState() {
  if (!fs.existsSync(STATE_FILE)) {
    return {
      maintenanceSentFor: {}, // key: phone|dateStr -> sentAt
      offersSentFor: {},      // key: phone -> lastSentAt
    };
  }
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch (e) {
    console.error('Failed to parse state.json, starting fresh:', e.message);
    return {
      maintenanceSentFor: {},
      offersSentFor: {},
    };
  }
}

function saveState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

// ====== HELPERS ======

function normalizePhone(raw) {
  if (!raw) return null;
  let p = String(raw).replace(/[^\d]/g, ''); // keep digits only
  // If it already starts with country code, keep it
  if (p.startsWith(COUNTRY_CODE)) return p;
  // If it starts with 0 and length > 9, strip leading 0
  if (p.startsWith('0')) p = p.substring(1);
  return COUNTRY_CODE + p;
}

// parse Excel date value which may be Date or "dd/MM/yyyy" string
function parseExcelDate(value) {
  if (!value) return null;

  if (value instanceof Date) return value;

  const s = String(value).trim();
  // expect "dd/MM/yyyy"
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) {
    const day = parseInt(m[1], 10);
    const month = parseInt(m[2], 10) - 1; // js month 0-11
    const year = parseInt(m[3], 10);
    return new Date(Date.UTC(year, month, day));
  }

  const d = new Date(s);
  if (!isNaN(d.getTime())) return d;

  return null;
}

function addMonths(date, months) {
  const d = new Date(date.getTime());
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

function diffHours(a, b) {
  const ms = a.getTime() - b.getTime();
  return ms / (1000 * 60 * 60);
}

function formatDateKey(date) {
  // YYYY-MM-DD for use in state key
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// ====== WHATSAPP API ======

async function getToken() {
  const res = await axios.post(`${API_BASE}/get-token`, {
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
  });
  return res.data.token;
}

async function sendWhatsApp(phone, message, token) {
  const url = `${API_BASE}/wp/send?cid=${encodeURIComponent(CLIENT_CID)}`;
  const body = { phone, message };
  const res = await axios.post(url, body, {
    headers: { Authorization: `Bearer ${token}` },
    timeout: 20000,
  });
  return res.data.messageId;
}

// ====== MAIN LOGIC ======

function loadExcelRows() {
  if (!fs.existsSync(EXCEL_FILE)) {
    console.error('Excel file not found:', EXCEL_FILE);
    return [];
  }
  const wb = XLSX.readFile(EXCEL_FILE);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: null });

  // We expect headers like: "اسم العميل", "هاتف العميل", "الحالة", "التاريخ"
  return rows.map((r) => ({
    name: r['اسم العميل'] || r['اسم العميل '] || null,
    phoneRaw: r['هاتف العميل'] || r['هاتف العميل '] || null,
    status: r['الحالة'] || r['الحاله'] || r['الحالة '] || null,
    dateRaw: r['التاريخ'] || r['التاريخ '] || null,
    raw: r,
  }));
}

async function main() {
  try {
    const now = new Date();
    const state = loadState();
    const rows = loadExcelRows();

    if (!rows.length) {
      console.log('No rows found in Excel, nothing to do.');
      return;
    }

    console.log(`Loaded ${rows.length} rows from Excel.`);

    const token = await getToken();
    let changed = false;

    for (const row of rows) {
      const status = row.status ? String(row.status).trim() : '';
      const phone = normalizePhone(row.phoneRaw);
      const name = row.name || 'عميلنا العزيز';

      if (!phone) {
        console.log('Skipping row with no valid phone:', row.raw);
        continue;
      }

      const startDate = parseExcelDate(row.dateRaw);
      if (!startDate) {
        console.log('Skipping row with invalid التاريخ for phone', phone, 'value:', row.dateRaw);
        continue;
      }

      // حالة: صيانات  →  send reminder after 6 months from التاريخ (once per date)
      if (status === STATUS_MAINTENANCE) {
        const dueDate = addMonths(startDate, 6);
        if (now >= dueDate) {
          const dateKey = formatDateKey(startDate);
          const stateKey = `${phone}|${dateKey}`;
          if (!state.maintenanceSentFor[stateKey]) {
            const msg = `مرحبا ${name} 👋\n\nهذه تذكير بخدمة الصيانة بعد ٦ أشهر من تاريخ ${dateKey}.\nللحجز أو الاستفسار يرجى الرد على هذه الرسالة.`;
            try {
              const msgId = await sendWhatsApp(phone, msg, token);
              console.log(`Maintenance reminder sent to ${phone}, messageId=${msgId}`);
              state.maintenanceSentFor[stateKey] = new Date().toISOString();
              changed = true;
            } catch (err) {
              console.error(`Failed to send maintenance to ${phone}:`, err.response?.data || err.message);
            }
          } else {
            // already sent for this date
          }
        } else {
          // not due yet
        }
      }

      // حالة: مهتم  → send special offer, at most once each 24 hours
      else if (status === STATUS_INTERESTED) {
        const lastSentIso = state.offersSentFor[phone];
        let shouldSend = false;
        if (!lastSentIso) {
          shouldSend = true;
        } else {
          const lastSent = new Date(lastSentIso);
          const hours = diffHours(now, lastSent);
          if (hours >= 24) {
            shouldSend = true;
          }
        }

        if (shouldSend) {
          const msg =
            `مرحبا ${name} 👋\n` +
            `لدينا عرض خاص لك صالح لمدة ٢٤ ساعة فقط! 🎁\n` +
            `للإستفادة من العرض يرجى الرد على هذه الرسالة أو الاتصال بنا.`;
          try {
            const msgId = await sendWhatsApp(phone, msg, token);
            console.log(`Offer sent to ${phone}, messageId=${msgId}`);
            state.offersSentFor[phone] = now.toISOString();
            changed = true;
          } catch (err) {
            console.error(`Failed to send offer to ${phone}:`, err.response?.data || err.message);
          }
        } else {
          // offer already sent < 24h ago, skip
        }
      }

      // other statuses → do nothing for now
    }

    if (changed) {
      saveState(state);
      console.log('State updated and saved to state.json');
    } else {
      console.log('No messages sent, state unchanged.');
    }
  } catch (err) {
    console.error('Error in process-xls:', err);
  }
}

main();
