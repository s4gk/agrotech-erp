import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    // `omit` GLOBAL: estos campos sensibles NUNCA se seleccionan ni serializan,
    // pase lo que pase en cualquier query/endpoint (defensa en profundidad, no
    // depende de que cada service acuerde un `select`). Donde el hash SÍ se
    // necesita (verificar login, MFA) se reactiva puntualmente con `omit:{campo:false}`.
    super({
      omit: {
        user: { passwordHash: true, mfaSecret: true },
        refreshToken: { tokenHash: true },
      },
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  // Ejecuta la query con el org_id del JWT en la variable de sesión PostgreSQL
  // que activa las políticas RLS para ese tenant
  async withTenant<T>(organizationId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.$transaction(async (tx) => {
      // Parametrizado vía set_config (3er arg true = LOCAL a la transacción).
      // Evita interpolación de strings en SQL crudo.
      await tx.$executeRaw`SELECT set_config('app.current_org_id', ${organizationId}, true)`;
      return fn(tx);
    });
  }
}
