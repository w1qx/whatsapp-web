const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');

// Use LocalAuth and store the session in the SAME folder your API uses
const client = new Client({
  authStrategy: new LocalAuth({
    clientId: 'default_client_id1',                    // must match API's clientId
    dataPath: '/var/www/html/whatsapp-web/.wwebjs_auth', // must match API's dataPath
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

client.once('qr', (qr) => {
  console.log('QR RECEIVED (only once)');
  qrcode.generate(qr, { small: true });
});


client.on('ready', () => {
  console.log('Client is ready!');
});

client.on('message_create', message => {
  console.log('Message received:', message.body);

  if (message.body === '!ping') {
    message.reply('pong');
  }
});

client.initialize();
