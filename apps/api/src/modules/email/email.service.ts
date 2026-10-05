import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
}

@Injectable()
export class EmailService implements OnModuleInit {
  private readonly logger = new Logger(EmailService.name);
  private transporter: nodemailer.Transporter | null = null;
  private from = 'noreply@agrotech.co';
  private enabled = false;

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const host = this.config.get<string>('SMTP_HOST');
    if (!host) {
      this.logger.warn('SMTP no configurado — los emails se loguearán en consola únicamente.');
      return;
    }
    // En producción, apuntar a un mailcatcher local (localhost:1025 = MailHog)
    // significa que NINGÚN correo (reset de password, alertas) sale de la máquina.
    // Lo señalamos de forma ruidosa para que no pase inadvertido en los logs.
    const isLocalHost = host === 'localhost' || host === '127.0.0.1';
    if (this.config.get<string>('NODE_ENV') === 'production' && isLocalHost) {
      this.logger.warn(
        `⚠️ SMTP_HOST=${host} en PRODUCCIÓN: los correos NO se entregarán fuera de la máquina. ` +
          'Configura un SMTP real (host/usuario/clave) en el .env.',
      );
    }
    this.from = this.config.get<string>('SMTP_FROM') ?? this.from;
    this.transporter = nodemailer.createTransport({
      host,
      port: +(this.config.get<string>('SMTP_PORT') ?? 1025),
      secure: this.config.get<string>('SMTP_SECURE') === 'true',
      auth:
        this.config.get<string>('SMTP_USER') && this.config.get<string>('SMTP_PASS')
          ? {
              user: this.config.get<string>('SMTP_USER'),
              pass: this.config.get<string>('SMTP_PASS'),
            }
          : undefined,
      ignoreTLS: this.config.get<string>('SMTP_HOST') === 'localhost',
    });
    this.enabled = true;
    this.logger.log(`SMTP listo en ${host}:${this.config.get<string>('SMTP_PORT')}`);
  }

  async send(input: SendEmailInput): Promise<{ messageId?: string; skipped?: boolean }> {
    if (!this.enabled || !this.transporter) {
      this.logger.log(
        `[email-skipped] to=${input.to} subject="${input.subject}" (SMTP no habilitado)`,
      );
      return { skipped: true };
    }
    try {
      const info = await this.transporter.sendMail({
        from: this.from,
        to: Array.isArray(input.to) ? input.to.join(',') : input.to,
        subject: input.subject,
        html: input.html,
        text: input.text ?? stripHtml(input.html),
      });
      return { messageId: info.messageId };
    } catch (err) {
      this.logger.error(`Falló envío SMTP: ${(err as Error).message}`);
      return { skipped: true };
    }
  }

  renderAlertEmail(opts: {
    title: string;
    message: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
    link?: string;
    orgName?: string;
  }): string {
    const accent =
      opts.severity === 'CRITICAL'
        ? '#dc2626'
        : opts.severity === 'WARNING'
        ? '#d97706'
        : '#16a34a';
    return `<!doctype html>
<html><head><link href="https://fonts.googleapis.com/css2?family=Onest:wght@400;600;700&display=swap" rel="stylesheet"></head><body style="margin:0;padding:24px;background:#f9fafb;font-family:Onest,system-ui,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#1f2937;">
  <div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
    <div style="padding:18px 24px;background:${accent};color:#fff;font-weight:600;font-size:14px;">
      AgriTech ERP · ${opts.severity === 'CRITICAL' ? 'Alerta crítica' : opts.severity === 'WARNING' ? 'Advertencia' : 'Notificación'}
    </div>
    <div style="padding:24px;">
      <h1 style="margin:0 0 8px 0;font-size:18px;color:#111827;">${escapeHtml(opts.title)}</h1>
      <p style="margin:0 0 18px 0;color:#374151;font-size:14px;line-height:1.5;">${escapeHtml(opts.message)}</p>
      ${
        opts.link
          ? `<a href="${escapeAttr(opts.link)}" style="display:inline-block;background:#16a34a;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-size:14px;font-weight:500;">Ver en AgriTech</a>`
          : ''
      }
    </div>
    <div style="padding:14px 24px;border-top:1px solid #f1f5f9;color:#9ca3af;font-size:11px;">
      ${opts.orgName ? `Enviado a ${escapeHtml(opts.orgName)} · ` : ''}AgriTech ERP — gestión ganadera.
    </div>
  </div>
</body></html>`;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;',
  );
}
function escapeAttr(s: string): string {
  return escapeHtml(s);
}
function stripHtml(html: string): string {
  return html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}
