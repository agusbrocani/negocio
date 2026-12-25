import nodemailer from 'nodemailer';
import { config } from './config.js';

const transporte = nodemailer.createTransport({
  host: config.smtp.host,
  port: config.smtp.port,
  secure: config.smtp.secure,
  auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
});

export async function enviarMail(para: string, asunto: string, cuerpo: string): Promise<void> {
  await transporte.sendMail({ from: config.smtp.from, to: para, subject: asunto, text: cuerpo });
}
