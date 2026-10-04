import { useState } from 'react';
import axios from 'axios';
import { Users, Plus, Trash2, PieChart, Banknote, Download } from 'lucide-react';
import {
  usePartners,
  useCreatePartner,
  useDeletePartner,
  useProfitDistributions,
  useCreateDistribution,
  useDeleteDistribution,
} from '@/hooks/usePartners';
import { cn, formatCurrency, formatNumber } from '@/lib/utils';
import { exportToExcel } from '@/lib/export';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button, iconActionClass } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingCard } from '@/components/ui/loading';
import { CHART_SERIES } from '@/lib/chart';

// La paleta de la marca y, pasado el quinto socio, las mismas en tono medio.
const SHARE_COLORS = [...CHART_SERIES, 'hsl(var(--chart-1) / 0.55)', 'hsl(var(--chart-2) / 0.55)', 'hsl(var(--chart-3) / 0.55)'];

/** Extrae un mensaje legible de un error de mutación (axios o genérico). */
function errorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const msg = err.response?.data?.message;
    if (msg) return Array.isArray(msg) ? msg.join(', ') : String(msg);
  }
  return fallback;
}

export function PartnersPage() {
  const { data, isLoading, isError, refetch } = usePartners();
  const { data: distributions } = useProfitDistributions();
  const createPartner = useCreatePartner();
  const deletePartner = useDeletePartner();
  const createDist = useCreateDistribution();
  const deleteDist = useDeleteDistribution();

  const [showPartnerForm, setShowPartnerForm] = useState(false);
  const [showDistForm, setShowDistForm] = useState(false);
  const [pForm, setPForm] = useState({ fullName: '', sharePercent: '', role: '', email: '', taxId: '' });
  const [dForm, setDForm] = useState({ periodLabel: '', periodFrom: '', periodTo: '', totalProfit: '' });
  const [error, setError] = useState('');

  const partners = data?.partners ?? [];
  const totalShare = data?.totalShare ?? 0;

  const submitPartner = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    createPartner.mutate(
      {
        fullName: pForm.fullName,
        sharePercent: pForm.sharePercent ? +pForm.sharePercent : 0,
        role: pForm.role || undefined,
        email: pForm.email || undefined,
        taxId: pForm.taxId || undefined,
      },
      {
        onSuccess: () => {
          setPForm({ fullName: '', sharePercent: '', role: '', email: '', taxId: '' });
          setShowPartnerForm(false);
        },
        onError: (err: unknown) => setError(errorMessage(err, 'Error al crear socio')),
      },
    );
  };

  const submitDist = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    createDist.mutate(
      {
        periodLabel: dForm.periodLabel,
        periodFrom: dForm.periodFrom,
        periodTo: dForm.periodTo,
        totalProfit: +dForm.totalProfit,
      },
      {
        onSuccess: () => {
          setDForm({ periodLabel: '', periodFrom: '', periodTo: '', totalProfit: '' });
          setShowDistForm(false);
        },
        onError: (err: unknown) => setError(errorMessage(err, 'Error al crear distribución')),
      },
    );
  };

  return (
    <PageContainer>
      <PageHeader
        icon={Users}
        title="Socios e inversores"
        description="Participaciones y distribución de utilidades"
        actions={
          <Button onClick={() => setShowPartnerForm((s) => !s)}>
            <Plus className="h-4 w-4" />
            Socio
          </Button>
        }
      />

      {error && (
        <div className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      )}

      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : isLoading ? (
        <LoadingCard label="Cargando los socios…" />
      ) : (
        <>
      {/* Resumen participación */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <PieChart className="h-4 w-4 text-primary" />
            Estructura societaria
          </h3>
          <span
            className={cn(
              'text-sm font-bold',
              totalShare > 100
                ? 'text-destructive'
                : totalShare === 100
                  ? 'text-success-foreground'
                  : 'text-warning-foreground',
            )}
          >
            {formatNumber(totalShare, 2)}% asignado
          </span>
        </div>
        {/* barra de participación */}
        <div className="mb-3 flex h-3 overflow-hidden rounded-full bg-muted">
          {partners.filter((p) => p.isActive).map((p, i) => (
            <div
              key={p.id}
              style={{ width: `${Math.min(Number(p.sharePercent), 100)}%`, background: SHARE_COLORS[i % SHARE_COLORS.length] }}
              title={`${p.fullName}: ${p.sharePercent}%`}
            />
          ))}
        </div>

        {showPartnerForm && (
          <form onSubmit={submitPartner} className="mb-3 grid grid-cols-2 gap-2 rounded-lg bg-muted/50 p-3 md:grid-cols-5">
            <Input required placeholder="Nombre *" value={pForm.fullName} onChange={(e) => setPForm({ ...pForm, fullName: e.target.value })} className="col-span-2" />
            <Input type="number" step="0.01" min="0" max="100" required placeholder="% *" value={pForm.sharePercent} onChange={(e) => setPForm({ ...pForm, sharePercent: e.target.value })} />
            <Input placeholder="Rol" value={pForm.role} onChange={(e) => setPForm({ ...pForm, role: e.target.value })} />
            <Button type="submit" disabled={createPartner.isPending}>Agregar</Button>
          </form>
        )}

        <div className="space-y-1.5">
          {partners.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Aún no hay socios registrados.</p>
          ) : (
            partners.map((p, i) => (
              <div key={p.id} className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-secondary/60">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: SHARE_COLORS[i % SHARE_COLORS.length] }} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{p.fullName}</p>
                    {p.role && <p className="text-sm text-muted-foreground">{p.role}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold text-foreground">{formatNumber(Number(p.sharePercent), 2)}%</span>
                  <button
                    onClick={() => deletePartner.mutate(p.id)}
                    title="Quitar socio"
                    aria-label={`Quitar a ${p.fullName} de los socios`}
                    className={cn(iconActionClass, 'text-muted-foreground/50 hover:text-destructive')}
                  >
                    <Trash2 className="h-5 w-5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Distribuciones */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <Banknote className="h-4 w-4 text-success-foreground" />
            Distribución de utilidades
          </h3>
          <Button variant="ghost" size="sm" onClick={() => setShowDistForm((s) => !s)}>
            <Plus className="h-3.5 w-3.5" />
            Nueva
          </Button>
        </div>

        {showDistForm && (
          <form onSubmit={submitDist} className="mb-4 grid grid-cols-2 gap-2 rounded-lg bg-muted/50 p-3 md:grid-cols-5">
            <Input required placeholder="Periodo (2026-Q1) *" value={dForm.periodLabel} onChange={(e) => setDForm({ ...dForm, periodLabel: e.target.value })} />
            <Input type="date" required value={dForm.periodFrom} onChange={(e) => setDForm({ ...dForm, periodFrom: e.target.value })} />
            <Input type="date" required value={dForm.periodTo} onChange={(e) => setDForm({ ...dForm, periodTo: e.target.value })} />
            <MoneyInput required placeholder="Utilidad total *" value={dForm.totalProfit} onChange={(e) => setDForm({ ...dForm, totalProfit: e.target.value })} />
            <Button type="submit" disabled={createDist.isPending}>Distribuir</Button>
          </form>
        )}

        {!distributions?.length ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Sin distribuciones registradas.</p>
        ) : (
          <div className="space-y-3">
            {distributions.map((d) => (
              <div key={d.id} className="rounded-lg border border-border p-3">
                <div className="mb-2 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-foreground">{d.periodLabel}</p>
                    <p className="text-sm text-muted-foreground">
                      {d.periodFrom?.slice(0, 10)} → {d.periodTo?.slice(0, 10)} · Total {formatCurrency(Number(d.totalProfit))}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        exportToExcel(
                          d.shares,
                          [
                            { header: 'Socio', accessor: (s) => s.partnerName },
                            { header: '%', accessor: (s) => s.sharePercent },
                            { header: 'Monto', accessor: (s) => s.amount },
                          ],
                          `distribucion_${d.periodLabel}`,
                        )
                      }
                      className={cn(iconActionClass, 'text-muted-foreground hover:text-primary')}
                      title="Exportar Excel"
                      aria-label="Bajar la distribución en Excel"
                    >
                      <Download className="h-5 w-5" />
                    </button>
                    <button
                      onClick={() => deleteDist.mutate(d.id)}
                      title="Borrar distribución"
                      aria-label="Borrar esta distribución de utilidades"
                      className={cn(iconActionClass, 'text-muted-foreground/50 hover:text-destructive')}
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {d.shares.map((s) => (
                    <div key={s.id} className="flex items-center justify-between rounded bg-muted/40 px-2 py-1.5 text-sm">
                      <span className="text-muted-foreground">{s.partnerName} ({formatNumber(Number(s.sharePercent), 1)}%)</span>
                      <span className="font-medium text-foreground">{formatCurrency(Number(s.amount))}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
        </>
      )}
    </PageContainer>
  );
}
