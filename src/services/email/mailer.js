import nodemailer from "nodemailer";
import { env } from "#src/lib/env.js";

/** @typedef {{ to: string, subject: string, text: string, html: string }} Email */

/** Mensagens "enviadas" quando SMTP_URL é `memory:`. Usado só em testes. @type {Email[]} */
export const memoryOutbox = [];

/** @type {import("nodemailer").Transporter | undefined} */
let transport;

/** @param {Email} email */
export async function sendEmail(email) {
  const { SMTP_URL, EMAIL_FROM } = env();
  if (SMTP_URL === "memory:") {
    memoryOutbox.push(email);
    return;
  }
  transport ??= nodemailer.createTransport(SMTP_URL);
  await transport.sendMail({ from: EMAIL_FROM, ...email });
}
