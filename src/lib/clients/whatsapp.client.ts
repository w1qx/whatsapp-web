import { Client, Message, LocalAuth, MessageMedia } from "whatsapp-web.js";
import { increaseFailWPClientConnection } from "./metric-client";
import { WhatsAppSendRequest } from "../models/requests/whatsapp-send.requests.model";
import { WhatsAppMediaSendRequest } from "../models/requests/whatsapp-media-send.requests.model";
import { WebhookClient } from "./webhook.client";

const clients: { [key: string]: WhatsAppClient } = {};

export class WhatsAppClient {
  private client: Client;
  private connectQrCode: string = "";
  private clientId: string;
  private webhookClient: WebhookClient;

  constructor(clientId: string) {
    this.clientId = clientId;
    this.webhookClient = new WebhookClient(clientId);

    this.client = new Client({
      authStrategy: new LocalAuth({
        clientId: this.clientId,                       //  e.g. 'default_client_id1'
        dataPath: "/var/www/html/whatsapp-web/.wwebjs_auth", //  same path as main.js
      }),
      puppeteer: {
        headless: true,
        args: [
          "--no-sandbox",
          "--disable-setuid-sandbox",
          "--disable-dev-shm-usage",
          "--disable-accelerated-2d-canvas",
          "--no-first-run",
          "--no-zygote",
          "--single-process",
          "--disable-gpu",
        ],
      },
    });

    this.client.on("qr", (qr) => {
      this.connectQrCode = qr;
      console.log(`QR code received for client ${this.clientId}`);
      try {
        this.webhookClient.notify("qr", qr);
      } catch { }
    });

    this.client.on("ready", () => {
      this.connectQrCode = "";
      console.log(`WhatsApp client ${this.clientId} is ready`);
    });

    this.client.on("message", (msg: Message) => {
      console.log(
        `Received message from ${msg.from} for client ${this.clientId}:`,
        msg.body
      );
      try {
        this.webhookClient.notify("message", msg);
      } catch { }
    });

    this.client.on("disconnected", (reason) => {
      console.log(`WhatsApp client ${this.clientId} disconnected: ${reason}`);
      this.connectQrCode = "";
    });

    this.client.initialize();
  }

  async sendMessage(request: WhatsAppSendRequest): Promise<string> {
  await this.isConnectedAsync();

  // 1) Normalize phone to digits only
  let phone = String(request.phone).replace(/[^\d]/g, "");

  // 2) Ensure it has the country code (KSA example: 966)
  const COUNTRY_CODE = "966";
  if (!phone.startsWith(COUNTRY_CODE)) {
    if (phone.startsWith("0")) {
      phone = phone.substring(1);
    }
    phone = COUNTRY_CODE + phone;
  }

  // 3) Build WhatsApp JID directly (no getNumberId)
  const chatId = `${phone}@c.us`;

  try {
    const response = await this.client.sendMessage(chatId, request.message);

    // whatsapp-web.js: response.id is a MessageId object
    // we only care about the _serialized string
    const msgId =
      (response as any).id?._serialized ??
      (response as any).id?.id ??
      String((response as any).id ?? "");

    return msgId;
  } catch (e) {
    const err: any = e;
    const reason = err && err.message ? err.message : "unknown error";
    console.error(`Failed to send message to ${chatId}:`, reason);
    throw new Error(
      `Failed to send WhatsApp message to ${request.phone}: ${reason}`
      );
    }
  }

  async sendMessageWithMedia(request: WhatsAppMediaSendRequest): Promise<string> {
    await this.isConnectedAsync();

    const wpPhoneNumber = await this.client.getNumberId(request.phone);
    if (!wpPhoneNumber) {
      throw new Error(`Invalid phone number: ${request.phone}`);
    }

    const media = new MessageMedia(
      request.mimetype,
      request.data,
      request.filename,
      request.filesize
    );

    const response = await this.client.sendMessage(
      `${wpPhoneNumber.user}@${wpPhoneNumber.server}`,
      media,
      { caption: request.message }
    );

    // @ts-ignore
    return (response.id && (response.id.id || response.id._serialized)) || "";
  }

  async getConnectQrCodeAsync(): Promise<string> {
    for (let index = 0; index < 10; index++) {
      await delay(1000);
      if (this.connectQrCode) {
        break;
      }
    }
    return this.connectQrCode;
  }

  async isConnectedAsync(): Promise<void> {
    for (let index = 0; index < 10; index++) {
      await delay(2000);
      if (this.client.info) {
        return;
      }
    }
    increaseFailWPClientConnection(this.clientId);
    throw new Error("Whatsapp client is no able to be connected!");
  }
}

export const getWhatsAppClient = (clientId: string) => {
  if (!clients[clientId]) {
    clients[clientId] = new WhatsAppClient(clientId);
  }
  return clients[clientId];
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
