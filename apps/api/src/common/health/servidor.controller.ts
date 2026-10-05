import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Public } from '../decorators/public.decorator';

/**
 * «¿Esto es un servidor de AgriTech?». Lo pregunta la app del teléfono al
 * elegir servidor (código, QR o dirección) ANTES de guardarlo: sin esto, una
 * dirección mal copiada se guardaba y el ganadero veía «error del servidor» en
 * la pantalla de entrar sin saber que el problema era la dirección.
 *
 * Público y sin datos: ni el nombre de la organización ni nada que sirva para
 * saber de quién es el servidor.
 */
@ApiTags('Health')
@Controller({ path: 'servidor', version: '1' })
export class ServidorController {
  @Get()
  @Public()
  @ApiOperation({ summary: 'Identificación del servidor para la app móvil' })
  identificar() {
    return { app: 'agrotech-erp', api: 1 };
  }
}
