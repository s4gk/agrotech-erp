import { useState } from 'react';
import { useTransferAnimals } from '@/hooks/useAnimals';
import { usePaddocks } from '@/hooks/usePaddocks';
import { isQueued } from '@/lib/offline-queue';
import { todayLocalISO } from '@/lib/dates';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';

/**
 * Mover ganado de potrero, desde donde haga falta.
 *
 * El traslado es la operación que más se hace en el campo y la que menos se
 * apuntaba: hasta F4 no existía y el potrero era un texto libre en la ficha de
 * la ocupación. Este diálogo sirve para un animal (desde su ficha) y para
 * ochenta (desde el potrero), y el traslado es todo o nada.
 */
export function TransferDialog({
  farmId,
  animalIds,
  titulo,
  defaultToPaddockId,
  onDone,
  onCancel,
}: {
  farmId: string;
  animalIds: string[];
  titulo?: string;
  defaultToPaddockId?: string;
  onDone?: () => void;
  onCancel: () => void;
}) {
  const { data: paddocks = [] } = usePaddocks(farmId);
  const transfer = useTransferAnimals(farmId);
  const [toPaddockId, setToPaddockId] = useState(defaultToPaddockId ?? '');
  const [reason, setReason] = useState('');
  const [movedAt, setMovedAt] = useState(todayLocalISO());

  const cuantos = animalIds.length;

  async function submit() {
    if (!cuantos) return;
    try {
      const res = await transfer.mutateAsync({
        animalIds,
        toPaddockId: toPaddockId || null,
        reason: reason.trim() || undefined,
        movedAt,
      });
      toast.ok(
        isQueued(res)
          ? 'Traslado guardado sin señal. Se manda solo al reconectar.'
          : `${cuantos} ${cuantos === 1 ? 'animal trasladado' : 'animales trasladados'}.`,
      );
      onDone?.();
      onCancel();
    } catch (e) {
      const msg = (e as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
      toast.error(typeof msg === 'string' ? msg : 'No se pudo hacer el traslado.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <Card className="w-full max-w-md p-5">
        <h3 className="text-base font-semibold text-foreground">
          {titulo ?? `Trasladar ${cuantos} ${cuantos === 1 ? 'animal' : 'animales'}`}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Queda apuntado de dónde salió, a dónde entró y por qué.
        </p>

        <div className="mt-4 space-y-3">
          <Field label="¿A qué potrero?">
            <Select value={toPaddockId} onChange={(e) => setToPaddockId(e.target.value)}>
              <option value="">Sacarlo de todo potrero</option>
              {paddocks.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.headCount} cabezas)
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Fecha del traslado">
            <Input type="date" value={movedAt} onChange={(e) => setMovedAt(e.target.value)} />
          </Field>
          <Field label="Motivo">
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Rotación de pastoreo"
            />
          </Field>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={transfer.isPending || cuantos === 0}>
            {transfer.isPending ? 'Trasladando…' : 'Trasladar'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
