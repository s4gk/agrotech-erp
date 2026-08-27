# Módulo `whatsapp-agent` — Agente conversacional de WhatsApp para todo el ERP

Permite operar **todo el ERP desde WhatsApp** (texto **o** nota de voz) mediante un
**agente con _tool-calling_**: el LLM mantiene una conversación, decide qué
**herramientas** invocar (consultar animales, registrar pesajes/vacunas/eventos,
ver producción de leche, ventas, finanzas, alertas, KPIs…) y responde por el mismo
chat. Las escrituras de alto impacto piden **confirmación**.

> Stack: NestJS + Prisma (PostgreSQL) + Redis + Twilio (WhatsApp) + OpenAI
> (Whisper para voz + GPT con function-calling). Multi-tenant y con **RBAC por rol**.

> **Evolución:** este módulo nació como un agente de voz "de un solo tiro" (1 nota →
> 1 intención → 1 de 3 comandos). Se reescribió a un **bucle agéntico** con catálogo
> de herramientas, memoria de conversación y confirmación de dos pasos, reutilizando
> el transporte (Twilio), la identidad zero-click y el STT del diseño anterior.

---

## 1. Flujo de punta a punta

```
 Usuario (WhatsApp): texto 💬 o nota de voz 🎙️
        ▼
   Twilio ──POST webhook──► WhatsappAgentController
                                 │ (1) valida firma HMAC
                                 │ (2) responde 200 + TwiML vacío  ◄── ACK inmediato
                                 ▼
                        WhatsappAgentService (background)
        ┌───────────────┬───────────────┬──────────────────────────┐
        ▼               ▼               ▼                          ▼
  idempotencia    IdentityResolver  AudioProcessor           ChatbotService
  (Redis SETNX)   (zero-click +     (descarga+Whisper,        (bucle LLM con
  por MessageSid   rol RBAC)         si es voz)                 function-calling)
                                                                    │
                         ┌──────────────────────────────────────────┤
                         ▼                                          ▼
                   ToolRegistry  ──despacha por nombre + RBAC──►  ~65 herramientas
                   (catálogo OpenAI)                              (20 dominios)
                         │                                          │
                         │  escrituras de alto impacto:             ▼
                         │  prepare → confirmar_accion        Servicios del ERP
                         ▼                                    (acotados al tenant)
                  PendingActionStore                                │
                                                                    ▼
                                       MessagingService ──► respuesta por WhatsApp ✅
```

**Pasos:**

1. **Recepción segura** — Twilio hace `POST`; `TwilioSignatureGuard` valida la firma
   HMAC **antes** de cualquier lógica.
2. **ACK inmediato** — el controller responde `200` (TwiML vacío) y procesa en
   segundo plano (fire-and-forget).
3. **Idempotencia** — `ConversationStore.markFirstSeen(MessageSid)` (Redis `SET NX`)
   descarta los reintentos de Twilio: cada mensaje se procesa una sola vez.
4. **Zero-click auth** — `From` → `User`/`Worker` → `organizationId` **y rol RBAC**.
5. **Texto** — si es nota de voz, se transcribe con Whisper; si es texto, se usa tal cual.
6. **Agente** — `ChatbotService` corre el bucle de _tool-calling_ con el historial
   de la conversación (Redis) hasta producir una respuesta.
7. **Respuesta** — se contesta por WhatsApp.

---

## 2. Archivos del módulo

