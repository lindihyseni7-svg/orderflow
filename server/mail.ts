import { createTransport } from "nodemailer";

export const siteUrl = (process.env.SITE_URL ?? process.env.RENDER_EXTERNAL_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) ?? "http://localhost:5080").replace(/\/$/, "");
const url = process.env.SMTP_URL;
/** Without a mail server the parts that need one say so, instead of pretending. */
export const canMail = Boolean(url);
const transport = url ? createTransport(url) : null;
export async function sendMail(to: string, subject: string, text: string) {
  try { await transport?.sendMail({ from: process.env.MAIL_FROM ?? "OrderFlow <no-reply@localhost>", to, subject, text }); }
  catch (error) { console.error("The e-mail was not sent:", error instanceof Error ? error.message : error); }
}
