const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ENV_PATH = path.join(__dirname, '../src/.env');

// Helper to read .env and get clients
function getEnvClients() {
  if (!fs.existsSync(ENV_PATH)) {
    console.error('Error: .env file not found at', ENV_PATH);
    process.exit(1);
  }
  const envContent = fs.readFileSync(ENV_PATH, 'utf8');
  const match = envContent.match(/JWT_AUTH_CLIENTS=(.*)/);
  if (match && match[1]) {
    try {
      return JSON.parse(match[1]);
    } catch (e) {
      console.error('Error parsing JWT_AUTH_CLIENTS from .env', e);
      return [];
    }
  }
  return [];
}

// Helper to save new client to .env
function saveClientToEnv(newClient) {
  let envContent = fs.readFileSync(ENV_PATH, 'utf8');
  const clients = getEnvClients();
  clients.push(newClient);

  const newClientsString = JSON.stringify(clients);

  // Replace existing line or append if not found (though we expect it to exist based on getEnvClients)
  if (envContent.includes('JWT_AUTH_CLIENTS=')) {
    envContent = envContent.replace(/JWT_AUTH_CLIENTS=.*/, `JWT_AUTH_CLIENTS=${newClientsString}`);
  } else {
    envContent += `\nJWT_AUTH_CLIENTS=${newClientsString}\n`;
  }

  fs.writeFileSync(ENV_PATH, envContent, 'utf8');
  console.log(`Updated .env with new client: ${newClient.clientId}`);
}

// Determine next Client ID
const currentClients = getEnvClients();
let maxId = 0;
currentClients.forEach(c => {
  const match = c.clientId.match(/client_id(\d+)/);
  if (match) {
    const num = parseInt(match[1], 10);
    if (num > maxId) maxId = num;
  }
});

const nextIdNum = maxId + 1;
const newClientId = `client_id${nextIdNum}`;
console.log(`Initializing for NEW Client ID: ${newClientId}`);

// Initialize Client
const client = new Client({
  authStrategy: new LocalAuth({
    clientId: newClientId,
    dataPath: '/var/www/html/whatsapp-web/.wwebjs_auth',
  }),
  puppeteer: {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--no-first-run',
      '--no-zygote',
      '--single-process',
      '--disable-gpu',
    ],
  },
});

client.on('qr', (qr) => {
  console.log('QR RECEIVED (Scan this to register):');
  qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
  console.log(`Client ${newClientId} is ready!`);

  // Generate secret
  const newSecret = crypto.randomBytes(16).toString('hex');

  const newClientEntry = {
    clientId: newClientId,
    clientSecret: newSecret,
    expiresIn: '10y'
  };

  saveClientToEnv(newClientEntry);

  console.log('Registration complete. You can now restart the API server.');

  // Exit after a short delay to ensure IO is done
  setTimeout(() => {
    process.exit(0);
  }, 1000);
});

client.initialize();

