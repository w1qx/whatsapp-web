export interface WhatsAppSendRequest {
  // The phone number of the recipient
  phone: string;

  // The message to send
  message: string;

  // Link preview
  linkPreview: false;
}
