# Guion del demo — bloque financiero-comercial

**Acceso:** http://89.117.146.226:4173 · `demo@agrotech.co` / `Demo2026!`
Organización **Hacienda La Esperanza — DEMO**, aislada de los datos reales.

Para dejar los datos como nuevos antes de empezar (idempotente, no toca otras
organizaciones):

```bash
cd /home/dev/agrotech
set -a && . ./.env && set +a
pnpm --filter @agrotech/api exec ts-node prisma/seed-demo-cartera.ts
```

---

## Recorrido sugerido (12–15 min)

### 1. Cartera — el gancho (3 min) · `/receivables`

Abrir directamente aquí, no en el dashboard. Es el número que le duele al cliente.

- **$299.872.000 por cobrar, 62% vencido.** Dejar que lo lea.
- Señalar los cinco tramos: hay plata en todos, incluido **+90 días ($54M)**.
- Distribuidora El Novillo: **225 días de mora**. La barra de severidad de la fila
  muestra de un vistazo qué parte de su deuda está podrida.
- Clic en **Ver** → estado de cuenta. Aparece la alerta roja: **cupo de crédito
  excedido**. Aquí se dice la frase que vende: *"el sistema no le va a dejar
  facturarle más a crédito a este cliente hasta que abone."*

### 2. Registrar un abono (2 min) · mismo panel

- Escribir **30.000.000** en el monto. **Sin enviar todavía.**
- Señalar la columna **"Se aplica"** que acaba de aparecer: el sistema muestra a
  qué facturas irá el dinero *antes* de confirmar — las más viejas primero.
- Registrar. Las dos facturas más antiguas desaparecen (saldadas), la tercera
  queda en **abono parcial**.
- Volver a la lista: el total y el % vencido bajaron solos.

### 3. Compras — cerrar el círculo (3 min) · `/purchases`

- Está **FC-BORRADOR-01** ($15.1M) en estado *Borrador*.
- Antes de tocarla, abrir `/supplies` en otra pestaña y anotar el stock de
  **Concentrado lechero 18%**.
- Volver y **Confirmar**. Explicar mientras carga: *"esto hace tres cosas a la
  vez o ninguna: entra el inventario, se registra el egreso y nace la cuenta por
  pagar."*
- Refrescar insumos: el stock **subió 150 bultos**. Volver a `/receivables` →
  pestaña **Por pagar**: apareció la deuda con el proveedor.
- Si preguntan por errores: intentar **Confirmar** otra vez → el sistema lo
  rechaza en vez de duplicar el inventario.

### 4. Reportes (3 min) · `/reports`

- **Estado de resultados**: utilidad **$81.7M**, margen **29,2%**, con la columna
  de variación contra el periodo anterior de igual duración.
- **Descargar en Excel.** Abrirlo en pantalla. Insistir: **son números reales con
  formato, no texto** — el contador puede sumar y filtrar encima. Tres hojas:
  Ingresos, Egresos, Resultado.
- Pestaña **IVA**: generado $9.989.000 − descontable $2.474.905 = **a pagar
  $7.514.095**, desglosado por tarifa (0%, 5%, 19%).
- Pestaña **Kardex**: elegir Concentrado lechero → cada entrada y salida con
  saldo corrido, incluida la compra que se acaba de confirmar.

### 5. Cierre (2 min)

Recordar que todo esto se apoya sobre lo que el sistema ya hacía: ordeño, RFID,
genealogía, trazabilidad con cadena de hash, y el chatbot de WhatsApp.

---

## Qué decir si preguntan (respuestas honestas)

| Pregunta | Respuesta |
|---|---|
| ¿Esto reemplaza mi contador? | No. Ordena la información y se la entrega lista. Todavía no hay plan de cuentas ni partida doble, y los reportes lo dicen al pie. |
| ¿Factura electrónica DIAN? | Aún no. Va por integración con un proveedor tecnológico y el trámite ante la DIAN tarda 3–4 semanas por su cuenta. |
| ¿Nómina? | Hoy solo acumula horas trabajadas. La liquidación con prestaciones y seguridad social no está. |
| ¿El costo de mis insumos? | El kardex muestra cantidades y el costo de cada movimiento. Costeo promedio ponderado (para costo de ventas real) es el siguiente paso. |
| ¿Maquinaria, combustible, depreciación? | No existe todavía. Es un módulo aparte. |

**Regla del demo:** si algo no está, decirlo de una. Prometer un módulo que no
existe se paga caro en la implementación.

---

## Trampas a evitar

- **No** entrar a `/finance` viejo durante el demo: muestra el libro de caja
  plano y confunde con el nuevo estado de resultados.
- **No** abrir el selector de organización: hay organizaciones de prueba viejas.
- Si la cartera aparece vacía, el seed no corrió o se está mirando otra
  organización. Verificar el login.
- Las descargas requieren sesión activa; si el token expiró, la descarga falla
  en silencio. Refrescar la página antes de empezar la sección de reportes.
