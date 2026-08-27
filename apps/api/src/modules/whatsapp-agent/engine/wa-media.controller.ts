import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiExcludeController } from '@nestjs/swagger';
import { createReadStream } from 'fs';
import { WaMediaService } from './wa-media.service';

/**
 * Entrega los adjuntos que el agente manda por WhatsApp.
 *
 * Es PÚBLICO a propósito y esa es toda su superficie: Twilio descarga el
 * archivo sin credenciales, así que no hay forma de exigir un token de sesión
 * aquí. La protección es el enlace en sí — 32 bytes aleatorios con caducidad
 * corta, generados por `WaMediaService` — no un guard.
 *
 * Queda fuera de Swagger: no es una API para nadie, es un detalle del
 * transporte, y documentarla solo invita a que alguien la sondee.
 */
@ApiExcludeController()
@Controller({ path: 'wa-media', version: '1' })
export class WaMediaController {
  constructor(private readonly media: WaMediaService) {}

  @Get(':token')
  async serve(@Param('token') token: string, @Res() res: Response) {
    const found = await this.media.resolve(token);
    // Mismo error para "token mal formado", "caducado" y "no existe": distinguirlos
    // convertiría este endpoint en un oráculo para adivinar enlaces válidos.
    if (!found) throw new NotFoundException();

    res.setHeader('Content-Type', found.mimetype);
    res.setHeader('Content-Disposition', `inline; filename="${found.fileName}"`);
    // Sin caché intermedia: el enlace caduca y no debe quedar guardado en proxies.
    res.setHeader('Cache-Control', 'private, no-store');
    createReadStream(found.filePath).pipe(res);
  }
}
