import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpException');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: unknown = 'Internal server error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      message =
        typeof res === 'object' && res && 'message' in res
          ? (res as { message: unknown }).message
          : res;
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      // Mapear errores conocidos de Prisma a códigos HTTP con sentido.
      switch (exception.code) {
        case 'P2002': // unique constraint
          status = HttpStatus.CONFLICT;
          message = 'Registro duplicado (viola una restricción de unicidad)';
          break;
        case 'P2025': // record not found
          status = HttpStatus.NOT_FOUND;
          message = 'Registro no encontrado';
          break;
        case 'P2003': // FK constraint
          status = HttpStatus.CONFLICT;
          message = 'Operación inválida: referencia a un registro inexistente o en uso';
          break;
        default:
          status = HttpStatus.BAD_REQUEST;
          message = 'Error de base de datos';
      }
    }

    // Loguear SIEMPRE lo que no sea un 4xx esperado: antes los 500 desaparecían
    // sin rastro (imposible diagnosticar en producción).
    if (status >= 500) {
      const stack = exception instanceof Error ? exception.stack : String(exception);
      this.logger.error(`${request.method} ${request.url} -> ${status}`, stack);
    }

    response.status(status).json({
      statusCode: status,
      message,
      error: HttpStatus[status] ?? 'Unknown',
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}
