import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageCircle,
  CheckCircle2,
  AlertTriangle,
  Send,
  Copy,
  Check,
  Wrench,
  Contact,
  ArrowRight,
} from 'lucide-react';
import { useChatbotStatus, useSendChatbotTest } from '@/hooks/useChatbot';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export function WhatsappConfigPage() {
  const status = useChatbotStatus();
  const s = status.data;
  const ready = Boolean(s && s.aiEnabled && s.twilioConfigured && s.webhookUrl);

  return (
    <PageContainer>
      <PageHeader
        icon={MessageCircle}
        title="WhatsApp / Chatbot"
        description="Estado y conexión del asistente que opera el ERP por WhatsApp."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/personas">
              <Contact className="h-4 w-4" />
              <span className="ml-1.5">Personas</span>
            </Link>
          </Button>
        }
      />

      {/* ── Estado (hero) ──────────────────────────────────────────────── */}
      <Card className="overflow-hidden p-0">
        <div
          className={
            'flex items-center gap-4 px-5 py-4 ' +
            (ready
              ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
              : 'bg-amber-500/10 text-amber-800 dark:text-amber-300')
          }
        >
          {ready ? (
            <CheckCircle2 className="h-8 w-8 shrink-0" />
          ) : (
            <AlertTriangle className="h-8 w-8 shrink-0" />
          )}
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">
              {status.isLoading
                ? 'Cargando estado…'
                : ready
                ? 'Asistente activo'
                : 'Configuración pendiente'}
            </h2>
            <p className="text-sm opacity-90">
              {ready
                ? 'El bot puede recibir mensajes y responder. Prueba el envío abajo.'
                : 'Faltan datos para que el bot funcione. Revisa la lista de abajo.'}
            </p>
          </div>
        </div>

        {s && (
          <div className="space-y-4 p-5">
            <div className="grid gap-2 sm:grid-cols-3">
              <Checklist ok={s.aiEnabled} label="Inteligencia (OpenAI)" missing="Falta OPENAI_API_KEY" />
              <Checklist
                ok={s.twilioConfigured}
                label="Envío por WhatsApp (Twilio)"
                missing="Faltan credenciales Twilio"
              />
              <Checklist ok={Boolean(s.webhookUrl)} label="URL del webhook" missing="Falta WHATSAPP_WEBHOOK_BASE_URL" />
            </div>

            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-border pt-4 text-sm sm:grid-cols-4">
              <Meta label="Modelo" value={s.model} />
              <Meta label="Transcripción" value={s.sttModel} />
              <Meta label="Número emisor" value={s.whatsappFrom ?? '—'} />
              <Meta label="Herramientas" value={String(s.toolCount)} icon={Wrench} />
            </dl>

            {!ready && (
              <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-300">
                Las credenciales (Twilio y OpenAI) se configuran en el{' '}
                <code className="font-mono">.env</code> del servidor — no se editan desde aquí por
                seguridad. Tras cambiarlas, reinicia la API.
              </p>
            )}
          </div>
        )}

        {status.isError && (
          <p className="p-5 text-sm text-destructive">No se pudo cargar el estado del bot.</p>
        )}
      </Card>

      {/* ── Conexión con Twilio ────────────────────────────────────────── */}
      {s && (
        <Card className="p-5">
          <h3 className="text-base font-semibold mb-1 text-foreground">Conectar con Twilio</h3>
          <p className="mb-4 text-sm text-muted-foreground">
            En la consola de Twilio → WhatsApp → “When a message comes in”, pega esta URL como
            webhook (método POST):
          </p>
          {s.webhookUrl ? (
            <WebhookUrl url={s.webhookUrl} />
          ) : (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
              Define <code className="font-mono">WHATSAPP_WEBHOOK_BASE_URL</code> en el{' '}
              <code className="font-mono">.env</code> para ver la URL completa.
            </p>
          )}
          <ol className="mt-4 space-y-1.5 text-sm text-muted-foreground">
            <li>1. Pega la URL en el webhook de Twilio.</li>
            <li>2. Asigna el teléfono de cada persona en Personas.</li>
            <li>3. Envía un mensaje de prueba para confirmar.</li>
          </ol>
        </Card>
      )}

      {/* ── Prueba de envío ────────────────────────────────────────────── */}
      <TestSendCard />

      {/* ── Pie: gestión de personas ───────────────────────────────────── */}
      <Card className="flex items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <Contact className="h-5 w-5 text-primary" />
          <p className="text-sm text-muted-foreground">
            Los números que el bot reconoce se gestionan por persona.
          </p>
        </div>
        <Button asChild variant="ghost" size="sm">
          <Link to="/personas">
            Ir a Personas <ArrowRight className="ml-1.5 h-4 w-4" />
          </Link>
        </Button>
      </Card>
    </PageContainer>
  );
}