| Archivo | Responsabilidad |
|---|---|
| `whatsapp-agent.module.ts` | Wiring por DI: importa los 20 módulos de dominio y registra los grupos de herramientas bajo el token `TOOL_GROUP`. |
| `whatsapp-agent.controller.ts` | Webhook `POST /api/v1/whatsapp-agent/inbound` (firma + ACK + background). |
| `whatsapp-agent.service.ts` | Orquestador: idempotencia → identidad → texto/voz → `ChatbotService` → respuesta. |
| `identity-resolver.service.ts` | Zero-click auth: teléfono → `User`/`Worker` → `organizationId` + **rol**. |
| `audio-processor.service.ts` | Descarga el media de Twilio + STT con Whisper. |
| `guards/twilio-signature.guard.ts` | Validación de firma `X-Twilio-Signature`. |
| `agent/chatbot.service.ts` | **Bucle agéntico**: llama al LLM con el catálogo, ejecuta herramientas, itera. |
| `agent/tool-registry.service.ts` | Agrega los grupos, expone el catálogo OpenAI, despacha con RBAC + `confirmar/cancelar_accion`. |
| `agent/tool.types.ts` | `ToolDef`/`ToolGroup`/`ToolContext`, helper `roleAllowed`, token `TOOL_GROUP`. |
| `agent/conversation.store.ts` | Historial multi-turno e idempotencia en **Redis** (con TTL y recorte). |
| `agent/pending-action.store.ts` | Acciones pendientes de confirmación (memoria + TTL 10 min). |
| `agent/bot-resolvers.ts` | Resolutores compartidos: chapeta→animal, finca por defecto, tercero→contraparte e insumo por nombre (Prisma). |
| `agent/system-prompt.ts` | System prompt (rol, estilo WhatsApp, anti-alucinación, protocolo de confirmación). |
| `agent/tools/*.tools.ts` | **20 grupos de herramientas**, uno por dominio. |
| `dto/agent-intent.ts` | `ResolvedIdentity` (incluye `role`). |

---

## 3. Catálogo de herramientas (~65)

Cada grupo envuelve los servicios de un dominio. Las **escrituras de bajo impacto**
se ejecutan directo; las de **alto impacto** (ventas, finanzas, dar de baja) van por
`prepare → confirmar_accion`.

| Dominio | Herramientas (ejemplos) |
|---|---|
| Animales | `consultar_animal`, `listar_animales`, `registrar_animal`, `dar_de_baja_animal`🔒 |
| Pesos | `registrar_pesaje`, `historial_pesajes`, `resumen_gmd_finca` |
| Salud | `registrar_vacunacion`, `registrar_tratamiento`, `historial_salud`, `alertas_retiro` |
| Reproducción | `registrar_evento_reproductivo`, `historial_reproductivo`, `kpis_reproductivos` |
| Leche | `produccion_leche_finca`, `estado_lactancias`, `historial_leche_animal`, `abrir_lactancia`, `secar_vaca` |
| Lotes | `listar_lotes`, `crear_lote`, `metricas_lote` |
| Potreros | `listar_potreros`, `resumen_potreros` |
| Ventas | `registrar_venta`🔒, `listar_ventas`, `rentabilidad_ventas` |
| Finanzas | `registrar_movimiento_financiero`🔒, `flujo_caja_mensual`, `resumen_financiero_categorias` |
| Insumos | `listar_insumos`, `resumen_insumos`, `crear_insumo` |
| Trabajadores | `listar_trabajadores`, `listar_tareas`, `crear_tarea` |
| Contrapartes | `listar_contrapartes`, `crear_contraparte` |
| Compras | `registrar_compra`, `confirmar_compra`🔒, `anular_compra`🔒, `listar_compras`, `resumen_compras` |
| Cartera | `resumen_cartera`, `cartera_por_edades`, `estado_cuenta_tercero`, `registrar_abono`🔒, `listar_abonos` |
| Reportes | `estado_resultados`, `kardex_insumo`, `resumen_iva` |
| Cumplimiento | `inventario_sinigan`, `reporte_vacunacion_ica`, `listar_guias_movilizacion` |
| Notificaciones | `alertas_pendientes`, `marcar_alertas_leidas` |
| Analytics | `indicadores_finca`, `tablero_ejecutivo`, `comparar_fincas` |
| Genealogía | `consanguinidad_animal`, `pedigri_animal` |
| Nutrición | `listar_ingredientes`, `balancear_racion` |
| _(transversal)_ | `confirmar_accion`, `cancelar_accion` |

🔒 = requiere confirmación explícita (alto impacto).

**Añadir una herramienta nueva** = crear/editar un `*.tools.ts` (un `ToolDef` con
`name`, `description`, `parameters` JSON-Schema, `handler`, y `roles` opcional) y, si
es un grupo nuevo, registrarlo en `TOOL_GROUPS` del módulo.

