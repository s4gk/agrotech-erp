import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellOff, Check } from 'lucide-react';
import { MIcon } from '@/components/mobile/surfaces';
import {
  activarAvisos,
  avisosDescartados,
  descartarAvisos,
  estadoAvisos,
  type EstadoAvisos,
} from '@/lib/push';

/**
 * Tarjeta «Avisos en este teléfono» (pantalla Más, solo app nativa).
 *
 * Es EL momento en que se pide el permiso: la persona lee para qué sirve y
 * toca «Activar». Nunca al abrir la app (ver lib/push). Si ya están activos o
 * dijo «Ahora no», la tarjeta no estorba.
 */
export function AvisosPush() {
  const navigate = useNavigate();
  const [estado, setEstado] = useState<EstadoAvisos | null>(null);
  const [oculta, setOculta] = useState(avisosDescartados);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    void estadoAvisos().then(setEstado);
  }, []);

  if (!estado || estado === 'no-disponible' || estado === 'activos' || oculta) return null;

  if (estado === 'bloqueados') {
    return (
      <div className="flex items-center gap-3 rounded-[18px] bg-m-card px-3.5 py-3 text-m-ink">
        <MIcon size={32}>
          <BellOff className="h-4 w-4" />
        </MIcon>
        <p className="m-0 flex-1 text-sm">
          Los avisos están apagados para AgriTech. Se encienden en los Ajustes del teléfono → Notificaciones.
        </p>
      </div>
    );
  }

  async function activar() {
    setOcupado(true);
    try {
      setEstado(await activarAvisos((ruta) => navigate(ruta)));
    } catch {
      setEstado('preguntar');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-[18px] bg-m-card px-3.5 py-3.5 text-m-ink">
      <div className="flex items-start gap-3">
        <MIcon size={32}>
          <Bell className="h-4 w-4" />
        </MIcon>
        <div className="min-w-0 flex-1">
          <div className="font-medium">Avisos en este teléfono</div>
          <p className="m-0 mt-0.5 text-sm text-m-mut">
            Alertas del hato, retiros ICA que vencen y tareas asignadas, aunque la app esté cerrada.
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={activar}
          disabled={ocupado}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-m-lima font-semibold text-m-lima-ink disabled:opacity-60"
        >
          <Check className="h-4 w-4" /> Activar
        </button>
        <button
          type="button"
          onClick={() => {
            descartarAvisos();
            setOculta(true);
          }}
          className="h-11 rounded-full px-4 font-medium text-m-mut"
        >
          Ahora no
        </button>
      </div>
    </div>
  );
}
