import nodemailer from "nodemailer";

interface VerificationEmail {
  email: string;
  fullName: string;
  code: string;
}

export interface AnnouncementEmailRecipient {
  email: string;
  fullName: string;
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
    "Rollcallgo Student Services";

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

export function hasEmailDeliverySettings(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() ||
      process.env.SMTP_USER?.trim() ||
      process.env.SMTP_PASS,
  );
}

export function hasStudentEmailDeliverySettings(): boolean {
  return hasEmailDeliverySettings();
}

export function isEmailDeliveryConfigured(): boolean {
  return getSmtpConfig() !== null;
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

export async function sendInstitutionalAnnouncementEmails(
  recipients: AnnouncementEmailRecipient[],
  title: string,
  message: string | ((recipient: AnnouncementEmailRecipient) => string),
): Promise<{ sent: number; failed: number }> {
  const config = getSmtpConfig();
  if (!config) {
    throw new Error("SMTP settings are incomplete or invalid.");
  }
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: !config.secure,
    auth: { user: config.user, pass: config.pass },
  });
  const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character]!;
  });

  let sent = 0;
  let failed = 0;
  for (let offset = 0; offset < recipients.length; offset += 5) {
    const batch = recipients.slice(offset, offset + 5);
    const results = await Promise.allSettled(
      batch.map((recipient) => {
        const recipientMessage =
          typeof message === "string" ? message : message(recipient);
        return transporter.sendMail({
          from: config.from,
          to: recipient.email,
          subject: title,
          text: `Hello ${recipient.fullName},\n\n${recipientMessage}`,
          html: `<p>Hello ${escapeHtml(recipient.fullName)},</p><p>${escapeHtml(recipientMessage).replace(/\r?\n/g, "<br>")}</p>`,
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
  const config = getSmtpConfig();
  if (!config) {
    throw new Error("SMTP settings are incomplete or invalid.");
  }
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: !config.secure,
    auth: { user: config.user, pass: config.pass },
  });
  const safeName = fullName.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character]!;
  });

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${subject}</title>
  </head>
  <body style="margin:0;padding:0;background:#f3f4f6;color:#111827;font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f4f6;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:22px 32px;background:#111827;color:#ffffff;">
                <div style="font-size:20px;font-weight:700;letter-spacing:1px;">ROLLCALLGO</div>
                <div style="margin-top:5px;color:#d1d5db;font-size:11px;letter-spacing:1.5px;">ATTENDANCE MANAGEMENT</div>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 8px;color:#4b5563;font-size:15px;">Hello ${safeName},</p>
                <h1 style="margin:0 0 12px;color:#111827;font-size:24px;line-height:1.3;">${heading}</h1>
                <p style="margin:0 0 24px;color:#4b5563;font-size:15px;line-height:1.6;">Enter this code to ${accountDescription}.</p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f4f6;border:1px solid #e5e7eb;border-radius:12px;">
                  <tr>
                    <td align="center" style="padding:20px 12px;color:#111827;font-size:32px;font-weight:700;letter-spacing:10px;">${code}</td>
                  </tr>
                </table>
                <p style="margin:22px 0 0;color:#4b5563;font-size:14px;line-height:1.6;"><strong>This code expires in 10 minutes.</strong> For your security, do not share it with anyone, including Rollcallgo staff.</p>
                <p style="margin:16px 0 0;color:#6b7280;font-size:13px;line-height:1.6;">If you did not request this code, you can safely ignore this message. ${noActionMessage}</p>
                <hr style="margin:28px 0 18px;border:0;border-top:1px solid #e5e7eb;">
                <p style="margin:0;color:#6b7280;font-size:12px;line-height:1.6;">Rollcallgo Student Services<br>This is an automated message; replies are not monitored.</p>
              </td>
            </tr>
          </table>
          <p style="margin:18px 0 0;color:#9ca3af;font-size:11px;">Secure attendance, made simple.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  const text = [
    "ROLLCALLGO | ATTENDANCE MANAGEMENT",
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
    "Rollcallgo Student Services",
    "Automated message; replies are not monitored.",
  ].join("\n");
  const result = await transporter.sendMail({
    from: config.from,
    to: email,
    subject,
    text,
    html,
  });
  const accepted = result.accepted.some((recipient) => {
    const address =
      typeof recipient === "string" ? recipient : recipient.address;
    return address.toLowerCase() === email.trim().toLowerCase();
  });
  if (!accepted) {
    throw new Error("SMTP server did not accept the verification email recipient.");
  }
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
