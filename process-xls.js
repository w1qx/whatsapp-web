const fs = require('fs');
const path = require('path');
const axios = require('axios');
const XLSX = require('xlsx');

// ====== CONFIG ======
const API_BASE = process.env.API_BASE;         // Your WhatsApp API on same server
const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.CLIENT_SECRET;
const CLIENT_CID = process.env.CLIENT_CID;          // same cid you used before

// Excel file is in same folder as this script
const EXCEL_FILE = path.join(__dirname, 'customers.xls');

// Dialing rules (change country code if needed)
const COUNTRY_CODE = '966'; // KSA example

// Arabic status strings
const STATUS_MAINTENANCE = 'صيانات';
const STATUS_INTERESTED = 'مهتم';

// ====== HELPERS ======

function normalizePhone(raw) {
  if (!raw) return null;
  let p = String(raw).replace(/[^\d]/g, ''); // keep digits only
  // If it already starts with country code, keep it
  if (p.startsWith(COUNTRY_CODE)) return p;
  // If it starts with 0, strip the leading 0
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

// small sleep helper for delays
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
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

// ====== EXCEL LOADING ======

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

// ====== MAIN LOGIC (SEND AFTER 5-MIN DELAY) ======

async function main() {
  try {
    const now = new Date();
    const rows = loadExcelRows();

    if (!rows.length) {
      console.log('No rows found in Excel, nothing to do.');
      return;
    }

    console.log(`Loaded ${rows.length} rows from Excel.`);

    const token = await getToken();
    console.log('Got token, waiting 5 minutes before sending...');
    await sleep(5 * 60 * 1000); // 5 minutes

    let sentCount = 0;

    for (const row of rows) {
      const status = row.status ? String(row.status).trim() : '';
      const phone = normalizePhone(row.phoneRaw);
      const name = row.name || 'عميلنا العزيز';

      if (!phone) {
        console.log('Skipping row with no valid phone:', row.raw);
        continue;
      }

      // Parse التاريخ only for message text (optional)
      const startDate = parseExcelDate(row.dateRaw);
      const dateStr = startDate
        ? startDate.toISOString().slice(0, 10)
        : (row.dateRaw ? String(row.dateRaw) : 'بدون تاريخ');

      // حالة: صيانات  → send maintenance reminder
      if (status === STATUS_MAINTENANCE) {
        const msg =
          `مرحبا ${name} 👋\n\n` +
          `هذه رسالة تجريبية للصيانة (بدون انتظار ٦ أشهر، ولكن بعد ٥ دقائق من التحميل).\n` +
          `تاريخ بداية العقد/الخدمة: ${dateStr}.\n` +
          `للحجز أو الاستفسار يرجى الرد على هذه الرسالة.`;

        try {
          const msgId = await sendWhatsApp(phone, msg, token);
          console.log(`Maintenance TEST sent to ${phone}, messageId=${msgId}`);
          sentCount++;
        } catch (err) {
          console.error(`Failed to send maintenance to ${phone}:`, err.response?.data || err.message);
        }
      }

      // حالة: مهتم  → send special offer
      else if (status === STATUS_INTERESTED) {
        const msg =
          `مرحبا ${name} 👋\n` +
          `هذه رسالة تجريبية لعرض خاص (بعد ٥ دقائق من التحميل، بدون انتظار ٢٤ ساعة).\n` +
          `لدينا عرض خاص لك! 🎁\n` +
          `للإستفادة من العرض يرجى الرد على هذه الرسالة أو الاتصال بنا.`;

        try {
          const msgId = await sendWhatsApp(phone, msg, token);
          console.log(`Offer TEST sent to ${phone}, messageId=${msgId}`);
          sentCount++;
        } catch (err) {
          console.error(`Failed to send offer to ${phone}:`, err.response?.data || err.message);
        }
      }

      // other statuses → do nothing
    }

    console.log(`Done. Total messages sent: ${sentCount}`);
  } catch (err) {
    console.error('Error in process-xls (TEST version):', err);
  }
}

main();
