import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient } from '@/lib/api-client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';

const schema = z.object({
  firstName: z.string().min(1, 'Requerido').max(100),
  lastName: z.string().min(1, 'Requerido').max(100),
  email: z.string().email('Email inválido'),
  password: z.string().min(8, 'Mínimo 8 caracteres'),
  confirmPassword: z.string(),
}).refine((d) => d.password === d.confirmPassword, {
  message: 'Las contraseñas no coinciden',
  path: ['confirmPassword'],
});

type FormData = z.infer<typeof schema>;

export function RegisterPage() {
  const navigate = useNavigate();

  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  const mutation = useMutation({
    mutationFn: ({ confirmPassword: _c, ...data }: FormData) =>
      apiClient.post('/auth/register', data),
    onSuccess: () => navigate('/login?registered=true'),
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/50 px-4">
      <Card className="w-full max-w-md p-8">
        <h1 className="mb-6 text-2xl font-bold text-foreground">Crear cuenta</h1>

        <form onSubmit={handleSubmit((data) => mutation.mutate(data))} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Nombre" error={errors.firstName?.message}>
              <Input {...register('firstName')} />
            </Field>
            <Field label="Apellido" error={errors.lastName?.message}>
              <Input {...register('lastName')} />
            </Field>
          </div>

          <Field label="Email" error={errors.email?.message}>
            <Input {...register('email')} type="email" />
          </Field>

          <Field label="Contraseña" error={errors.password?.message}>
            <Input {...register('password')} type="password" />
          </Field>

          <Field label="Confirmar contraseña" error={errors.confirmPassword?.message}>
            <Input {...register('confirmPassword')} type="password" />
          </Field>

          {mutation.isError && (
            <p className="text-center text-sm text-destructive">Error al registrar. El email puede estar en uso.</p>
          )}

          <Button type="submit" disabled={mutation.isPending} className="w-full">
            {mutation.isPending ? 'Creando cuenta...' : 'Crear cuenta'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          ¿Ya tienes cuenta?{' '}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Ingresar
          </Link>
        </p>
      </Card>
    </div>
  );
}
