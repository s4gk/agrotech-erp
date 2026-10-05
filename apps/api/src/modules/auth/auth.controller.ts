import {
  Controller,
  Post,
  Patch,
  Get,
  Body,
  Res,
  Req,
  HttpCode,
  HttpStatus,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import {
  RegisterResponseDto,
  LoginResponseDto,
  RefreshResponseDto,
  MfaStatusResponseDto,
  MfaSetupResponseDto,
  MfaToggleResponseDto,
  OkResponseDto,
  ProfileResponseDto,
} from './dto/responses/auth.response';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from './interfaces/jwt-payload.interface';

const COOKIE_NAME = 'refresh_token';
const COOKIE_OPTIONS = {
  httpOnly: true,
  // Secure se activa con COOKIE_SECURE=true (cuando hay TLS delante). El deploy
  // actual es HTTP plano, por eso el default es false; documentado en .env.example.
  secure: process.env.COOKIE_SECURE === 'true',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 días
};

@ApiTags('Auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) // anti-enumeración/abuso: 5 intentos/min
  @ApiOperation({ summary: 'Registrar nuevo usuario' })
  @ApiCreatedResponse({ type: RegisterResponseDto })
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) // anti brute-force: 5 intentos/min
  @ApiOperation({ summary: 'Iniciar sesión. Si el usuario tiene MFA activo y no envió código, devuelve {mfaRequired:true}.' })
  @ApiOkResponse({ type: LoginResponseDto })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const userAgent = req.headers['user-agent'] ?? '';
    const result = await this.authService.login(dto, userAgent);

    // El usuario tiene MFA activo y no envió código: pedirlo sin emitir tokens
    if ('mfaRequired' in result) {
      return { mfaRequired: true };
    }

    const { accessToken, refreshToken, needsOnboarding, user, organizationId, country, role } = result;

    // App nativa (opt-in explícito): el refresh va en el cuerpo y NO se pone la
    // cookie. Ponerla también dejaría dos copias del mismo token, y la primera
    // que rotara invalidaría la otra: el teléfono quedaría deslogueado al azar.
    if (dto.client === 'native') {
      return { accessToken, refreshToken, needsOnboarding, user, organizationId, country, role };
    }

    res.cookie(COOKIE_NAME, refreshToken, COOKIE_OPTIONS);
    return { accessToken, needsOnboarding, user, organizationId, country, role };
  }

  @Get('mfa/status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Estado de MFA del usuario actual' })
  @ApiOkResponse({ type: MfaStatusResponseDto })
  mfaStatus(@CurrentUser() user: JwtPayload) {
    return this.authService.mfaStatus(user.sub);
  }

  @Post('mfa/setup')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Generar secreto MFA + QR (no activa todavía)' })
  @ApiOkResponse({ type: MfaSetupResponseDto })
  mfaSetup(@CurrentUser() user: JwtPayload) {
    return this.authService.mfaSetup(user.sub, user.role);
  }

  @Post('mfa/enable')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Activar MFA verificando un código' })
  @ApiOkResponse({ type: MfaToggleResponseDto })
  mfaEnable(@CurrentUser() user: JwtPayload, @Body('code') code: string) {
    return this.authService.mfaEnable(user.sub, code);
  }

  @Post('mfa/disable')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Desactivar MFA verificando un código' })
  @ApiOkResponse({ type: MfaToggleResponseDto })
  mfaDisable(@CurrentUser() user: JwtPayload, @Body('code') code: string) {
    return this.authService.mfaDisable(user.sub, code);
  }

  @Post('password/forgot')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) // anti-enumeración/abuso: 5/min
  @ApiOperation({ summary: 'Solicitar enlace de recuperación de contraseña' })
  @ApiOkResponse({ type: OkResponseDto })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email);
  }

  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) // anti fuerza-bruta del token: 5/min
  @ApiOperation({ summary: 'Restablecer contraseña con el token recibido por correo' })
  @ApiOkResponse({ type: OkResponseDto })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.token, dto.password);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Ficha del usuario actual' })
  @ApiOkResponse({ type: ProfileResponseDto })
  me(@CurrentUser() user: JwtPayload) {
    return this.authService.me(user.sub);
  }

  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cambiar nombre y teléfono propios' })
  @ApiOkResponse({ type: ProfileResponseDto })
  updateProfile(@CurrentUser() user: JwtPayload, @Body() dto: UpdateProfileDto) {
    return this.authService.updateProfile(user.sub, dto);
  }

  @Post('password/change')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  // Mismo tope que el login: quien está probando la contraseña vieja a ciegas
  // desde una sesión robada tiene el mismo límite que quien la prueba de fuera.
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Cambiar la propia contraseña sabiendo la actual' })
  @ApiOkResponse({ type: OkResponseDto })
  changePassword(@CurrentUser() user: JwtPayload, @Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(user.sub, dto.currentPassword, dto.newPassword);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Renovar access token. Web: refresh token de la cookie. App nativa: refresh token en el cuerpo (se devuelve rotado en el cuerpo).',
  })
  @ApiOkResponse({ type: RefreshResponseDto })
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Token en el cuerpo = app nativa. La rotación (jti, revocación atómica,
    // revalidación de membresía) es la MISMA del service; solo cambia el
    // transporte. El nuevo token vuelve por donde llegó el viejo.
    //
    // Al revés NO: un token que llegó por cookie nunca se devuelve en el
    // cuerpo, aunque alguien lo pida. Si no, un XSS en la web podría canjear
    // la cookie httpOnly por un refresh legible y sacarlo del navegador.
    if (dto?.refreshToken) {
      const { accessToken, refreshToken } = await this.authService.refresh(dto.refreshToken);
      return { accessToken, refreshToken };
    }

    const token = req.cookies?.[COOKIE_NAME] as string | undefined;
    // En modo passthrough NO debemos escribir la respuesta a mano (causa
    // doble-envío ERR_HTTP_HEADERS_SENT). Lanzamos y deja que el filtro responda.
    if (!token) throw new UnauthorizedException('No refresh token');

    const { accessToken, refreshToken } = await this.authService.refresh(token);
    res.cookie(COOKIE_NAME, refreshToken, COOKIE_OPTIONS);
    return { accessToken };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cerrar sesión y revocar refresh token (cookie o, en la app nativa, cuerpo)' })
  @ApiNoContentResponse({ description: 'Sesión cerrada exitosamente' })
  async logout(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = dto?.refreshToken ?? (req.cookies?.[COOKIE_NAME] as string | undefined);
    if (token) await this.authService.logout(token);
    res.clearCookie(COOKIE_NAME, { ...COOKIE_OPTIONS, maxAge: 0 });
  }
}
