import { useState } from 'react';
import { useExitAnimal, type ExitReason } from '@/hooks/useAnimals';
import { EXIT_REASON_LABELS } from '@/types/animal.types';
import { todayLocalISO } from '@/lib/dates';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';

const REASON_HINTS: Record<string, string> = {
  SALE: 'Se vendió. Si la venta está en el módulo de Ventas, esto solo lo saca del hato.',
  DEATH: 'Se murió. Anota la causa en las notas: es lo que pide el ICA.',
  THEFT: 'Se lo robaron o se perdió.',
  CULL: 'Se descartó del hato (baja producción, edad, temperamento).',
};

/**
 * Dar de baja DEJANDO EL MOTIVO.
 *
 * Antes el botón decía "Dar de baja" y por dentro hacía un borrado blando sin
 * más: seis meses después nadie sabía si esa vaca se vendió, se murió o se la
 * robaron, y los inventarios no cuadraban con las ventas. El motivo es el dato,
 * no un adorno.
 */
export function ExitDialog({
  farmId,
  animalId,
  nombre,
  onDone,
  onCancel,
}: {
  farmId: string;
  animalId: string;
  nombre: string;
  onDone?: () => void;
  onCancel: () => void;
}) {
  const exit = useExitAnimal(farmId);
  const [reason, setReason] = useState<ExitReason>('SALE');
  const [exitDate, setExitDate] = useState(todayLocalISO());
  const [notes, setNotes] = useState('');

  async function submit() {
    try {
      const res = await exit.mutateAsync({
        animalId,
        reason,
        exitDate,
        notes: notes.trim() || undefined,
      });
      toast.ok(
        'queued' in res
          ? `Baja de ${nombre} guardada sin señal. Se manda sola al reconectar.`
          : `${nombre} salió del hato: ${EXIT_REASON_LABELS[reason]?.toLowerCase() ?? reason}.`,
      );
      onDone?.();
    } catch (e) {
      const msg = (e as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
      toast.error(typeof msg === 'string' ? msg : 'No se pudo dar de baja al animal.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <Card className="w-full max-w-md p-5">
        <h3 className="text-base font-semibold text-foreground">Dar de baja a {nombre}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Sale del inventario y de los potreros. Su historia se conserva entera.
        </p>

        <div className="mt-4 space-y-3">
          <Field label="¿Por qué sale del hato? *">
            <Select value={reason} onChange={(e) => setReason(e.target.value as ExitReason)}>
              {Object.entries(EXIT_REASON_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <p className="text-sm text-muted-foreground">{REASON_HINTS[reason]}</p>
          <Field label="¿Qué día salió?">
            <Input type="date" value={exitDate} onChange={(e) => setExitDate(e.target.value)} />
          </Field>
          <Field label="Notas">
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="A quién se vendió, causa de la muerte…"
            />
          </Field>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button variant="destructive" onClick={submit} disabled={exit.isPending}>
            {exit.isPending ? 'Dando de baja…' : 'Dar de baja'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
