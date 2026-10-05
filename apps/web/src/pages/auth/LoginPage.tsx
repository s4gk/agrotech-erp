import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Beef,
  Eye,
  EyeOff,
  Lock,
  ArrowLeft,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import axios from 'axios';
import { API_BASE, apiClient, fijarServidor, servidorPersonalizado } from '@/lib/api-client';
import { useAuthStore } from '@/store/auth.store';
import { necesitaElegirServidor } from '@/lib/servidor';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';

const schema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(8, 'Mínimo 8 caracteres'),
  mfaCode: z.string().optional(),
});

type FormData = z.infer<typeof schema>;

/**
 * Mensaje de error del login.
 *
 * Distingue "no llegué al servidor" de "el servidor me contestó mal", que son
 * problemas completamente distintos y antes caían en el mismo comodín
 * ("Error del servidor, intenta de nuevo"). Ese mensaje aparecía igual con el
 * servidor caído, sin señal, con CORS bloqueado o con un 500 — y no daba una
 * sola pista de por dónde empezar a mirar. Diagnosticar la app instalada se
 * volvió adivinar.
 */
function loginErrorMessage(error: unknown, mfaStep: boolean): string {
  if (mfaStep) return 'Código de verificación de 6 dígitos inválido';

  if (!axios.isAxiosError(error)) return 'Error inesperado, intenta de nuevo';

  const status = error.response?.status;

  // Sin respuesta: la petición ni siquiera llegó a contestarse. Es lo que pasa
  // sin señal, con el servidor apagado, con el puerto bloqueado por la red
  // móvil, o cuando el navegador corta la petición (CORS, contenido mixto).
  if (!error.response) {
    const destino = apiClient.defaults.baseURL ?? '(sin configurar)';
    if (error.code === 'ECONNABORTED') {
      return `El servidor tardó demasiado en responder.\nDestino: ${destino}`;
    }
    return (
      'No se pudo contactar el servidor. Revisa tu conexión.\n' +
      `Destino: ${destino}\n` +
      `Detalle: ${error.code ?? error.message}`
    );
  }

  if (status === 429) return 'Demasiados intentos, espera un momento';
  if (status === 401) return 'Correo o contraseña incorrectos';
  if (status === 403) return 'El servidor rechazó la petición (403).';
  if (status !== undefined && status >= 500) {
    return `El servidor falló (${status}). Intenta de nuevo.`;
  }
  return `Respuesta inesperada del servidor (${status}).`;
}

interface LoginData {
  accessToken?: string;
  needsOnboarding?: boolean;
  user?: { id: string; email: string; firstName: string; lastName: string };
  organizationId?: string | null;
  country?: string | null;
  role?: string;
  mfaRequired?: boolean;
}

/**
 * Ajuste de la dirección del servidor.
 *
 * Existe porque la app instalada no siempre puede alcanzar la dirección con la
 * que se compiló: una IP con puerto alto la bloquean muchas redes móviles, y la
 * dirección definitiva (el dominio con HTTPS) todavía no existe. Sin esto, cada
 * cambio de servidor obliga a recompilar el APK y reinstalarlo.
 *
 * Solo se muestra en la app empaquetada: en la web el API va por el mismo
 * origen y no hay nada que configurar.
 *
 * Y dentro del APK, solo tras cinco toques en el logo (ver `useToquesEnElLogo`).
 * La razón es lo que pasaba antes: la primera pantalla que ve un ganadero, bajo
 * el botón de entrar, tenía una línea que decía «Servidor · http://89.117…».
 * Nadie que abre una aplicación para apuntar un pesaje sabe qué es eso, y lo
 * que no se entiende en una pantalla de acceso se lee como un error. El que sí
 * lo necesita —quien instala el APK en la finca— sabe dónde tocar.
 */
