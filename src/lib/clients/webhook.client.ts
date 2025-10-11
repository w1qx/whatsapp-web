// clients/webhook-client.ts
import axios, { AxiosError, AxiosInstance } from "axios";
import { WebhookClientModel } from "../models/webhook-client.model";
import { getWebhookClients } from "../providers/env-variable.provider";

export class WebhookClient {
  private clientId: string;
  private webhookClientModel?: WebhookClientModel;
  private axiosClient?: AxiosInstance;

  constructor(clientId: string) {
    this.clientId = clientId;
    this.webhookClientModel = getWebhookClients().find(
      (a) => a.clientId === clientId
    );
  }

  /** Returns the configured webhook URL or throws if not found. */
  private get webhookUrl(): string {
    if (!this.webhookClientModel?.webhookUrl) {
      throw new Error(
        `WebhookClient: No WebhookUrl configured for clientId="${this.clientId}".`
      );
    }
    return this.webhookClientModel.webhookUrl;
  }

  /** Lazily create an axios instance for this client. */
  private getAxios(): AxiosInstance {
    if (this.axiosClient) return this.axiosClient;

    const {
      headers = {},
      timeoutMs = 8000,
      // retries handled manually; we still read it here for defaults
    } = this.webhookClientModel?.notifyOptions ?? {};

    this.axiosClient = axios.create({
      // Do NOT follow redirects automatically; prevents POST -> GET on 301/302
      maxRedirects: 0,
      // Only treat 2xx as success
      validateStatus: (s) => s >= 200 && s < 300,
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      timeout: timeoutMs,
    });

    return this.axiosClient;
  }

  /**
   * Send a JSON webhook to the configured URL.
   * The payload you pass in will be wrapped with metadata (clientId, event, timestamp).
   */
  async notify(event: string, payload: unknown): Promise<void> {
    if (!this.webhookClientModel) return;

    const {
      timeoutMs = 8000,
      retries = 3,
      headers = {},
    } = this.webhookClientModel.notifyOptions ?? {};

    const body = {
      clientId: this.clientId,
      event,
      timestamp: new Date().toISOString(),
      data: payload,
    };

    // Merge any per-call header overrides with the axios instance defaults
    try {
      await this.postWithRetry(this.webhookUrl, body, {
        timeoutMs,
        retries,
        headers,
      });
      console.log(`Success notified webhook ${this.webhookUrl}`);
    } catch (e) {
      console.error(`WebhookClient error:`, e);
    }
  }

  // ---- internals ----

  private async postWithRetry(
    url: string,
    data: unknown,
    cfg: {
      timeoutMs: number;
      retries: number;
      headers?: Record<string, string>;
    }
  ): Promise<void> {
    const client = this.getAxios();
    let attempt = 0;
    let lastErr: unknown;

    while (attempt <= cfg.retries) {
      try {
        console.log(data);
        console.log(JSON.stringify(data));
        await client.post(url, data, {
          timeout: cfg.timeoutMs,
          headers: cfg.headers,
          // axios v1 supports AbortSignal; we rely on timeout above instead
        });
        return; // success
      } catch (err) {
        lastErr = err;
        const retryable = isRetryableAxiosError(err);
        if (!retryable) throw err;

        attempt++;
        if (attempt > cfg.retries) break;
        await delay(backoffWithJitter(attempt));
      }
    }

    const msg =
      lastErr instanceof Error
        ? lastErr.message
        : String(lastErr ?? "unknown error");
    throw new Error(
      `WebhookClient: Exhausted retries for ${url}. Last error: ${msg}`
    );
  }
}

/** Helpers */

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// Exponential backoff (base 300ms) with full jitter, capped at ~5s
function backoffWithJitter(attempt: number): number {
  const base = 300; // ms
  const max = 5000;
  const exp = Math.min(max, Math.pow(2, attempt) * base);
  return Math.floor(Math.random() * exp);
}

function isRetryableAxiosError(err: unknown): boolean {
  const ax = err as AxiosError | undefined;

  // Network / timeout / DNS / connection errors
  const code = (ax?.code ?? "") as string;
  const networkCodes = new Set([
    "ECONNABORTED", // timeout
    "ETIMEDOUT",
    "ECONNRESET",
    "ENOTFOUND",
    "EAI_AGAIN",
    "EPIPE",
    "EHOSTUNREACH",
    "ECONNREFUSED",
  ]);

  if (networkCodes.has(code)) return true;

  const status = ax?.response?.status ?? 0;

  // Retry on 429 and 5xx
  if (status === 429) return true;
  if (status >= 500 && status <= 599) return true;

  // If axios was prevented from following redirect (301/302/303/307/308),
  // treat as non-retryable so you can fix the URL or server.
  if (status >= 300 && status < 400) return false;

  return false;
}
