# Plan de rediseño visual — «Campo moderno»

Origen: pedido del 2026-10-04 («rediseñar todo»). Alcance elegido: identidad
visual nueva + rehacer las pantallas clave. Va encima de `ux/plan-nocturno`
(PLAN_UX.md F0–F7), sin tocar flujos, rutas ni API.

Capturas de referencia del «antes»: 8 pantallas × escritorio 1440 / celular 390.

## Dirección

| | Antes | Ahora |
|---|---|---|
| Fondo | blanco puro | hueso `#F7F3EA` (cálido, cansa menos al sol) |
| Primario | casi negro (zinc) | verde bosque `#1F4D3A` |
| Acento | — | trigo `#C8963E` |
| Menú lateral | blanco | bosque oscuro, texto crema |
| Titulares | Plus Jakarta bold | **Fraunces** (serif con carácter) |
| Datos / cuerpo | Plus Jakarta | Plus Jakarta, cifras tabulares |
| Estados | emerald/amber/rose/blue de Tailwind sueltos | tokens `success` (pasto) · `warning` (trigo) · `danger` (arcilla) · `info` (cielo) |
| Gráficos | negro / verde y rojo puros | paleta `--chart-1…5` de la misma tierra |

Regla: **ningún color de Tailwind con número en las páginas** al cerrar el
plan; todo pasa por tokens, para que el modo oscuro salga gratis.

## Fases

- [x] **R0 · Tokens y tipografía** — `index.css` (claro y oscuro), `tailwind.config.ts` (success/warning/danger/info/chart, `font-display`), Fraunces en `index.html`, `theme_color` del PWA.
- [x] **R1 · Primitivas** — Card, Button, Badge, StatCard, PageHeader, Input, EmptyState, Tabs con la nueva piel.
- [x] **R2 · Armazón** — menú lateral bosque, barra superior, barra inferior del celular, login.
- [x] **R3 · Panel** — saludo + «qué requiere decisión hoy» como franja protagonista, KPIs con serif, gráficos con paleta nueva.
- [x] **R4 · Animales + ficha** — lista con chapeta destacada y estado por color; ficha con cabecera tipo «tarjeta de identidad» y acciones rápidas.
- [x] **R5 · Ordeño** — litros de hoy como protagonista, gráfico de producción con paleta, pestañas nuevas.
- [ ] **R6 · Finanzas** — resultado neto protagonista, flujo de caja ingreso/egreso con pasto/arcilla.
- [ ] **R7 · Barrido** — colores sueltos en el resto de páginas → tokens; gráficos recharts → paleta.
- [ ] **R8 · Verificación** — build, tests, `pnpm audit:mobile`, capturas claro/oscuro 1440/390, despliegue del web.
