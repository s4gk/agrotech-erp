import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Beef, ArrowLeft, MailCheck, AlertCircle } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';

const schema = z.object({
  email: z.string().email('Email inválido'),
});

type FormData = z.infer<typeof schema>;

export function ForgotPasswordPage() {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const mutation = useMutation({
    // El backend siempre responde 200 (anti-enumeración), así que el éxito no
    // confirma que el correo exista — el mensaje al usuario lo refleja.
    mutationFn: (data: FormData) => apiClient.post('/auth/password/forgot', data),
  });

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
              Recuperar acceso
            </p>
          </div>
        </div>

        {mutation.isSuccess ? (
          <div className="space-y-4 rounded-2xl border border-border bg-card p-6">
            <div className="flex items-center gap-2.5 text-primary-600 dark:text-primary-400">
              <MailCheck className="h-5 w-5" />
              <h2 className="text-lg font-bold tracking-tight">Revisa tu correo</h2>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Si existe una cuenta asociada a ese correo, te enviamos un enlace para
              restablecer tu contraseña. El enlace caduca en 30 minutos.
            </p>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-primary-600 hover:underline dark:text-primary-400"
            >
              <ArrowLeft className="h-4 w-4" /> Volver a iniciar sesión
            </Link>
          </div>
        ) : (
          <>
            <div className="mb-6 space-y-1">
              <h2 className="text-2xl font-bold tracking-tight text-foreground">
                ¿Olvidaste tu contraseña?
              </h2>
              <p className="text-xs text-muted-foreground">
                Ingresa tu correo y te enviaremos un enlace para crear una nueva.
              </p>
            </div>

            <form
              onSubmit={handleSubmit((data) => mutation.mutate(data))}
              className="space-y-5"
            >
              <Field label="Correo electrónico" error={errors.email?.message}>
                <Input
                  {...register('email')}
                  type="email"
                  placeholder="juan@finca.co"
                  autoFocus
                  className="h-11 rounded-xl border-border px-4 focus-visible:ring-primary-500"
                />
              </Field>

              {mutation.isError && (
                <div className="flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/5 p-3.5 text-destructive">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p className="text-xs font-semibold leading-normal">
                    No pudimos procesar la solicitud. Intenta de nuevo en un momento.
                  </p>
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
                    Enviando...
                  </span>
                ) : (
                  'Enviar enlace de recuperación'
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
