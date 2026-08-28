import { useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { Beef, Pencil, Trash2, History } from 'lucide-react';
import { useAnimal, useDeleteAnimal } from '@/hooks/useAnimals';
import { usePedigree } from '@/hooks/useGenealogy';
import { PedigreeTree } from '@/components/genealogy/PedigreeTree';
import {
  FEMALE_STATUS_LABELS,
  MALE_STATUS_LABELS,
  STATUS_COLORS,
  EVENT_TYPE_LABELS,
} from '@/types/animal.types';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { parseLocalDate } from '@/lib/dates';

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm text-foreground">{value ?? '—'}</dd>
    </div>
  );
}

export function AnimalDetailPage() {
  const { farmId, animalId } = useParams<{ farmId: string; animalId: string }>();
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data: animal, isLoading } = useAnimal(farmId!, animalId!);
  const { data: pedigree } = usePedigree(animalId);
  const deleteMutation = useDeleteAnimal(farmId!);

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  if (!animal) {
    return (
      <div className="py-20 text-center text-muted-foreground">
        Animal no encontrado.{' '}
        <Link to={`/farms/${farmId}/animals`} className="text-primary hover:underline">
          Volver al listado
        </Link>
      </div>
    );
  }

  const statusKey = animal.sex === 'FEMALE' ? animal.femaleStatus : animal.maleStatus;
  const statusLabel = statusKey
    ? (FEMALE_STATUS_LABELS[statusKey] ?? MALE_STATUS_LABELS[statusKey] ?? statusKey)
    : null;
  const statusColor = statusKey ? (STATUS_COLORS[statusKey] ?? 'bg-muted text-muted-foreground') : '';
  const tag = animal.officialTag ?? animal.privateTag ?? '(sin chapeta)';
  const displayName = animal.name ? `${animal.name} — ${tag}` : tag;

  async function handleDelete() {
    await deleteMutation.mutateAsync(animalId!);
    navigate(`/farms/${farmId}/animals`);
  }

  return (
    <PageContainer>
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link to={`/farms/${farmId}/animals`} className="hover:text-primary">
          Animales
        </Link>
        <span>/</span>
        <span className="text-foreground">{tag}</span>
      </div>

      {/* Header */}
      <PageHeader
        icon={Beef}
        title={displayName}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>{animal.sex === 'FEMALE' ? 'Hembra' : 'Macho'}</span>
            {animal.breed && (
              <>
                <span className="text-muted-foreground/50">·</span>
                <span>{animal.breed}</span>
              </>
            )}
            {statusLabel && (
              <span className={`rounded-full px-2 py-0.5 text-sm font-medium ${statusColor}`}>
                {statusLabel}
              </span>
            )}
          </span>
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link to={`/farms/${farmId}/animals/${animalId}/timeline`}>
                <History className="h-4 w-4" />
                Historia clínica
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={`/farms/${farmId}/animals/${animalId}/edit`}>
                <Pencil className="h-4 w-4" />
                Editar
              </Link>
            </Button>
            <Button variant="destructive" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="h-4 w-4" />
              Dar de baja
            </Button>
          </>
        }
      />

      {/* Info grid */}
      <Card className="p-5">
        <h2 className="mb-4 font-semibold text-foreground">Datos del animal</h2>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <InfoRow label="Chapeta oficial" value={animal.officialTag} />
          <InfoRow label="Chapeta particular" value={animal.privateTag} />
          <InfoRow label="Nombre" value={animal.name} />
          <InfoRow label="Raza" value={animal.breed} />
          <InfoRow
            label="Fecha nacimiento"
            value={animal.birthDate ? parseLocalDate(animal.birthDate).toLocaleDateString('es-CO') : null}
          />
          <InfoRow label="Color" value={animal.color} />
          <InfoRow label="Hierro" value={animal.brandMark} />
          <InfoRow label="Marcas" value={animal.marks} />
          <InfoRow
            label="Padre"
            value={
              animal.sire ? (
                <Link
                  to={`/farms/${farmId}/animals/${animal.sire.id}`}
                  className="text-primary hover:underline"
                >
                  {animal.sire.name ?? animal.sire.officialTag ?? animal.sire.id.slice(0, 8)}
                </Link>
              ) : null
            }
          />
          <InfoRow
            label="Madre"
            value={
              animal.dam ? (
                <Link
                  to={`/farms/${farmId}/animals/${animal.dam.id}`}
                  className="text-primary hover:underline"
                >
                  {animal.dam.name ?? animal.dam.officialTag ?? animal.dam.id.slice(0, 8)}
                </Link>
              ) : null
            }
          />
          <InfoRow
            label="Registrado"
            value={new Date(animal.createdAt).toLocaleDateString('es-CO')}
          />
        </dl>
      </Card>

      {/* Genealogía */}
      <Card className="p-5">
        <h2 className="mb-4 font-semibold text-foreground">Árbol genealógico (4 generaciones)</h2>
        {pedigree ? (
          <PedigreeTree
            tree={pedigree.tree}
            inbreeding={pedigree.inbreeding}
            generations={4}
            farmId={farmId}
          />
        ) : (
          <p className="py-4 text-center text-sm text-muted-foreground">Cargando genealogía…</p>
        )}
      </Card>

      {/* Events timeline */}
      <Card className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold text-foreground">
            Historial de eventos
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              ({animal.events?.length ?? 0} registros)
            </span>
          </h2>
        </div>

        {!animal.events?.length ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No hay eventos registrados para este animal.
          </p>
        ) : (
          <ol className="relative ml-2 space-y-4 border-l border-border">
            {animal.events.map((event) => {
              const label = EVENT_TYPE_LABELS[event.eventType] ?? event.eventType;
              const weight = event.data?.weightKg as number | undefined;
              return (
                <li key={event.id} className="ml-4">
                  <div className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-primary" />
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">{label}</p>
                      {weight && (
                        <p className="text-sm text-muted-foreground">{weight} kg</p>
                      )}
                      {event.notes && (
                        <p className="mt-0.5 text-sm italic text-muted-foreground">{event.notes}</p>
                      )}
                    </div>
                    <time className="ml-4 whitespace-nowrap text-sm text-muted-foreground">
                      {parseLocalDate(event.eventDate).toLocaleDateString('es-CO')}
                    </time>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Card>

      {/* Confirm delete modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <Card className="mx-4 w-full max-w-sm p-6 shadow-xl">
            <h3 className="mb-2 font-semibold text-foreground">Dar de baja al animal</h3>
            <p className="mb-5 text-sm text-muted-foreground">
              Esta acción marcará al animal como inactivo. Sus registros históricos se conservan.
              ¿Continuar?
            </p>
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setConfirmDelete(false)}>
                Cancelar
              </Button>
              <Button
                variant="destructive"
                onClick={handleDelete}
                disabled={deleteMutation.isPending}
              >
                {deleteMutation.isPending ? 'Procesando...' : 'Confirmar baja'}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </PageContainer>
  );
}
