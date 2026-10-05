import { useState } from 'react';
import { ShieldCheck, ShieldAlert, Smartphone, Globe } from 'lucide-react';
import { useMfaStatus, useMfaSetup, useMfaEnable, useMfaDisable } from '@/hooks/useMfa';
import { useCountry } from '@/hooks/useCountry';
import { PageContainer, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function SecurityPage() {
  const { profile } = useCountry();
  const status = useMfaStatus();
  const setup = useMfaSetup();
  const enable = useMfaEnable();
  const disable = useMfaDisable();

  const [code, setCode] = useState('');
  const enabled = status.data?.enabled;

  async function startSetup() {
    setCode('');
    await setup.mutateAsync();
  }

  async function confirmEnable() {
    await enable.mutateAsync(code);
    setCode('');
    setup.reset();
  }

  async function confirmDisable() {
    await disable.mutateAsync(code);
    setCode('');
  }

  return (
    <PageContainer>
      <PageHeader
        icon={ShieldCheck}
        title="Seguridad"
        description="Verificación en dos pasos (MFA) para proteger el acceso a tu cuenta."
      />

      <Card className="p-5">
        <div className="mb-4 flex items-center gap-3">
          {enabled ? (
            <ShieldCheck className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <ShieldAlert className="h-6 w-6 text-amber-500 dark:text-amber-400" />
          )}
          <div>
            <h2 className="text-base font-semibold text-foreground">Autenticación en dos pasos (TOTP)</h2>
            <p className="text-sm text-muted-foreground">
              {status.isLoading
                ? 'Cargando…'
                : enabled
                ? 'Activada — se te pedirá un código al iniciar sesión.'
                : 'Desactivada.'}
            </p>
          </div>
        </div>

        {/* Activar */}
        {!enabled && !setup.data && (
          <>
            <p className="mb-3 text-sm text-muted-foreground">
              Usa una app como Google Authenticator o Authy. Al activarla, además de tu contraseña
              necesitarás un código de 6 dígitos para entrar.
            </p>
            {setup.isError && (
              <p className="mb-3 text-sm text-destructive">
                No se pudo iniciar la configuración. La MFA está disponible solo para Owner y Administrador.
              </p>
            )}
            <Button onClick={startSetup} disabled={setup.isPending}>
              {setup.isPending ? 'Generando…' : 'Activar MFA'}
            </Button>
          </>
        )}

        {/* Escanear QR + verificar */}
        {!enabled && setup.data && (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm text-foreground">
              <Smartphone className="h-4 w-4" /> 1. Escanea este código con tu app de autenticación:
            </p>
            <img
              src={setup.data.qrDataUrl}
              alt="Código QR MFA"
              className="h-44 w-44 rounded-lg border border-border"
            />
            <p className="text-sm text-muted-foreground">
              ¿No puedes escanear? Ingresa esta clave manualmente:{' '}
              <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">{setup.data.secret}</code>
            </p>
            <p className="text-sm text-foreground">2. Ingresa el código de 6 dígitos para confirmar:</p>
            <div className="flex items-center gap-3">
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                inputMode="numeric"
                placeholder="123456"
                className="w-40 text-center tracking-[0.3em]"
              />
              <Button onClick={confirmEnable} disabled={enable.isPending || code.length < 6}>
                {enable.isPending ? 'Verificando…' : 'Verificar y activar'}
              </Button>
            </div>
            {enable.isError && (
              <p className="text-sm text-destructive">Código inválido. Intenta de nuevo.</p>
            )}
          </div>
        )}

        {/* Desactivar */}
        {enabled && (
          <div className="space-y-3 border-t border-border pt-4">
            <p className="text-sm text-foreground">
              Para desactivar la MFA, ingresa un código actual de tu app:
            </p>
            <div className="flex items-center gap-3">
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                inputMode="numeric"
                placeholder="123456"
                className="w-40 text-center tracking-[0.3em]"
              />
              <Button
                variant="destructive"
                onClick={confirmDisable}
                disabled={disable.isPending || code.length < 6}
              >
                {disable.isPending ? 'Desactivando…' : 'Desactivar MFA'}
              </Button>
            </div>
            {disable.isError && (
              <p className="text-sm text-destructive">Código inválido. Intenta de nuevo.</p>
            )}
          </div>
        )}
      </Card>

      {/* Localización por país (moneda, documento, autoridades, facturación electrónica) */}
      <Card className="mt-4 p-5">
        <div className="mb-4 flex items-center gap-3">
          <Globe className="h-6 w-6 text-primary" />
          <div>
            <h2 className="text-base font-semibold text-foreground">Localización — {profile.name}</h2>
            <p className="text-sm text-muted-foreground">
              Configuración regional derivada del país de la organización.
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
          <div>
            <dt className="text-muted-foreground">Moneda</dt>
            <dd className="font-medium text-foreground">
              {profile.currency} ({profile.currencySymbol})
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Documento tributario</dt>
            <dd className="font-medium text-foreground">
              {profile.taxIdLabel} · ej. {profile.taxIdExample}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Autoridad sanitaria</dt>
            <dd className="font-medium text-foreground">{profile.sanitaryAuthority}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Autoridad tributaria</dt>
            <dd className="font-medium text-foreground">{profile.taxAuthority}</dd>
          </div>
        </dl>

        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm dark:border-amber-900/50 dark:bg-amber-950/30">
          <span className="font-medium text-amber-800 dark:text-amber-300">{profile.eInvoiceName}</span>
          <span className="text-amber-700 dark:text-amber-400">
            {' '}
            — pendiente de activación (requiere credenciales fiscales del país).
          </span>
        </div>
      </Card>
    </PageContainer>
  );
}
