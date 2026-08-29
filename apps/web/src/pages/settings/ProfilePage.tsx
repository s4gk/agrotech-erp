import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { del } from 'idb-keyval';
import {
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  MapPin,
  MessageCircle,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { UserRole } from '@agrotech/shared';
import { useAuthStore } from '@/store/auth.store';
import { useActiveFarm } from '@/components/layout/FarmSwitcher';
import { useTheme } from '@/components/theme/ThemeProvider';
import { apiClient } from '@/lib/api-client';
import { PERSIST_CACHE_KEY } from '@/lib/query-persister';
import { QUEUE_KEY } from '@/lib/offline-queue';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Field } from '@/components/ui/input';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { usePerfil, useActualizarPerfil, useCambiarContrasena } from '@/hooks/useProfile';

/** Cómo se llama cada rol fuera del código. */
const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.OWNER]: 'Dueño',
  [UserRole.VETERINARIAN]: 'Veterinario',
  [UserRole.FOREMAN]: 'Mayordomo',
  [UserRole.WORKER]: 'Trabajador',
  [UserRole.ACCOUNTANT]: 'Contador',
  [UserRole.READ_ONLY]: 'Solo consulta',
};

const COUNTRY_LABELS: Record<string, string> = {
  CO: 'Colombia',
  EC: 'Ecuador',
  PE: 'Perú',
  MX: 'México',
};

/** Saca el mensaje que mandó el API, que casi siempre es mejor que uno genérico. */
function mensajeDeError(e: unknown, porDefecto: string): string {
  const msg = (e as { response?: { data?: { message?: string | string[] } } })?.response?.data
    ?.message;
  if (Array.isArray(msg)) return msg[0] ?? porDefecto;
  return msg ?? porDefecto;
}

/**
 * Perfil.
 *
 * Existía el ítem "Perfil" en el menú de la cuenta y llevaba al Panel: se
 * hacía clic esperando ver quién eres y aparecía otra pantalla. Aquí está lo
 * que se venía a mirar (quién soy, con qué permisos, en qué finca) y ahora
 * también lo que se venía a CAMBIAR: el nombre, el teléfono y la contraseña.
 * Hasta hoy la única forma de cambiar la contraseña era desloguearse y pedir
 * el enlace de "olvidé mi contraseña" — un rodeo por el correo para algo que
 * se hace con la sesión abierta.
 */