### 3.1 Bloque financiero-comercial

Los cuatro grupos añadidos en agosto de 2026 traducen la jerga del usuario al
modelo contable, que es donde estaba el riesgo:

- **Lado de la cartera**: el usuario dice "clientes"/"proveedores"; la herramienta
  lo traduce a `INBOUND`/`OUTBOUND`. Nunca se le pide al LLM que acierte la
  convención contable.
- **Abonos**: `registrar_abono` muestra el **saldo actual** en el resumen de
  confirmación y advierte si el monto lo excede (el remanente queda a favor). El
  cruce es FIFO sobre los documentos abiertos, igual que en la web.
- **Compras en dos tiempos**: `registrar_compra` crea un **BORRADOR** (sin efecto
  en inventario ni en resultados) y se ejecuta directo; `confirmar_compra` es la
  que mueve stock, causa el egreso y abre la CxP, y por eso sí exige confirmación.
- **Documentos por número de factura**: nadie dicta un UUID por WhatsApp, así que
  las compras se localizan por `invoiceNumber` o por el código corto que se
  muestra en los listados; si hay más de una coincidencia, se pregunta.
- **Reportes recortados**: `estado_resultados`, `kardex_insumo` y `resumen_iva`
  devuelven en la web mucho detalle para pantalla y exportación; aquí se resumen
  a lo que se puede leer en un chat, y los CSV/Excel se remiten a la web.

---

## 4. Seguridad

### 4.1 Firma de Twilio (anti-spoofing)
`guards/twilio-signature.guard.ts` valida `X-Twilio-Signature` (HMAC-SHA1 sobre la
URL pública + parámetros). La URL se reconstruye con `WHATSAPP_WEBHOOK_BASE_URL` +
`req.originalUrl` (el reverse proxy termina TLS). **Fail-closed en producción**.

### 4.2 Autenticación zero-click
El "credencial" es **el teléfono + la firma de Twilio**. `IdentityResolverService`
normaliza `From`, busca `User` (con su `OrganizationUser.role`) o `Worker` (rol
`WORKER`), comparando por los últimos 10 dígitos. Sin match → `UnknownSenderError`
y **silencio** (evita enumeración).

### 4.3 RBAC por herramienta
Cada `ToolDef` declara `roles?`. `ToolRegistry.execute` deniega con `PERMISO_DENEGADO`
si el rol del remitente no está autorizado, y **re-valida** al `confirmar_accion`
(el rol no pudo cambiar a mitad de la confirmación, pero la acción pendiente guarda
sus roles permitidos). Roles de escritura financiera (`registrar_venta`,
`registrar_movimiento_financiero`) = `OWNER | FOREMAN | ACCOUNTANT`, igual que los
`@Roles` de los controllers REST.

### 4.4 Aislamiento por tenant
Todo handler usa `identity.organizationId` (y `farmId` cuando aplica). Los
resolutores de chapeta/finca filtran siempre por organización.

---

## 5. Conversación y confirmación

- **Memoria multi-turno** — `ConversationStore` guarda el historial en Redis por
  `wa:{organizationId}:{phone}`, con TTL de 2 h y recorte a los últimos 24 turnos
  (sin romper la cadena de _tool-calls_).
- **Confirmación de dos pasos** — una herramienta de alto impacto llama a
  `ctx.prepare(resumen, roles, run)`, que guarda el cierre `run` en
  `PendingActionStore` (memoria, TTL 10 min) y devuelve `PREPARADO …`. El LLM muestra
  el resumen; al recibir un "sí" llama a `confirmar_accion` (ejecuta `run`), o
  `cancelar_accion` (descarta).

---

## 6. Configuración (variables de entorno)

