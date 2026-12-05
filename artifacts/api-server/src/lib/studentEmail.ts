import nodemailer from "nodemailer";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

interface VerificationEmail {
  email: string;
  fullName: string;
  code: string;
}

export interface AnnouncementEmailRecipient {
  email: string;
  fullName: string;
}

export interface LecturerLoginCodeEmail {
  email: string;
  fullName: string;
  code: string;
  signInTime: Date;
  expiresAt: Date;
}

export type EmailDeliveryStatus =
  | "sent"
  | "partial"
  | "failed"
  | "not_configured"
  | "no_recipients";

export interface EmailDeliveryResult {
  status: EmailDeliveryStatus;
  sent: number;
  failed: number;
  error?: string;
}

function getSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.replace(/\s+/g, "");
  const port = Number(process.env.SMTP_PORT ?? "587");
  const secureValue = process.env.SMTP_SECURE?.trim().toLowerCase();
  const configuredFrom = process.env.SMTP_FROM?.trim() || user;
  const fromMatch = /^(.*?)<([^<>]+)>$/.exec(configuredFrom);
  const fromAddress = fromMatch?.[2]?.trim() || configuredFrom;
  const fromName =
    process.env.SMTP_FROM_NAME?.trim() ||
    fromMatch?.[1]?.trim().replace(/^"|"$/g, "") ||
    "Rollcallgo";

  if (
    !host ||
    !user ||
    !pass ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    (secureValue && secureValue !== "true" && secureValue !== "false")
  ) {
    return null;
  }

  return {
    host,
    port,
    secure: secureValue ? secureValue === "true" : port === 465,
    user,
    pass,
    from: { name: fromName, address: fromAddress },
  };
}

function getBrevoConfig() {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  if (!apiKey) return null;
  const rawFrom =
    process.env.BREVO_FROM?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    process.env.SMTP_USER?.trim();
  if (!rawFrom) return null;
  const fromMatch = /^(.*?)<([^<>]+)>$/.exec(rawFrom);
  const email = fromMatch?.[2]?.trim() || rawFrom;
  const name =
    process.env.SMTP_FROM_NAME?.trim() ||
    fromMatch?.[1]?.trim().replace(/^"|"$/g, "") ||
    "Rollcallgo";
  return { apiKey, sender: { name, email } };
}

function getResendConfig() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return null;
  const fromAddress =
    process.env.RESEND_FROM?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    process.env.SMTP_USER?.trim() ||
    "onboarding@resend.dev";
  const fromName = process.env.SMTP_FROM_NAME?.trim() || "Rollcallgo";
  const from = fromAddress.includes("<")
    ? fromAddress
    : `${fromName} <${fromAddress}>`;
  return { apiKey, from };
}

function createSmtpTransporter(config: NonNullable<ReturnType<typeof getSmtpConfig>>) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: !config.secure,
    auth: { user: config.user, pass: config.pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
}

export function hasEmailDeliverySettings(): boolean {
  return Boolean(
    process.env.BREVO_API_KEY?.trim() ||
      process.env.RESEND_API_KEY?.trim() ||
      process.env.SMTP_HOST?.trim() ||
      process.env.SMTP_USER?.trim() ||
      process.env.SMTP_PASS,
  );
}

export function hasStudentEmailDeliverySettings(): boolean {
  return hasEmailDeliverySettings();
}

export function isEmailDeliveryConfigured(): boolean {
  return (
    getBrevoConfig() !== null ||
    getResendConfig() !== null ||
    getSmtpConfig() !== null
  );
}

export function isStudentEmailDeliveryConfigured(): boolean {
  return isEmailDeliveryConfigured();
}

export function renderEmailTemplate(
  template: string,
  values: Record<string, string>,
): string {
  return template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (placeholder, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? values[key]! : placeholder,
  );
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character]!;
  });
}

function logoAttachment() {
  const path = [
    resolve(process.cwd(), "public", "rollcallgo-logo.png"),
    resolve(process.cwd(), "..", "..", "public", "rollcallgo-logo.png"),
  ].find(existsSync);
  if (!path) {
    throw new Error("The Rollcallgo email logo is missing.");
  }
  return {
    filename: "rollcallgo-logo.png",
    path,
    cid: "rollcallgo-logo",
  };
}

