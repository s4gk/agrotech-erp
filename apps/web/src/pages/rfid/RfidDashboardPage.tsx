import { Link, useParams } from 'react-router-dom';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { Radio, ScanLine, Tag, AlertTriangle, Wifi, WifiOff } from 'lucide-react';
import {
  useRfidSummary, useRfidReaders, useRfidReadsPerDay, useRfidMostDetected, useRfidAlerts,
} from '@/hooks/useRfid';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/ui/stat-card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { useActiveFarm } from '@/components/layout/FarmSwitcher';
import { GlassCard, GlassStats, HeroBar, MobileHero } from '@/components/mobile/hero';

export function RfidDashboardPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const { data: summary, isError: summaryError, refetch: refetchSummary } = useRfidSummary();
  const { data: readers } = useRfidReaders();
  const { data: perDay } = useRfidReadsPerDay(30);
  const { data: mostDetected } = useRfidMostDetected(30);
  const { data: alerts } = useRfidAlerts();
  const { farm } = useActiveFarm();

  return (
    <>
      {/* Celular: las tres cifras que importan y el botón grande para escanear,
          que es a lo que se viene aquí con el lector en la mano. */}
      <MobileHero>
        <HeroBar back="/mas" backLabel="Volver al menú" eyebrow={farm?.name} title="RFID" />
        <GlassCard>
          <GlassStats
            items={[
              { label: 'Lecturas 24 h', value: summary?.reads24h ?? '—' },
              { label: 'Chapetas', value: summary?.activeTags ?? '—' },
              { label: 'Alertas', value: summary?.openAlerts ?? '—', tone: summary?.openAlerts ? 'danger' : undefined },
            ]}
          />
        </GlassCard>
        {farmId && (
          <Link
            to={`/farms/${farmId}/rfid/scan`}
            className="flex h-14 items-center justify-center gap-2 rounded-full bg-m-lima font-semibold text-m-lima-ink"
          >
            <ScanLine className="h-5 w-5" />
            Escanear chapetas
          </Link>
        )}
      </MobileHero>

    <PageContainer>
      <PageHeader
        className="max-md:hidden"
        icon={Radio}
        title="RFID / Identificación"
        description="Lecturas, lectores y analítica de identificación automática"
        actions={
          farmId ? (
            <Link to={`/farms/${farmId}/rfid/scan`}>
              <Button><ScanLine className="mr-1 h-4 w-4" /> Escanear</Button>
            </Link>
          ) : null
        }
      />

      {summaryError && !summary ? (
        <ErrorState onRetry={() => refetchSummary()} />
      ) : (
      <>
      <div className="grid grid-cols-2 gap-3 max-md:hidden md:grid-cols-5">
        <StatCard label="Lecturas 24h" value={summary?.reads24h ?? '—'} icon={ScanLine} tone="primary" />
        <StatCard label="Tags activos" value={summary?.activeTags ?? '—'} icon={Tag} tone="blue" />
        <StatCard label="Lectores" value={summary?.readers ?? '—'} icon={Radio} tone="violet" />
        <StatCard label="En línea" value={summary?.readersOnline ?? '—'} icon={Wifi} tone="primary" />
        <StatCard label="Alertas" value={summary?.openAlerts ?? '—'} icon={AlertTriangle} tone={summary?.openAlerts ? 'rose' : 'slate'} />
      </div>

      <Card className="p-5">
        <h3 className="text-base font-semibold mb-4">Lecturas por día (30 días)</h3>
        {perDay?.length ? (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={perDay}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="day" fontSize={12} />
              <YAxis fontSize={12} />
              <Tooltip />
              <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} name="Lecturas" />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <EmptyState title="Sin lecturas" description="Escanea animales o configura lectores fijos." />
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="text-base font-semibold mb-3">Lectores</h3>
          {readers?.length ? (
            <div className="space-y-2">
              {readers.map((r) => (
                <div key={r.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                  {r.status === 'ONLINE' ? <Wifi className="h-4 w-4 text-emerald-600" /> : <WifiOff className="h-4 w-4 text-muted-foreground" />}
                  <span className="font-medium">{r.name}</span>
                  <span className="text-sm text-muted-foreground">{r.vendor} · {r.mountType}</span>
                  <Badge variant={r.status === 'ONLINE' ? 'success' : 'neutral'} className="ml-auto">{r.status}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No hay lectores configurados.</p>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="text-base font-semibold mb-3">Animales más detectados</h3>
          {mostDetected?.length ? (
            <div className="space-y-2">
              {mostDetected.slice(0, 10).map((m) => (
                <div key={m.animalId} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
                  <span className="font-medium">{m.label}</span>
                  <span className="text-muted-foreground">{m.reads} lecturas</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Sin datos.</p>
          )}
        </Card>
      </div>

      {alerts && alerts.length > 0 && (
        <Card className="border-amber-500/40 bg-amber-500/5 p-5">
          <h3 className="text-base font-semibold mb-3 flex items-center gap-2 text-amber-700">
            <AlertTriangle className="h-4 w-4" /> Alertas abiertas ({alerts.length})
          </h3>
          <div className="space-y-1 text-sm">
            {alerts.slice(0, 10).map((a) => (
              <div key={a.id} className="flex items-center gap-2">
                <Badge variant="warning">{a.type}</Badge>
                <span className="text-muted-foreground">{a.message}</span>
              </div>
            ))}
          </div>
        </Card>
      )}
      </>
      )}
    </PageContainer>
    </>
  );
}