export function ProfilePage() {
  const { user, role, currentCountry, clearAuth } = useAuthStore();
  const { farm } = useActiveFarm();
  const { theme, toggle: toggleTheme } = useTheme();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  const { data: perfil } = usePerfil();

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Sin nombre';
  const initials =
    [user?.firstName?.[0], user?.lastName?.[0]].filter(Boolean).join('').toUpperCase() || '?';

  async function handleLogout() {
    const ok = await confirm({
      title: 'Cerrar sesión',
      description: 'Se cerrará la sesión en este dispositivo. Los datos guardados sin enviar se pierden.',
      confirmLabel: 'Cerrar sesión',
      destructive: true,
    });
    if (!ok) return;
    try {
      await apiClient.post('/auth/logout');
    } finally {
      clearAuth();
      try {
        queryClient.clear();
      } catch {
        /* noop */
      }
      try {
        await del(PERSIST_CACHE_KEY);
        await del(QUEUE_KEY);
      } catch {
        /* noop */
      }
      navigate('/login');
    }
  }

  return (
    <PageContainer>
      <PageHeader icon={User} title="Perfil" description="Tu cuenta en la aplicación." />

      <Card className="flex flex-wrap items-center gap-4 p-5">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg font-bold text-primary">
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold text-foreground">{fullName}</p>
          <p className="truncate text-base text-muted-foreground">{user?.email}</p>
        </div>
      </Card>

      <DatosPersonales
        key={perfil?.id ?? 'cargando'}
        firstName={perfil?.firstName ?? user?.firstName ?? ''}
        lastName={perfil?.lastName ?? user?.lastName ?? ''}
        phone={perfil?.phone ?? ''}
      />

      <CambioDeContrasena />

      <Card className="divide-y divide-border">
        <Row label="Permisos" value={role ? ROLE_LABELS[role] : '—'} />
        <Row label="País" value={currentCountry ? COUNTRY_LABELS[currentCountry] ?? currentCountry : '—'} />
        <Row label="Finca activa" value={farm?.name ?? 'Sin elegir'} />
        <Row label="Correo" value={perfil?.email ?? user?.email ?? '—'} />
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={toggleTheme}>
          {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          {theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
        </Button>
        <Button asChild variant="outline">
          <Link to="/farms">
            <MapPin className="h-5 w-5" />
            Cambiar de finca
          </Link>
        </Button>
        {role === UserRole.OWNER && (
          <>
            <Button asChild variant="outline">
              <Link to="/security">
                <ShieldCheck className="h-5 w-5" />
                Seguridad
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/whatsapp-config">
                <MessageCircle className="h-5 w-5" />
                WhatsApp
              </Link>
            </Button>
          </>
        )}
        <Button variant="destructive" onClick={handleLogout}>
          <LogOut className="h-5 w-5" />
          Cerrar sesión
        </Button>
      </div>
    </PageContainer>
  );
}

/**
 * Nombre, apellido y teléfono.
 *
 * El componente se remonta con `key` cuando llega el perfil del servidor (ver
 * arriba): así los campos arrancan con el valor bueno sin necesidad de un
 * efecto que pise lo que el usuario esté escribiendo.
 */
function DatosPersonales({
  firstName,
  lastName,
  phone,
}: {
  firstName: string;
  lastName: string;
  phone: string;
}) {
  const [nombre, setNombre] = useState(firstName);
  const [apellido, setApellido] = useState(lastName);
  const [telefono, setTelefono] = useState(phone);
  const [errores, setErrores] = useState<{ nombre?: string; apellido?: string; telefono?: string }>({});
  const guardar = useActualizarPerfil();

  const cambiado =
    nombre.trim() !== firstName || apellido.trim() !== lastName || telefono.trim() !== phone;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof errores = {};
    if (!nombre.trim()) errs.nombre = 'Escribe tu nombre.';
    if (!apellido.trim()) errs.apellido = 'Escribe tu apellido.';
    // Mismo criterio que el API: dígitos y los signos de un teléfono. Se valida
    // aquí también para no gastar un viaje de red en un dedo resbalado.
    if (telefono.trim() && !/^[+]?[\d\s().-]{6,30}$/.test(telefono.trim())) {
      errs.telefono = 'Solo números, espacios y los signos + ( ) - .';
    }
    setErrores(errs);
    if (Object.keys(errs).length > 0) return;

    try {
      await guardar.mutateAsync({
        firstName: nombre.trim(),
        lastName: apellido.trim(),
        phone: telefono.trim(),
      });
      toast.ok('Tus datos quedaron guardados.');
    } catch (e) {
      toast.error(mensajeDeError(e, 'No se pudieron guardar tus datos.'));
    }
  }

  return (
    <Card className="p-5">
      <h2 className="text-base font-semibold text-foreground">Tus datos</h2>
      <p className="mt-0.5 text-sm text-muted-foreground">
        El teléfono es por donde te llaman de la finca. El correo no se cambia desde aquí: es la
        llave con la que entras y con la que se recupera la cuenta.
      </p>

      <form onSubmit={onSubmit} className="mt-4 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Nombre" htmlFor="perfil-nombre" error={errores.nombre}>
            <Input
              id="perfil-nombre"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              autoComplete="given-name"
              maxLength={100}
            />
          </Field>
          <Field label="Apellido" htmlFor="perfil-apellido" error={errores.apellido}>
            <Input
              id="perfil-apellido"
              value={apellido}
              onChange={(e) => setApellido(e.target.value)}
              autoComplete="family-name"
              maxLength={100}
            />
          </Field>
        </div>
        <Field label="Teléfono" htmlFor="perfil-telefono" error={errores.telefono}>
          <Input
            id="perfil-telefono"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+57 300 123 4567"
            maxLength={30}
          />
        </Field>
        <div className="flex justify-end">
          <Button type="submit" disabled={!cambiado || guardar.isPending}>
            {guardar.isPending ? 'Guardando…' : 'Guardar cambios'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** Cambio de contraseña con la sesión abierta. Plegado: no es lo de todos los días. */
function CambioDeContrasena() {
  const [abierto, setAbierto] = useState(false);
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetida, setRepetida] = useState('');
  const [verClaves, setVerClaves] = useState(false);
  const [errores, setErrores] = useState<{ actual?: string; nueva?: string; repetida?: string }>({});
  const cambiar = useCambiarContrasena();

  // Al cerrar el bloque no se dejan las contraseñas escritas en memoria del
  // formulario: si el teléfono pasa de mano, no se reabre y están ahí.
  useEffect(() => {
    if (abierto) return;
    setActual('');
    setNueva('');
    setRepetida('');
    setErrores({});
    setVerClaves(false);
  }, [abierto]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof errores = {};
    if (!actual) errs.actual = 'Escribe tu contraseña actual.';
    // Mismo criterio que el API: si aquí fuera más flojo, el usuario escribiría
    // tres veces la clave para que el servidor la rechace al final.
    if (nueva.length < 8) errs.nueva = 'Al menos 8 caracteres.';
    else if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(nueva)) {
      errs.nueva = 'Tiene que llevar una minúscula, una mayúscula y un número.';
    } else if (nueva === actual) {
      errs.nueva = 'La nueva tiene que ser distinta de la actual.';
    }
    if (repetida !== nueva) errs.repetida = 'Las dos contraseñas nuevas no coinciden.';
    setErrores(errs);
    if (Object.keys(errs).length > 0) return;

    try {
      await cambiar.mutateAsync({ currentPassword: actual, newPassword: nueva });
      toast.ok('Tu contraseña quedó cambiada.');
      setAbierto(false);
    } catch (e) {
      const msg = mensajeDeError(e, 'No se pudo cambiar la contraseña.');
      // El error más frecuente es la contraseña vieja mal escrita: se señala
      // el campo en vez de dejar un aviso que se va solo a los cuatro segundos.
      if (/actual/i.test(msg)) setErrores({ actual: msg });
      else toast.error(msg);
    }
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">Contraseña</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Se cambia sabiendo la actual, sin pasar por el correo.
          </p>
        </div>
        <Button variant="outline" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}>
          <KeyRound className="h-5 w-5" />
          {abierto ? 'Cancelar' : 'Cambiar contraseña'}
        </Button>
      </div>

      {abierto && (
        <form onSubmit={onSubmit} className="mt-4 space-y-4 border-t border-border pt-4">
          <Field label="Contraseña actual" htmlFor="clave-actual" error={errores.actual}>
            <Input
              id="clave-actual"
              type={verClaves ? 'text' : 'password'}
              value={actual}
              onChange={(e) => setActual(e.target.value)}
              autoComplete="current-password"
              autoFocus
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Contraseña nueva" htmlFor="clave-nueva" error={errores.nueva}>
              <Input
                id="clave-nueva"
                type={verClaves ? 'text' : 'password'}
                value={nueva}
                onChange={(e) => setNueva(e.target.value)}
                autoComplete="new-password"
              />
            </Field>
            <Field label="Repite la nueva" htmlFor="clave-repetida" error={errores.repetida}>
              <Input
                id="clave-repetida"
                type={verClaves ? 'text' : 'password'}
                value={repetida}
                onChange={(e) => setRepetida(e.target.value)}
                autoComplete="new-password"
              />
            </Field>
          </div>
          <p className="text-sm text-muted-foreground">
            Mínimo 8 caracteres, con una minúscula, una mayúscula y un número.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="outline" onClick={() => setVerClaves((v) => !v)}>
              {verClaves ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              {verClaves ? 'Ocultar' : 'Ver lo que escribo'}
            </Button>
            <Button type="submit" disabled={cambiar.isPending}>
              {cambiar.isPending ? 'Cambiando…' : 'Guardar contraseña'}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-3.5">
      <span className="text-base text-muted-foreground">{label}</span>
      <span className="truncate text-base font-semibold text-foreground">{value}</span>
    </div>
  );
}
