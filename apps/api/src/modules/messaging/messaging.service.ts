import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Twilio } from 'twilio';
import { PrismaService } from '../../prisma/prisma.service';
import { SendMessageDto } from './dto/messaging.dto';

// Proveedor único Twilio para WhatsApp (card 87) y SMS fallback (card 88).
// Sin credenciales en el entorno → modo STUB: registra el mensaje en el outbox
// (MessageLog) pero no lo envía. Al configurar TWILIO_* el envío real se activa solo.
@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);
  private readonly client?: Twilio;
  private readonly waFrom?: string;
  private readonly smsFrom?: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    const sid = config.get<string>('TWILIO_ACCOUNT_SID');
    const token = config.get<string>('TWILIO_AUTH_TOKEN');
    this.waFrom = config.get<string>('TWILIO_WHATSAPP_FROM');
    this.smsFrom = config.get<string>('TWILIO_SMS_FROM');
    if (sid && token) {
      this.client = new Twilio(sid, token);
      this.logger.log('Twilio configurado: envío real habilitado');
    } else {
      this.logger.warn('Twilio sin credenciales: modo STUB (los mensajes se registran, no se envían)');
    }
  }

  get configured(): boolean {
    return !!this.client;
  }

  status() {
    return {
      configured: this.configured,
      whatsappFrom: this.waFrom ?? null,
      smsFrom: this.smsFrom ?? null,
    };
  }

  async send(organizationId: string, dto: SendMessageDto) {
    if (!this.client) {
      this.logger.debug(`STUB ${dto.channel} -> ${dto.to}: ${dto.body}`);
      return this.prisma.messageLog.create({
        data: { organizationId, channel: dto.channel, toPhone: dto.to, body: dto.body, status: 'STUB' },
      });
    }

    const from = dto.channel === 'WHATSAPP' ? `whatsapp:${this.waFrom}` : this.smsFrom;
    const to = dto.channel === 'WHATSAPP' ? `whatsapp:${dto.to}` : dto.to;
    try {
      const msg = await this.client.messages.create({ from, to, body: dto.body });
      return this.prisma.messageLog.create({
        data: {
          organizationId,
          channel: dto.channel,
          toPhone: dto.to,
          body: dto.body,
          status: 'SENT',
          providerSid: msg.sid,
        },
      });
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      this.logger.error(`Fallo al enviar ${dto.channel} a ${dto.to}: ${error}`);
      return this.prisma.messageLog.create({
        data: { organizationId, channel: dto.channel, toPhone: dto.to, body: dto.body, status: 'FAILED', error },
      });
    }
  }

  recentLogs(organizationId: string) {
    return this.prisma.messageLog.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }
}
