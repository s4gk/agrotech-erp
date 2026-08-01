import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { Beef, ArrowLeft, Eye, EyeOff, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';

const schema = z
  .object({
    password: z
      .string()
      .min(8, 'Mínimo 8 caracteres')
      .regex(
        /(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
        'Debe incluir minúscula, mayúscula y un dígito',
      ),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, {
    message: 'Las contraseñas no coinciden',
    path: ['confirm'],
  });

type FormData = z.infer<typeof schema>;

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [show, setShow] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const mutation = useMutation({
    mutationFn: (data: FormData) =>
      apiClient.post('/auth/password/reset', { token, password: data.password }),
    onSuccess: () => {
      // Pequeña pausa para que el usuario vea la confirmación antes de redirigir.
      setTimeout(() => navigate('/login'), 2200);
    },
  });

  const errorMessage = (() => {
    const status = axios.isAxiosError(mutation.error)
      ? mutation.error.response?.status
      : undefined;
    if (status === 400) return 'El enlace es inválido o ya expiró. Solicita uno nuevo.';
    if (status === 429) return 'Demasiados intentos, espera un momento.';
    return 'No pudimos restablecer la contraseña. Intenta de nuevo.';
  })();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-500/10 text-primary-600 ring-1 ring-primary-500/20 dark:text-primary-400">
            <Beef className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">AgriTech ERP</h1>
            <p className="text-[10px] font-bold uppercase leading-none tracking-widest text-muted-foreground">
              Nueva contraseña
            </p>
          </div>
        </div>

        {mutation.isSuccess ? (
          <div className="space-y-4 rounded-2xl border border-border bg-card p-6">
            <div className="flex items-center gap-2.5 text-primary-600 dark:text-primary-400">
              <CheckCircle2 className="h-5 w-5" />
              <h2 className="text-lg font-bold tracking-tight">Contraseña actualizada</h2>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Tu contraseña se cambió correctamente. Te llevamos al inicio de sesión…
            </p>
          </div>
        ) : !token ? (
          <div className="space-y-4 rounded-2xl border border-destructive/20 bg-destructive/5 p-6">
            <div className="flex items-center gap-2.5 text-destructive">
              <AlertCircle className="h-5 w-5" />
              <h2 className="text-lg font-bold tracking-tight">Enlace inválido</h2>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Falta el token de recuperación. Solicita un nuevo enlace desde la pantalla
              de recuperación.
            </p>
            <Link
              to="/forgot-password"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-primary-600 hover:underline dark:text-primary-400"
            >
              Solicitar nuevo enlace
            </Link>
          </div>
        ) : (
          <>
            <div className="mb-6 space-y-1">
              <h2 className="text-2xl font-bold tracking-tight text-foreground">
                Crea tu nueva contraseña
              </h2>
              <p className="text-xs text-muted-foreground">
                Elige una contraseña segura. Cerraremos las demás sesiones activas.
              </p>
            </div>

            <form
              onSubmit={handleSubmit((data) => mutation.mutate(data))}
              className="space-y-5"
            >
              <Field label="Nueva contraseña" error={errors.password?.message}>
                <div className="relative">
                  <Input
                    {...register('password')}
                    type={show ? 'text' : 'password'}
                    placeholder="••••••••"
                    autoFocus
                    className="h-11 rounded-xl border-border pl-4 pr-11 focus-visible:ring-primary-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShow((s) => !s)}
                    aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </Field>

              <Field label="Confirmar contraseña" error={errors.confirm?.message}>
                <Input
                  {...register('confirm')}
                  type={show ? 'text' : 'password'}
                  placeholder="••••••••"
                  className="h-11 rounded-xl border-border px-4 focus-visible:ring-primary-500"
                />
              </Field>

              {mutation.isError && (
                <div className="flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/5 p-3.5 text-destructive">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p className="text-xs font-semibold leading-normal">{errorMessage}</p>
                </div>
              )}

              <Button
                type="submit"
                disabled={mutation.isPending}
                className="mt-2 h-11 w-full rounded-xl bg-primary-600 text-sm font-bold tracking-wide text-white shadow-md transition-all hover:bg-primary-700 hover:shadow-lg"
              >
                {mutation.isPending ? (
                  <span className="flex items-center justify-center gap-1.5">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    Guardando...
                  </span>
                ) : (
                  'Cambiar contraseña'
                )}
              </Button>
            </form>

            <p className="mt-8 text-center text-xs font-semibold text-muted-foreground">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 font-bold text-primary-600 hover:underline dark:text-primary-400"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Volver a iniciar sesión
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
