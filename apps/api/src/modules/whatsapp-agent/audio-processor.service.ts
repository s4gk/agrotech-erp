import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Error de transcripción: el orquestador lo traduce a un mensaje amigable. */
export class TranscriptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TranscriptionError';
  }
}

/**
 * Speech-to-Text. Dos pasos:
 *   1. Descargar el adjunto de audio desde Twilio (la MediaUrl exige auth Basic
 *      con SID:AUTH_TOKEN; no es pública).
 *   2. Enviarlo a OpenAI Whisper (`/v1/audio/transcriptions`) forzando
 *      idioma español para mejorar la precisión con tecnicismos ganaderos.
 *
 * Usamos `fetch`/`FormData`/`Blob` nativos de Node 20 para no añadir el SDK de
 * OpenAI como dependencia. Si prefieres el SDK, este servicio es el único punto
 * a cambiar.
 */
@Injectable()
export class AudioProcessorService {
  private readonly logger = new Logger(AudioProcessorService.name);
  private readonly twilioAuthHeader?: string;
  private readonly openaiKey?: string;
  private readonly sttModel: string;

  constructor(config: ConfigService) {
    const sid = config.get<string>('TWILIO_ACCOUNT_SID');
    const token = config.get<string>('TWILIO_AUTH_TOKEN');
    if (sid && token) {
      this.twilioAuthHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;
    }
    this.openaiKey = config.get<string>('OPENAI_API_KEY');
    this.sttModel = config.get<string>('OPENAI_STT_MODEL') ?? 'whisper-1';
  }

  /** Descarga el audio y devuelve la transcripción en texto plano. */
  async transcribe(mediaUrl: string, contentType?: string): Promise<string> {
    if (!this.openaiKey) {
      throw new TranscriptionError('OPENAI_API_KEY no configurada');
    }
    const audio = await this.download(mediaUrl);
    return this.runWhisper(audio, contentType ?? 'audio/ogg');
  }

  private async download(mediaUrl: string): Promise<ArrayBuffer> {
    if (!this.twilioAuthHeader) {
      throw new TranscriptionError('Credenciales de Twilio ausentes para descargar el audio');
    }
    const res = await fetch(mediaUrl, {
      headers: { Authorization: this.twilioAuthHeader },
    });
    if (!res.ok) {
      throw new TranscriptionError(`Descarga de audio falló (HTTP ${res.status})`);
    }
    return res.arrayBuffer();
  }

  private async runWhisper(audio: ArrayBuffer, contentType: string): Promise<string> {
    const form = new FormData();
    const ext = this.extensionFor(contentType);
    form.append('file', new Blob([audio], { type: contentType }), `nota.${ext}`);
    form.append('model', this.sttModel);
    form.append('language', 'es');
    form.append('response_format', 'json');

    const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.openaiKey}` },
      body: form,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new TranscriptionError(`Whisper respondió HTTP ${res.status}: ${detail.slice(0, 200)}`);
    }

    const data = (await res.json()) as { text?: string };
    const text = (data.text ?? '').trim();
    if (!text) {
      throw new TranscriptionError('Transcripción vacía');
    }
    this.logger.debug(`Transcripción (${text.length} chars): "${text.slice(0, 120)}…"`);
    return text;
  }

  private extensionFor(contentType: string): string {
    const map: Record<string, string> = {
      'audio/ogg': 'ogg',
      'audio/opus': 'ogg',
      'audio/mpeg': 'mp3',
      'audio/mp4': 'm4a',
      'audio/amr': 'amr',
      'audio/wav': 'wav',
      'audio/x-wav': 'wav',
    };
    return map[contentType.split(';')[0].trim()] ?? 'ogg';
  }
}