function renderBrandedEmailHtml(
  title: string,
  content: string,
  includeCidLogo = true,
): string {
  const logoHtml = includeCidLogo
    ? `<img src="cid:rollcallgo-logo" width="40" height="40" alt="Rollcallgo" style="display:inline-block;vertical-align:middle;border:0;">
          <span style="display:inline-block;vertical-align:middle;margin-left:10px;color:#171717;font-size:19px;font-weight:700;">Rollcallgo</span>`
    : `<span style="display:inline-block;vertical-align:middle;color:#171717;font-size:19px;font-weight:700;">Rollcallgo</span>`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:24px 12px;background:#ffffff;color:#171717;font-family:Arial,Helvetica,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(title)}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;">
      <tr>
        <td style="padding:8px 0 20px;border-bottom:1px solid #e5e5e5;">
          ${logoHtml}
        </td>
      </tr>
      <tr>
        <td style="padding:28px 0 20px;color:#262626;font-size:15px;line-height:1.65;">${content}</td>
      </tr>
      <tr>
        <td style="padding:16px 0 0;border-top:1px solid #e5e5e5;color:#737373;font-size:12px;line-height:1.6;">
          This is an automated Rollcallgo message. Replies are not monitored.
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function formatGhanaTime(date: Date): string {
  const formatted = new Intl.DateTimeFormat("en-GH", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Africa/Accra",
  }).format(date);
  return `${formatted} (Africa/Accra)`;
}

async function deliverEmail({
  to,
  subject,
  text,
  contentHtml,
}: {
  to: string;
  subject: string;
  text: string;
  contentHtml: string;
}): Promise<void> {
  const brevo = getBrevoConfig();
  if (brevo) {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": brevo.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: brevo.sender,
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: renderBrandedEmailHtml(subject, contentHtml, false),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(
        `Brevo email delivery failed (${response.status}): ${errorText || response.statusText}`,
      );
    }
    return;
  }

  const resend = getResendConfig();
  if (resend) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resend.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: resend.from,
        to: [to],
        subject,
        text,
        html: renderBrandedEmailHtml(subject, contentHtml, false),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(
        `Resend email delivery failed (${response.status}): ${errorText || response.statusText}`,
      );
    }
    return;
  }

  const config = getSmtpConfig();
  if (!config) {
    throw new Error("Email delivery settings are incomplete or invalid.");
  }
  const transporter = createSmtpTransporter(config);
  const result = await transporter.sendMail({
    from: config.from,
    to,
    subject,
    text,
    html: renderBrandedEmailHtml(subject, contentHtml, true),
    attachments: [logoAttachment()],
  });
  const accepted = result.accepted.some((recipient) => {
    const address =
      typeof recipient === "string" ? recipient : recipient.address;
    return address.toLowerCase() === to.trim().toLowerCase();
  });
  if (!accepted) {
    throw new Error("SMTP server did not accept the email recipient.");
  }
}

export async function sendInstitutionalAnnouncementEmails(
  recipients: AnnouncementEmailRecipient[],
  title: string,
  message: string | ((recipient: AnnouncementEmailRecipient) => string),
): Promise<{ sent: number; failed: number }> {
  if (!isEmailDeliveryConfigured()) {
    throw new Error("Email delivery settings are incomplete or invalid.");
  }
  let sent = 0;
  let failed = 0;
  for (let offset = 0; offset < recipients.length; offset += 5) {
    const batch = recipients.slice(offset, offset + 5);
    const results = await Promise.allSettled(
      batch.map((recipient) => {
        const recipientMessage =
          typeof message === "string" ? message : message(recipient);
        return deliverEmail({
          to: recipient.email,
          subject: title,
          text: `Hello ${recipient.fullName},\n\n${recipientMessage}`,
          contentHtml: `<p style="margin:0 0 16px;">Hello ${escapeHtml(recipient.fullName)},</p><p style="margin:0;">${escapeHtml(recipientMessage).replace(/\r?\n/g, "<br>")}</p>`,
        });
      }),
    );
    for (const result of results) {
      if (result.status === "fulfilled") sent += 1;
      else failed += 1;
    }
  }
  return { sent, failed };
}

export async function sendNotificationEmails(
  recipients: AnnouncementEmailRecipient[],
  title: string,
  message: string | ((recipient: AnnouncementEmailRecipient) => string),
): Promise<EmailDeliveryResult> {
  if (recipients.length === 0) {
    return { status: "no_recipients", sent: 0, failed: 0 };
  }
  if (!isEmailDeliveryConfigured()) {
    return {
      status: "not_configured",
      sent: 0,
      failed: recipients.length,
      error: "SMTP email delivery is not configured.",
    };
  }

  try {
    const result = await sendInstitutionalAnnouncementEmails(
      recipients,
      title,
      message,
    );
    return {
      ...result,
      status:
        result.failed === 0
          ? "sent"
          : result.sent > 0
            ? "partial"
            : "failed",
      ...(result.failed > 0
        ? { error: `${result.failed} recipient(s) could not be emailed.` }
        : {}),
    };
  } catch (error) {
    return {
      status: "failed",
      sent: 0,
      failed: recipients.length,
      error: error instanceof Error ? error.message : "Email delivery failed.",
    };
  }
}