function AjusteServidor({ visible }: { visible: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [valor, setValor] = useState(API_BASE);

  // En la web la base es relativa; ahí este control sobra y solo confundiría.
  if (API_BASE.startsWith('/')) return null;
  // Con una dirección ya cambiada a mano se muestra siempre: si no, quien la
  // dejó mal no tendría manera de volver atrás salvo reinstalando.
  if (!visible && !servidorPersonalizado()) return null;

  return (
    <div className="mt-4 border-t border-border pt-3">
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        className="flex w-full items-center justify-between text-sm text-muted-foreground hover:text-foreground"
      >
        <span>Servidor</span>
        <span className="truncate pl-2 font-mono">{API_BASE}</span>
      </button>

      {abierto && (
        <div className="mt-2 space-y-2">
          <Input
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            placeholder="https://servidor/api/v1"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="h-10 text-sm font-mono"
          />
          <div className="flex gap-2">
            <Button
              type="button"
              className="h-9 flex-1 text-sm"
              onClick={() => fijarServidor(valor)}
              disabled={!valor.trim() || valor.trim() === API_BASE}
            >
              Guardar y recargar
            </Button>
            {servidorPersonalizado() && (
              <Button
                type="button"
                variant="outline"
                className="h-9 text-sm"
                onClick={() => fijarServidor(null)}
              >
                Restablecer
              </Button>
            )}
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Cambia esto solo si te lo indicaron. Debe terminar en <code>/api/v1</code>.{' '}
            <Link to="/servidor" className="text-primary underline-offset-2 hover:underline">
              Elegir con QR o código
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * Cinco toques seguidos en el logo destapan el ajuste del servidor.
 *
 * La cuenta se reinicia si pasan más de dos segundos entre toque y toque: así
 * un par de toques sueltos de alguien que está probando la pantalla no acaban
 * sumando con los de mañana. Es el gesto de siempre en las aplicaciones que
 * esconden ajustes de técnico, y no hace falta explicarlo a quien lo necesita.
 */
const TOQUES_NECESARIOS = 5;
const VENTANA_ENTRE_TOQUES_MS = 2000;

function useToquesEnElLogo(): { desbloqueado: boolean; tocar: () => void; faltan: number } {
  const [toques, setToques] = useState(0);
  const ultimo = useRef(0);

  const tocar = () => {
    const ahora = Date.now();
    const seguido = ahora - ultimo.current < VENTANA_ENTRE_TOQUES_MS;
    ultimo.current = ahora;
    setToques((n) => (seguido ? n + 1 : 1));
  };

  return {
    desbloqueado: toques >= TOQUES_NECESARIOS,
    tocar,
    // Solo se avisa a partir del tercero: antes sería delatar el gesto a
    // cualquiera que toque el logo dos veces sin querer.
    faltan: toques >= 3 && toques < TOQUES_NECESARIOS ? TOQUES_NECESARIOS - toques : 0,
  };
}

export function LoginPage() {
  // App instalada sin servidor elegido: primero «¿a qué finca te conectas?».
  if (necesitaElegirServidor()) return <Navigate to="/servidor" replace />;
  return <LoginForm />;
}

function LoginForm() {
  const navigate = useNavigate();
  const { setAccessToken, setUser, setOrganization, setCountry, setRole } = useAuthStore();
  const [mfaStep, setMfaStep] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const logo = useToquesEnElLogo();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const mutation = useMutation({
    mutationFn: (data: FormData) =>
      apiClient.post<{ data: LoginData }>('/auth/login', data),
    onSuccess: (res) => {
      const d = res.data.data;
      if (d.mfaRequired) {
        setMfaStep(true);
        return;
      }
      setAccessToken(d.accessToken!);
      if (d.user) setUser(d.user);
      if (d.organizationId) setOrganization(d.organizationId);
      setCountry(d.country ?? null);
      if (d.role) setRole(d.role as Parameters<typeof setRole>[0]);
      if (d.needsOnboarding) navigate('/onboarding');
      else navigate('/dashboard');
    },
  });

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-12 bg-background overflow-hidden">
      {/* Columna Izquierda: Formulario de Login */}
      <div className="lg:col-span-6 flex flex-col justify-center px-6 py-12 sm:px-12 xl:px-20 bg-background relative z-10">
        <div className="mx-auto w-full max-w-md">
          {/* Logo y Encabezado */}
          <div className="mb-10">
            <div className="flex items-center gap-3 mb-4">
              {/* El logo es la puerta trasera del ajuste de servidor: cinco
                  toques. Sin aria-label ni title a propósito — es un gesto de
                  técnico, no una función de la pantalla. */}
              <button
                type="button"
                onClick={logo.tocar}
                tabIndex={-1}
                className="flex h-10 w-10 shrink-0 cursor-default items-center justify-center rounded-xl bg-primary-500/10 dark:bg-primary-500/10 text-primary-600 dark:text-primary-400 ring-1 ring-primary-500/20 shadow-sm shadow-primary-500/5"
              >
                <Beef className="h-5 w-5" />
              </button>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-foreground">AgriTech ERP</h1>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-widest leading-none">Gestión ganadera inteligente</p>
              </div>
            </div>
            
            {mfaStep ? (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-foreground">
                  <button
                    onClick={() => setMfaStep(false)}
                    className="p-1 -ml-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shrink-0"
                    type="button"
                    aria-label="Volver a escribir el correo y la contraseña"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <h2 className="text-xl font-bold tracking-tight">Verificación de Identidad</h2>
                </div>
                <p className="text-sm text-muted-foreground pl-7">
                  Se requiere un código de verificación para cuentas con protección activa.
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <h2 className="text-2xl font-bold tracking-tight text-foreground">¡Bienvenido de nuevo!</h2>
                <p className="text-sm text-muted-foreground">
                  Ingresa tus credenciales para acceder a la gestión de tu hato.
                </p>
              </div>
            )}
          </div>

          {/* Formulario */}
          <form onSubmit={handleSubmit((data) => mutation.mutate(data))} className="space-y-5">
            {!mfaStep ? (
              <>
                <Field label="Correo electrónico" error={errors.email?.message}>
                  <Input
                    {...register('email')}
                    type="email"
                    placeholder="juan@finca.co"
                    className="h-11 px-4 border-border rounded-lg focus-visible:ring-primary-500"
                  />
                </Field>

                <Field label="Contraseña" error={errors.password?.message}>
                  <div className="relative">
                    <Input
                      {...register('password')}
                      type={showPassword ? 'text' : 'password'}
                      placeholder="••••••••"
                      className="h-11 pl-4 pr-11 border-border rounded-lg focus-visible:ring-primary-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute top-1/2 right-3 -translate-y-1/2 p-1.5 rounded-lg text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </Field>

                <div className="flex items-center justify-end">
                  <Link
                    to="/forgot-password"
                    className="text-sm font-bold text-primary-600 dark:text-primary-400 hover:underline"
                  >
                    ¿Olvidaste tu contraseña?
                  </Link>
                </div>
              </>
            ) : (
              <Field label="Código de autenticación" error={errors.mfaCode?.message}>
                <div className="relative">
                  <Input
                    {...register('mfaCode')}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="123456"
                    autoFocus
                    className="h-12 text-center tracking-[0.35em] text-lg font-bold border-border rounded-lg focus-visible:ring-primary-500 pl-4 pr-4"
                  />
                  <div className="absolute top-1/2 right-3.5 -translate-y-1/2 text-primary-600 dark:text-primary-400">
                    <ShieldCheck className="h-5 w-5 animate-pulse" />
                  </div>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Abre tu aplicación de autenticación (Google Authenticator, Authy o 1Password) e ingresa el código de 6 dígitos activo.
                </p>
              </Field>
            )}

            {mutation.isError && (
              <div className="p-3.5 rounded-xl border border-destructive/20 bg-destructive/5 text-destructive flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <p className="whitespace-pre-line text-sm font-semibold leading-normal">
                  {loginErrorMessage(mutation.error, mfaStep)}
                </p>
              </div>
            )}

            <Button
              type="submit"
              disabled={mutation.isPending}
              className="w-full bg-primary-600 hover:bg-primary-700 shadow-md hover:shadow-lg hover:shadow-primary-950/10 transition-all text-sm mt-2 text-white"
            >
              {mutation.isPending ? (
                <span className="flex items-center justify-center gap-1.5">
                  <span className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Verificando...
                </span>
              ) : mfaStep ? (
                'Verificar y entrar'
              ) : (
                'Iniciar sesión'
              )}
            </Button>
            {/* Confirma que el gesto va: a la tercera ya es a propósito. */}
            {logo.faltan > 0 && !API_BASE.startsWith('/') && (
              <p className="text-center text-sm text-muted-foreground">
                {logo.faltan === 1 ? 'Un toque más…' : `${logo.faltan} toques más…`}
              </p>
            )}
            <AjusteServidor visible={logo.desbloqueado} />

          </form>

          {/* Enlace al registro */}
          <p className="mt-8 text-center text-sm text-muted-foreground font-semibold">
            ¿Aún no tienes cuenta corporativa?{' '}
            <Link
              to="/register"
              className="font-bold text-primary-600 dark:text-primary-400 hover:underline"
            >
              Regístrate aquí
            </Link>
          </p>
        </div>
      </div>

      {/* Columna Derecha: Hero agro visual premium */}
      <div className="hidden lg:col-span-6 lg:flex flex-col justify-between p-12 bg-[#0d1527] relative overflow-hidden">
        {/* Imagen de fondo premium de alta calidad (colombiana) */}
        <div
          className="absolute inset-0 z-0 bg-cover bg-center transition-transform duration-10000 hover:scale-105"
          style={{ backgroundImage: "url('/agro_hero_bg.png')" }}
        />
        
        {/* Degradado superpuesto premium */}
        <div className="absolute inset-0 z-10 bg-gradient-to-br from-[#0d1527]/95 via-[#121f3d]/85 to-primary-600/40" />

        {/* Contenido flotante superior */}
        <div className="relative z-20 flex items-center justify-between">
          <div className="flex items-center gap-2 text-white">
            <Beef className="h-5 w-5 text-primary-400" />
            <span className="text-xs font-bold uppercase tracking-wider">AgriTech ERP Cloud</span>
          </div>
          <span className="text-xs font-bold bg-white/10 text-primary-200 uppercase px-2.5 py-1 rounded-full border border-white/10 backdrop-blur-md">
            Offline-First Activo
          </span>
        </div>

        {/* Cita/Frase Ganadera en el medio/inferior */}
        <div className="relative z-20 space-y-4 max-w-lg mb-6">
          <div className="h-1 w-12 bg-primary-400 rounded-full" />
          <h3 className="text-2xl font-bold tracking-tight text-white leading-snug">
            La ganadería inteligente comienza en el campo
          </h3>
          <p className="text-sm leading-relaxed text-slate-100/90">
            Gestiona el inventario de tu hato de forma virtualizada, controla periodos de retiro sanitario exigidos por el ICA, optimiza la rotación de tus potreros y mantén las finanzas al día. Todo disponible incluso sin conexión a internet.
          </p>

          <div className="pt-4 flex items-center gap-4">
            <div className="flex -space-x-2">
              {['JU', 'MA', 'CA', 'VE'].map((init, i) => (
                <div
                  key={i}
                  className="w-7 h-7 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-xs font-bold text-white shadow-md backdrop-blur-md"
                >
                  {init}
                </div>
              ))}
            </div>
            <p className="text-sm font-bold text-primary-300">
              Más de 1,200 ganaderos en Colombia optimizan su predio con AgriTech ERP.
            </p>
          </div>
        </div>

        {/* Footer flotante */}
        <div className="relative z-20 text-sm font-medium text-slate-400/50 flex justify-between">
          <span>© 2026 AgriTech ERP SAS. Todos los derechos reservados.</span>
          <span>Desarrollado para es-CO</span>
        </div>
      </div>
    </div>
  );
}
