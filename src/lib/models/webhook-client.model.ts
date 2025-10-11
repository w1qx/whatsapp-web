export interface WebhookClientModel {
  clientId: string;
  webhookUrl: string;
  notifyOptions: NotifyOptions;
}
type NotifyOptions = {
  headers?: Record<string, string>;
  timeoutMs?: number;
  retries?: number;
};