async function sendVerificationCodeEmail(
  { email, fullName, code }: VerificationEmail,
  subject: string,
  accountDescription: string,
  heading: string,
  noActionMessage = "Your account will not be created without verification.",
): Promise<void> {
  const safeName = escapeHtml(fullName);
  const contentHtml = `<p style="margin:0 0 8px;color:#525252;">Hello ${safeName},</p>
    <h1 style="margin:0 0 12px;color:#171717;font-size:23px;line-height:1.3;">${escapeHtml(heading)}</h1>
    <p style="margin:0 0 20px;">Enter this code to ${escapeHtml(accountDescription)}.</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e5e5e5;">
      <tr><td align="center" style="padding:18px 12px;color:#171717;font-size:30px;font-weight:700;letter-spacing:9px;">${escapeHtml(code)}</td></tr>
    </table>
    <p style="margin:18px 0 0;"><strong>This code expires in 10 minutes.</strong> Do not share it with anyone, including Rollcallgo staff.</p>
    <p style="margin:14px 0 0;color:#525252;">If you did not request this code, you can safely ignore this message. ${escapeHtml(noActionMessage)}</p>`;
  const text = [
    "Rollcallgo",
    "",
    `Hello ${fullName},`,
    "",
    `Enter this code to ${accountDescription}:`,
    "",
    code,
    "",
    "This code expires in 10 minutes.",
    "For your security, do not share it with anyone, including Rollcallgo staff.",
    `If you did not request this code, you can ignore this message. ${noActionMessage}`,
    "",
    "Rollcallgo",
    "Automated message; replies are not monitored.",
  ].join("\n");
  await deliverEmail({ to: email, subject, text, contentHtml });
}

export async function sendLecturerLoginCodeEmail({
  email,
  fullName,
  code,
  signInTime,
  expiresAt,
}: LecturerLoginCodeEmail): Promise<void> {
  const signInTimeText = formatGhanaTime(signInTime);
  const expiryTimeText = formatGhanaTime(expiresAt);
  const contentHtml = `<p style="margin:0 0 8px;color:#525252;">Hello ${escapeHtml(fullName)},</p>
    <h1 style="margin:0 0 12px;color:#171717;font-size:23px;line-height:1.3;">Confirm your sign-in</h1>
    <p style="margin:0 0 18px;">Use this one-time code to finish signing in to your lecturer account.</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e5e5e5;">
      <tr><td align="center" style="padding:18px 12px;color:#171717;font-size:30px;font-weight:700;letter-spacing:9px;">${escapeHtml(code)}</td></tr>
    </table>
    <p style="margin:18px 0 0;"><strong>Expires in five minutes</strong>, at ${escapeHtml(expiryTimeText)}. Do not share this code with anyone.</p>
    <p style="margin:14px 0 0;color:#525252;">Sign-in time: ${escapeHtml(signInTimeText)}.</p>
    <p style="margin:14px 0 0;color:#525252;">If you did not try to sign in, ignore this email and consider changing your password.</p>`;
  const text = [
    "Rollcallgo",
    "",
    `Hello ${fullName},`,
    "",
    "Use this one-time code to finish signing in to your lecturer account:",
    "",
    code,
    "",
    `This code expires in five minutes, at ${expiryTimeText}.`,
    "Do not share this code with anyone.",
    `Sign-in time: ${signInTimeText}.`,
    "",
    "If you did not try to sign in, ignore this email and consider changing your password.",
    "",
    "This is an automated Rollcallgo message. Replies are not monitored.",
  ].join("\n");
  await deliverEmail({
    to: email,
    subject: "Your Rollcallgo sign-in code",
    text,
    contentHtml,
  });
}

export async function sendStudentVerificationEmail({
  email,
  fullName,
  code,
}: VerificationEmail): Promise<void> {
  return sendVerificationCodeEmail(
    { email, fullName, code },
    "Verify your Rollcallgo student account",
    "student registration",
    "Verify your email address",
  );
}

export async function sendStudentPasswordResetEmail({
  email,
  fullName,
  code,
}: VerificationEmail): Promise<void> {
  return sendVerificationCodeEmail(
    { email, fullName, code },
    "Your Rollcallgo student password reset code",
    "student password reset",
    "Reset your password",
    "Your password will not change unless you verify this code.",
  );
}

export async function sendLecturerVerificationEmail({
  email,
  fullName,
  code,
}: VerificationEmail): Promise<void> {
  return sendVerificationCodeEmail(
    { email, fullName, code },
    "Verify your Rollcallgo lecturer account",
    "lecturer registration",
    "Verify your email address",
  );
}

export async function sendLecturerPasswordResetEmail({
  email,
  fullName,
  code,
}: VerificationEmail): Promise<void> {
  return sendVerificationCodeEmail(
    { email, fullName, code },
    "Your Rollcallgo lecturer password reset code",
    "lecturer password reset",
    "Reset your password",
  );
}
