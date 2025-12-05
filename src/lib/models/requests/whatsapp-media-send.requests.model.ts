import { WhatsAppSendRequest } from "./whatsapp-send.requests.model";

export interface WhatsAppMediaSendRequest extends WhatsAppSendRequest {
    // MIME type of the attachment (e.g. "image/png")
    mimetype: string;

    // Base64 encoded data of the file
    data: string;

    // Document file name (optional)
    filename?: string;

    // Document file size in bytes (optional)
    filesize?: number;
}