```bash
# Twilio (sin SID+TOKEN, MessagingService corre en modo STUB: registra, no envía)
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_WHATSAPP_FROM=+14155238886

# URL pública base con la que Twilio firma el webhook (SIN barra final).
WHATSAPP_WEBHOOK_BASE_URL=https://erp.vestel.com.co

# OpenAI: STT (Whisper) + LLM con function-calling
OPENAI_API_KEY=
OPENAI_STT_MODEL=whisper-1
OPENAI_LLM_MODEL=gpt-4o-mini      # modelo por defecto del agente
# Opcional: override del modelo SÓLO para el bot (si no, usa OPENAI_LLM_MODEL)
WHATSAPP_BOT_MODEL=gpt-4o-mini
```

> No se añadieron variables **obligatorias** nuevas: el agente reutiliza
> `OPENAI_API_KEY`, Twilio y Redis ya presentes. Sin `OPENAI_API_KEY` el bot
> responde un aviso controlado en vez de operar.

**Webhook en Twilio:** `POST {WHATSAPP_WEBHOOK_BASE_URL}/api/v1/whatsapp-agent/inbound`

---

## 7. Cómo probarlo

1. Configura env y registra el webhook en Twilio (Sandbox o número productivo).
2. Asegúrate de que el `phone` del `User`/`Worker` exista y coincida con el remitente
   (y que el `User` tenga membresía con el rol adecuado).
3. Desde WhatsApp, escribe o manda una nota de voz, p.ej.:
   - *"¿Cuántos animales hay en la finca?"* → `listar_animales`.
   - *"Registra que la vaca 1234 pesó 320 kilos"* → `registrar_pesaje` (+ GMD).
   - *"Vendí la 1234 en 3 millones"* → `registrar_venta` pide **confirmación** → "sí".
   - *"¿Tengo alertas?"* → `alertas_pendientes`.

### Tests
```bash
# Unit + DI smoke (sin DB/Redis/LLM reales)
pnpm -C apps/api jest src/modules/whatsapp-agent
```
- `agent/tool-registry.service.spec.ts` — RBAC + confirmación de dos pasos.
- `agent/tools.catalog.spec.ts` — catálogo (nombres únicos, esquemas válidos).
- `agent/tools/financial.tools.spec.ts` — cartera/compras/reportes: traducción de
  lenguaje natural al dominio, lado de la cartera, parseo de renglones y que las
  escrituras de alto impacto NO se ejecuten sin confirmar.
- `whatsapp-agent.module.spec.ts` — el grafo DI completo instancia y registra ~65 tools.
```

---

## 8. Panel de administración (frontend)

Vista en el ERP (solo `OWNER`): **menú "WhatsApp / Chatbot" → `/whatsapp-config`**.

- **Estado del bot** (lectura): banderas de IA/Twilio/firma, modelo, número emisor,
  nº de herramientas y la **URL del webhook copiable** para pegar en Twilio. Los
  secretos NO se muestran ni se editan desde la UI (viven en `.env`).
- **Personas vinculadas**: asigna/edita el teléfono de WhatsApp de cada usuario y
  trabajador (lo que el bot usa para reconocer quién escribe).

Endpoints (solo `OWNER`, `JwtAuthGuard` + `RolesGuard`):

```
GET   /api/v1/whatsapp-agent/admin/status   → ChatbotStatus (banderas, webhookUrl)
GET   /api/v1/whatsapp-agent/admin/links    → { users[], workers[] } con su phone
PATCH /api/v1/whatsapp-agent/admin/links    → { actorType, actorId, phone|null }
```

Backend: `admin/chatbot-admin.controller.ts` · `admin/chatbot-admin.service.ts`.
Frontend: `apps/web/src/pages/settings/WhatsappConfigPage.tsx` +
`apps/web/src/hooks/useChatbot.ts`.

---

## 9. Próximos pasos sugeridos

1. **Métricas de uso** del bot (mensajes/día, herramientas más usadas).
2. **Más escrituras** con resolución de entidades (mover animal a potrero/lote,
   movimientos de insumos por nombre) — la arquitectura ya lo soporta.
3. **`EventSource.WHATSAPP`** (hoy se hereda el `source` de cada servicio).
4. **Columna `phone_e164`** normalizada e indexada para el matching a gran volumen.
5. Evaluar **Claude (Anthropic)** como motor del agente (mejor tool-calling); el
   `ChatbotService` es el único punto a cambiar.
```