/* ── Subcomponentes ──────────────────────────────────────────────────── */

function Checklist({ ok, label, missing }: { ok: boolean; label: string; missing: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
      {ok ? (
        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <AlertTriangle className="h-5 w-5 shrink-0 text-amber-500 dark:text-amber-400" />
      )}
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-foreground">{label}</p>
        {!ok && <p className="truncate text-sm text-amber-600 dark:text-amber-400">{missing}</p>}
      </div>
    </div>
  );
}

function Meta({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div>
      <dt className="flex items-center gap-1 text-muted-foreground">
        {Icon && <Icon className="h-3.5 w-3.5" />}
        {label}
      </dt>
      <dd className="font-medium text-foreground">{value}</dd>
    </div>
  );
}

function WebhookUrl({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard no disponible */
    }
  }
  return (
    <div className="flex items-center gap-2">
      <code className="flex-1 truncate rounded-md border border-border bg-muted px-3 py-2 font-mono text-sm text-foreground">
        {url}
      </code>
      <Button type="button" variant="outline" size="sm" onClick={copy}>
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        <span className="ml-1.5">{copied ? 'Copiado' : 'Copiar'}</span>
      </Button>
    </div>
  );
}

function TestSendCard() {
  const [to, setTo] = useState('');
  const [body, setBody] = useState('');
  const test = useSendChatbotTest();
  const result = test.data;

  async function send() {
    await test.mutateAsync({ to: to.trim(), body: body.trim() || undefined });
  }

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center gap-3">
        <Send className="h-6 w-6 text-primary" />
        <div>
          <h3 className="text-base font-semibold text-foreground">Enviar mensaje de prueba</h3>
          <p className="text-sm text-muted-foreground">
            Verifica el canal sin esperar a que alguien escriba.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1 block text-sm text-muted-foreground">Número destino</label>
          <Input
            value={to}
            onChange={(e) => setTo(e.target.value)}
            inputMode="tel"
            placeholder="+57 300 123 4567"
            className="w-52"
          />
        </div>
        <div className="min-w-0 flex-1">
          <label className="mb-1 block text-sm text-muted-foreground">Mensaje (opcional)</label>
          <Input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Mensaje de prueba…" />
        </div>
        <Button type="button" onClick={send} disabled={test.isPending || to.trim().replace(/\D/g, '').length < 7}>
          {test.isPending ? 'Enviando…' : 'Enviar prueba'}
        </Button>
      </div>

      {test.isError && (
        <p className="mt-3 text-sm text-destructive">No se pudo enviar. Revisa el número e intenta de nuevo.</p>
      )}

      {result && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          {result.status === 'SENT' && (
            <>
              <Badge variant="success">Enviado</Badge>
              <span className="text-muted-foreground">Entregado a Twilio para {result.to}.</span>
            </>
          )}
          {result.status === 'STUB' && (
            <>
              <Badge variant="warning">Modo STUB</Badge>
              <span className="text-muted-foreground">
                Registrado pero NO enviado: faltan credenciales de Twilio en el <code>.env</code>.
              </span>
            </>
          )}
          {result.status === 'FAILED' && (
            <>
              <Badge variant="danger">Falló</Badge>
              <span className="text-muted-foreground">{result.error ?? 'Error de Twilio.'}</span>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
