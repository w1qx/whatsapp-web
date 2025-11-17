import { Response } from "express";
import { getWhatsAppClient } from "../clients/whatsapp.client";
import { CustomRequest } from "../models/custom-request.model";
import QRCode from "qrcode";
import { WhatsAppSendRequest } from "../models/requests/whatsapp-send.requests.model";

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

const getClientId = (req: CustomRequest): string => {
  const cidFromQuery = (req.query.cid as string) || "default";
  return `${cidFromQuery}_${req.ClientId}`;
};

