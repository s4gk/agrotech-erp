import { Module } from '@nestjs/common';
import { PeopleController } from './people.controller';
import { PeopleService } from './people.service';

/**
 * Directorio de personas de la organización (usuarios + trabajadores) y la
 * asignación de su teléfono de WhatsApp. PrismaService llega por el módulo
 * global; no requiere otros imports.
 */
@Module({
  controllers: [PeopleController],
  providers: [PeopleService],
})
export class PeopleModule {}
