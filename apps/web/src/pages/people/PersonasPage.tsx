import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Contact,
  UserCog,
  HardHat,
  Phone,
  Check,
  Pencil,
  X,
  MessageCircle,
  Mail,
  IdCard,
  MapPin,
} from 'lucide-react';
import { usePeople, useSetPersonPhone, type PersonProfile } from '@/hooks/usePeople';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export function PersonasPage() {
  const people = usePeople();

  const linkedCount =
    (people.data?.users.filter((u) => u.linked).length ?? 0) +
    (people.data?.workers.filter((w) => w.linked).length ?? 0);
  const total = (people.data?.users.length ?? 0) + (people.data?.workers.length ?? 0);

  return (
    <PageContainer>
      <PageHeader
        icon={Contact}
        title="Personas"
        description="Directorio del equipo. El teléfono es el que usa el asistente de WhatsApp para reconocer a cada persona."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/whatsapp-config">
              <MessageCircle className="h-4 w-4" />
              <span className="ml-1.5">Configurar bot</span>
            </Link>
          </Button>
        }
      />

      {/* Resumen de vinculación */}
      {people.data && (
        <Card className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4">
          <div className="flex items-center gap-2 text-sm">
            <MessageCircle className="h-4 w-4 text-primary" />
            <span className="font-medium text-foreground">{linkedCount}</span>
            <span className="text-muted-foreground">de {total} con teléfono vinculado al bot</span>
          </div>
          {linkedCount < total && (
            <span className="text-sm text-amber-600 dark:text-amber-400">
              {total - linkedCount} sin número — el bot no podrá reconocerlas hasta asignarlo.
            </span>
          )}
        </Card>
      )}

      {people.isLoading && <p className="text-sm text-muted-foreground">Cargando personas…</p>}
      {people.isError && (
        <p className="text-sm text-destructive">No se pudo cargar el directorio de personas.</p>
      )}

      {people.data && (
        <>
          <Section
            icon={UserCog}
            title="Usuarios del sistema"
            subtitle="Personas con cuenta en el ERP (gestionan datos en la plataforma)."
            people={people.data.users}
          />
          <Section
            icon={HardHat}
            title="Trabajadores de campo"
            subtitle="Personal operativo de las fincas."
            people={people.data.workers}
          />
        </>
      )}
    </PageContainer>
  );
}

/* ── Secciones y tarjetas ─────────────────────────────────────────────── */

function Section({
  icon: Icon,
  title,
  subtitle,
  people,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
  people: PersonProfile[];
}) {
  return (
    <section>
      <div className="mb-3 flex items-center gap-2">
        <Icon className="h-5 w-5 text-muted-foreground" />
        <h2 className="font-semibold text-foreground">
          {title} <span className="text-muted-foreground">({people.length})</span>
        </h2>
      </div>
      <p className="mb-3 -mt-2 text-sm text-muted-foreground">{subtitle}</p>
      {people.length === 0 ? (
        <Card className="p-4 text-sm text-muted-foreground">No hay registros.</Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {people.map((p) => (
            <PersonCard key={`${p.actorType}:${p.actorId}`} person={p} />
          ))}
        </div>
      )}
    </section>
  );
}

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || '?'
  );
}

/** Un teléfono es válido si tiene al menos 7 dígitos. */
function phoneValid(value: string): boolean {
  return value.replace(/\D/g, '').length >= 7;
}

function PersonCard({ person }: { person: PersonProfile }) {
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState(person.phone ?? '');
  const setPersonPhone = useSetPersonPhone();

  const valid = phoneValid(phone);

  async function save() {
    if (!valid) return;
    await setPersonPhone.mutateAsync({
      actorType: person.actorType,
      actorId: person.actorId,
      phone: phone.trim(),
    });
    setEditing(false);
  }

  function cancel() {
    setPhone(person.phone ?? '');
    setEditing(false);
  }

  return (
    <Card className="flex flex-col gap-3 p-4">
      {/* Cabecera: avatar + nombre + rol */}
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
          {initials(person.name)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-foreground">{person.name}</p>
          <Badge variant="neutral" className="mt-0.5">
            {person.role}
          </Badge>
        </div>
        {person.linked ? (
          <Badge variant="success">vinculado</Badge>
        ) : (
          <Badge variant="warning">sin vincular</Badge>
        )}
      </div>

      {/* Datos del perfil */}
      <dl className="space-y-1 text-sm">
        {person.email && (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{person.email}</span>
          </div>
        )}
        {person.document && (
          <div className="flex items-center gap-2 text-muted-foreground">
            <IdCard className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">CC {person.document}</span>
          </div>
        )}
        {person.farm && (
          <div className="flex items-center gap-2 text-muted-foreground">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{person.farm}</span>
          </div>
        )}
      </dl>

      {/* Teléfono */}
      {!editing ? (
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <Phone className="h-4 w-4 shrink-0 text-muted-foreground" />
            {person.phone ? (
              <span className="truncate font-medium text-foreground">{person.phone}</span>
            ) : (
              <span className="text-amber-600 dark:text-amber-400">Sin teléfono</span>
            )}
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(true)}>
            <Pencil className="h-3.5 w-3.5" />
            <span className="ml-1.5">{person.phone ? 'Editar' : 'Asignar'}</span>
          </Button>
        </div>
      ) : (
        <div className="mt-auto space-y-2 border-t border-border pt-3">
          <label className="block text-sm font-medium text-foreground">
            Teléfono <span className="text-destructive">*</span>
          </label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Phone className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="tel"
                placeholder="+57 300 123 4567"
                autoFocus
                className="pl-8"
              />
            </div>
            <Button type="button" size="sm" onClick={save} disabled={!valid || setPersonPhone.isPending}>
              {setPersonPhone.isPending ? '…' : <Check className="h-5 w-5" />}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={cancel}>
              <X className="h-5 w-5" />
            </Button>
          </div>
          {!valid && phone.length > 0 && (
            <p className="text-sm text-destructive">Número inválido (mínimo 7 dígitos).</p>
          )}
          {phone.length === 0 && (
            <p className="text-sm text-muted-foreground">El teléfono es obligatorio.</p>
          )}
          {setPersonPhone.isError && (
            <p className="text-sm text-destructive">No se pudo guardar. Intenta de nuevo.</p>
          )}
        </div>
      )}
    </Card>
  );
}
