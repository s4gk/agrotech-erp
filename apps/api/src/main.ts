import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const cookieParser = require('cookie-parser') as (options?: import('cookie-parser').CookieParseOptions) => import('express').RequestHandler;
import helmet from 'helmet';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

// Serializar BigInt (p.ej. globalPosition del event store) como string en respuestas JSON.
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString();
};

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);

  // Security headers
  app.use(helmet());
  app.use(cookieParser());

  // El límite de express por defecto son 100 kB, y con eso la importación de
  // hato se cae con un 413 en cuanto el archivo pasa de unos 1.500 animales
  // (y un .xlsx viaja en base64, que infla un 33%). Lo mismo valía para las
  // fotos y firmas de las actas. 12 MB da margen sin abrir la puerta de par en
  // par; el throttler global sigue limitando cuántas de estas se pueden mandar.
  app.useBodyParser('json', { limit: '12mb' });
  app.useBodyParser('urlencoded', { limit: '12mb', extended: true });

  // Los archivos subidos (fotos/firmas de peritajes = PII, fotos del ganado) NO
  // se sirven más como estáticos bajo /uploads. El antiguo gate sólo exigía un
  // refresh_token válido (cualquier usuario autenticado podía leer archivos de
  // OTRA organización conociendo el path). Ahora se sirven por endpoints Nest
  // autenticados y aislados por tenant:
  //   GET /api/v1/peritajes/:id/files/:kind/:filename
  //   GET /api/v1/farms/:farmId/animals/:id/photos/:filename
  // (ver FileAccessGuard). Aquí no se monta nada estático.

  // CORS — lista blanca explícita de orígenes permitidos.
  //
  // No es solo el sitio web: la app empaquetada con Capacitor NO se sirve desde
  // el servidor, sino desde un origen local del propio dispositivo
  // (`https://localhost` en Android, `capacitor://localhost` en iOS). Con un
  // único origen configurado, toda petición desde la app instalada se rechazaba
  // y la pantalla mostraba "error del servidor" sin más pista.
  //
  // Se mantiene la lista blanca en vez de reflejar el origen recibido: eso
  // último, con `credentials: true`, equivale a no tener CORS.
  const origenesPermitidos = [
    config.get<string>('FRONTEND_URL') ?? 'http://localhost:5173',
    // App nativa (Capacitor). Son orígenes del dispositivo, no direcciones
    // públicas: nadie puede reclamarlos desde internet.
    'https://localhost',
    'capacitor://localhost',
    // Desarrollo local con Vite.
    'http://localhost:5173',
    ...(config.get<string>('CORS_EXTRA_ORIGINS') ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  ];

  app.enableCors({
    origin: (origin, callback) => {
      // Sin cabecera Origin (curl, apps nativas sin webview, health checks):
      // no hay nada que proteger, CORS solo aplica a peticiones de navegador.
      if (!origin) return callback(null, true);
      if (origenesPermitidos.includes(origin)) return callback(null, true);
      console.warn(`[cors] origen rechazado: ${origin}`);
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  // API versioning
  app.enableVersioning({ type: VersioningType.URI });
  app.setGlobalPrefix('api', { exclude: ['metrics', 'healthz'] });

  // Global pipes, filters e interceptors
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());

  // Swagger (solo en dev/staging)
  if (config.get('NODE_ENV') !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('AgriTech ERP API')
      .setDescription('API del sistema de gestión ganadera AgriTech ERP')
      .setVersion('1.0')
      .addBearerAuth()
      .addCookieAuth('refresh_token')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  const port = config.get<number>('API_PORT') ?? 3000;
  // Bind sólo a loopback: la API no debe quedar expuesta en 0.0.0.0. El acceso
  // externo pasa por el reverse proxy (mismo origen que el frontend).
  await app.listen(port, '127.0.0.1');
  console.log(`🚀 AgriTech API running on http://localhost:${port}/api`);
  console.log(`📚 Swagger docs: http://localhost:${port}/api/docs`);
}

bootstrap();
