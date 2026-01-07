import { Response } from "express";
import { getWhatsAppClient } from "../clients/whatsapp.client";
import { CustomRequest } from "../models/custom-request.model";
import QRCode from "qrcode";
import { WhatsAppSendRequest } from "../models/requests/whatsapp-send.requests.model";
import { WhatsAppMediaSendRequest } from "../models/requests/whatsapp-media-send.requests.model";

export const getWhatsAppConnectQrCodeAsync = async (
  req: CustomRequest,
  res: Response,
  next: any
) => {
  try {
    const clientId = getClientId(req);
    const client = getWhatsAppClient(clientId);

    const code = await client.getConnectQrCodeAsync();

    // If we don't have a QR yet, don't throw, just tell the client to retry
    if (!code) {
      return res.status(200).json({
        status: "pending",
        code: "",
        qrCode: null,
        message: "QR not ready yet, please try again in a few seconds.",
      });
    }

    const qrBase64 = await QRCode.toDataURL(code);

    return res.status(200).json({
      status: "ok",
      code,
      qrCode: qrBase64,
    });
  } catch (err) {
    return next(err);
  }
};

export const sendWhatsAppMessageAsync = async (
  req: CustomRequest,
  res: Response,
  next: any
) => {
  try {
    const clientId = getClientId(req);
    const wpRequest = req.body as WhatsAppSendRequest;
    const client = getWhatsAppClient(clientId);

    const messageId = await client.sendMessage(wpRequest);

    return res.status(200).json({ messageId });
  } catch (err) {
    return next(err);
  }
};

export const sendWhatsAppMediaMessageAsync = async (
  req: CustomRequest,
  res: Response,
  next: any
) => {
  try {
    const clientId = getClientId(req);
    const wpRequest = req.body as WhatsAppMediaSendRequest;
    const client = getWhatsAppClient(clientId);

    const messageId = await client.sendMessageWithMedia(wpRequest);

    return res.status(200).json({ messageId });
  } catch (err) {
    return next(err);
  }
};

export const sendWhatsAppMediaFileAsync = async (
  req: CustomRequest,
  res: Response,
  next: any
) => {
  try {
    const clientId = getClientId(req);
    const client = getWhatsAppClient(clientId);

    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const { phone, message } = req.body;

    const wpRequest: WhatsAppMediaSendRequest = {
      phone,
      message,
      mimetype: req.file.mimetype,
      data: req.file.buffer.toString("base64"),
      filename: req.file.originalname,
      filesize: req.file.size,
      linkPreview: false,
    };

    const messageId = await client.sendMessageWithMedia(wpRequest);

    return res.status(200).json({ messageId });
  } catch (err) {
    return next(err);
  }
};

const getClientId = (req: CustomRequest): string => {
  // If cid is provided in query, use it; otherwise use the default one
  return (req.query.cid as string) || "default_client_id1";
};

