# TicketStudio

**Powered by [ticketmesh](https://github.com/listerineh/ticketmesh).** [Read in English](README.md)

TicketStudio es el producto web sobre ticketmesh, un backend de venta de entradas que nunca vende un asiento dos veces, para eventos pequeños y medianos. Su meta es ser la forma más rápida de crear un evento y de comprar una entrada. Una sola app de SvelteKit tiene tres áreas:

- **Boletería:** el comprador encuentra eventos cerca, elige asientos o entradas de pie, los reserva con una cuenta regresiva, paga y ve llegar el resultado en tiempo real.
- **Estudio:** el negocio crea eventos y distribuciones de venue con bloques (secciones con asientos y zonas de pie), publica, comparte, reparte links de referidos y sigue sus ventas.
- **Admin:** los operadores crean cuentas de negocio, controlan eventos (volver a borrador, cancelar con reembolsos) y ven ingresos y reportes.

Es un proyecto de portafolio y de aprendizaje, construido fase por fase. Solo se afirman cifras medidas: ver [docs/verified-facts.md](docs/verified-facts.md).

> **Estado:** la fase F6, la consola de admin, quedó lista el 2026-12-23 junto con las fases 13 y 16 de ticketmesh. Un admin entra a `/admin`, en el shell del Studio con sus propias secciones:
>
> - **Negocios:** todos los negocios, del más nuevo al más viejo, junto al formulario que crea uno con su primer miembro (C20).
> - **Eventos:** cualquier evento por estado, nombre o negocio (C21). Un admin lo despublica con un motivo, y su página pública pasa a ser un 404 mientras las órdenes pagadas lo siguen nombrando (C22), o lo cancela de forma definitiva con un motivo y escribiendo su nombre. Cada orden pagada se reembolsa entonces una sola vez, y un comprador con la orden abierta ve cuánto y por qué sin recargar (C23, C25).
> - **Reportes:** los ingresos por día o por negocio en hasta 366 días, y lo mismo en CSV (C26). Un negocio ve cómo se vende cada evento suyo, por bloque y en total, con los descuentos y los reembolsos aparte.
> - **Problemas:** los reembolsos que no terminaron o que fallaron en el proveedor, los mensajes que un servicio no pudo procesar, que un admin envía de nuevo con un motivo, y cada tarjeta rechazada en los últimos 7 días (C26).
> - **Log de auditoría:** lo que hicieron los admins, en tres listas: eventos, negocios y reintentos (C24).
>
> Todos los formularios funcionan sin JavaScript. Todos los e2e pasaron en los dos stacks en su último checkpoint, 235 contra el mock y 229 contra ticketmesh, con axe en 0 y todos los presupuestos cumplidos; una venta llega a los números en 768 ms en el p95, con un objetivo de 5 s ([hechos verificados](docs/verified-facts.md)).
>
> **Ahora: la fase F7, pagos reales,** con la fase 17 de ticketmesh. Los slices (a), (b) y (c) quedaron listos el 2026-12-23. Pagar lleva a la página del propio proveedor de pagos (una de ejemplo: no se cobra nada) y el comprador vuelve a una orden que pasa sola a "Pagado", con o sin JavaScript. Salir de esa página conserva los asientos y la orden, con el tiempo que queda y "Continuar el pago", también desde Mis entradas. Aquí nunca se escribe una tarjeta. Contra ticketmesh, Pagar → la página de pago tardó 863 ms en el p95 (objetivo 2 s) y aprobar → "Pagado" 721 ms (objetivo 1,5 s); allí pasaron 232 tests, con axe en 0 y todos los presupuestos cumplidos ([hechos verificados](docs/verified-facts.md)). Los avisos del proveedor pueden repetirse, mentir o no llegar nunca, y a ningún comprador se le cobra sin darle asientos o un reembolso: un pago que llega cuando la reserva ya se había acabado se reembolsa, y la orden dice por qué. Studio avisa de un código de referido que deja una entrada demasiado barata para una tarjeta. "Reembolsado" significa que el proveedor devolvió el dinero: un reembolso que falla aparece en Problemas de la consola, con lo que hay que hacer, y un evento cancelado cierra sus páginas de pago abiertas. El e2e pasó en los dos stacks, 241 tests en el mock y 236 contra ticketmesh. Todavía no se ha probado contra Stripe: ese es el slice (d), el siguiente.

> **Antes:** la fase F5, enlaces de referido con descuento, quedó lista el 2026-12-16 junto con la fase 15 de ticketmesh. Un negocio crea códigos de referido en la página del Studio de un evento publicado, sugeridos a partir de para quién son ("Radio Sur" → `RADIO-SUR-HKG`) o escritos, cada uno con un descuento opcional fijo o en porcentaje, un tope de entradas y su enlace `/r/{code}` para compartir. Quien abre un enlace llega a la página del evento, que sigue siendo una sola página cacheada para todos: el código espera en una cookie httpOnly durante 7 días y la visita cuenta una vez al día por visitante, un id aleatorio, nunca una IP. En el checkout ticketmesh pone el precio de la orden con el código: la línea del descuento se ve antes de pagar, un código del 100 % no pide tarjeta, y un precio que cambió mientras tanto se muestra para confirmarlo, con o sin JavaScript. Después el negocio lee de cada código sus visitas, órdenes pagadas, entradas y descuento dado, con un total. Todos los e2e pasaron en los dos stacks en el último checkpoint, 168 contra ticketmesh con axe en 0 y todos los presupuestos cumplidos ([hechos verificados](docs/verified-facts.md)). La fase F4, descubrimiento y compartir, quedó lista el 2026-12-14 (ver la hoja de ruta).

> **Pasada de desktop (antes de F6):** el slice (a), la grilla y el shell, quedó listo el 2026-12-18. Todas las páginas usan una misma grilla; la boletería tiene una barra superior con un menú (páginas, idioma, tema, la cuenta) y un footer que dice que sus eventos son de ejemplo. Desde 1024 px el Studio funciona como una app: un sidebar con sus secciones, el idioma, el tema y la cuenta, una barra y un footer de una línea que no se mueven, y páginas que se desplazan en la columna junto al sidebar, a todo su ancho. Los cambios de página se funden y el menú entra deslizándose, en CSS con los tokens de movimiento, y nada se mueve con movimiento reducido. El e2e pasó en los dos stacks, 183 contra el mock y 178 contra ticketmesh, con todos los presupuestos cumplidos ([datos verificados](docs/verified-facts.md)). El slice (b), las páginas de la boletería, quedó listo el 2026-12-20: desde 1024 px la página del evento pone la sala junto a su precio y Compartir, una sección empieza por su mapa de asientos con la selección y la sala al lado, el checkout y la orden ponen el total y Pagar (o los enlaces de la orden) junto a las entradas, y Mis entradas es una tabla cuyas filas abren su orden; por debajo de 1024 px cada página sigue con su diseño de teléfono. El LCP de la página del evento es 0,9 s y el INP de tocar un asiento 60 ms (Lighthouse, móvil); el e2e pasó en los dos stacks, 186 contra el mock y 180 contra ticketmesh. El slice (c), las páginas del Studio, quedó listo el 2026-12-21, y con él la pasada de desktop: desde 1024 px los eventos, los venues y los códigos de referido son tablas cuyas filas abren su página, la página de un evento en el Studio mantiene su formulario a un ancho de lectura con sus datos y Compartir en un panel fijo al lado, un código de referido se crea en un formulario junto a la lista, y el editor de bloques y el asistente usan el ancho de la columna sin ningún campo más ancho que 40rem. El INP del editor de bloques es 32 ms con 2.000 asientos; el e2e pasó en los dos stacks, 186 contra el mock y 180 contra ticketmesh, con todos los presupuestos cumplidos. Lo siguiente: F6.
>
> Antes, la fase F2, la boletería, está terminada (checkpoint F2, 2026-12-09): cada historia pasa contra el mock y contra ticketmesh dentro de sus presupuestos (LCP de la página del evento 0.8 s), con axe en 0 en los dos idiomas. La fase F3, el Estudio, tiene sus cinco slices hechos: un negocio publica un evento desde la revisión del asistente, comparte su enlace desde la página del evento en el Estudio, edita después su nombre, fecha y descripción, y el evento se vende en la boletería. El recorrido de 3 minutos con script (un negocio nuevo publica un evento de dos bloques y luego un comprador paga un asiento) pasa contra el mock y contra ticketmesh; sus tiempos están en verified-facts. La fase F3 se cerró con su checkpoint el 2026-12-11: una sesión ya sobrevive a una respuesta de refresh perdida en cualquier instancia (ADR 0011 de ticketmesh), y están medidos el refresh y la lista de eventos del Estudio (p95 bajo 20 ms con 50 negocios) y el paso de precios del asistente (INP de 32 ms con 2.000 asientos). Los dos repos prueban el mismo contrato HTTP.
>
> Un miembro de un negocio ya puede:
>
> - entrar al Estudio y seguir con la sesión abierta mientras trabaja (la sesión se renueva sola con los refresh tokens de ticketmesh);
> - ver los eventos del negocio, borradores incluidos, del más nuevo al más viejo, con las entradas que le quedan a cada uno;
> - guardar una biblioteca de recintos, con diseños hechos en un editor de bloques (secciones con asientos, con filas, pasillos y asientos que faltan, y zonas de pie) que los muestra tal como los verá un comprador;
> - crear un evento en un asistente de cinco pasos (datos, lugar y plano, precios, límite de compra, revisión), copiando al evento el plano de un recinto o armándolo ahí; cada paso funciona también sin JavaScript;
> - dejar un borrador y retomarlo en cualquier dispositivo: con JavaScript cada paso se guarda solo tras una pausa, y el borrador se abre en su primer paso sin terminar;
> - crear códigos de referido para un evento publicado, cada uno con un enlace para compartir y un descuento opcional, y ver lo que trajo cada código.
>
> Dos personas que editan el mismo recinto o borrador nunca se pisan: a la segunda se le avisa que cambió en otro lado. Un comprador ya puede:
>
> - ver eventos y abrir una sección;
> - elegir asientos y lugares de pie en varias secciones, y ver en el mapa las reservas de otros compradores en el momento en que ocurren;
> - reservar lo elegido de una vez, con cuenta regresiva;
> - pagar en la página del proveedor de pagos (una de ejemplo: no se cobra nada), salir y continuar después, y ver la orden resolverse en vivo;
> - encontrar sus órdenes en Mis entradas;
> - ver lo que está a la venta en su ciudad, o en todas, y cambiar de ciudad con o sin JavaScript;
> - abrir el enlace de un promotor y llegar al evento, con el código recordado para él y su descuento a la vista en el checkout y en la orden.
>
> Los planes están en [tasks/plan-storefront.md](tasks/plan-storefront.md) , [tasks/plan-studio.md](tasks/plan-studio.md) y [tasks/plan-discovery.md](tasks/plan-discovery.md); los resultados medidos, en [docs/verified-facts.md](docs/verified-facts.md).

## Cómo encaja

```mermaid
flowchart LR
    browser([navegador]) -->|HTML, form actions| kit[TicketStudio<br/><sub>SvelteKit · su servidor es el BFF</sub>]
    kit -->|token de la cookie de sesión| gw[gateway de ticketmesh]
    browser -.->|WebSocket: una orden con ticket de un solo uso,<br/>el canal público de un evento| gw
    gw --> services[auth · catalog · inventory · orders · notifier · promotions]
    kit -.->|búsqueda de direcciones, solo el Studio| osm[OpenStreetMap]
    browser -.->|teselas del mapa, solo páginas de locales| osm
```

El navegador nunca tiene un token. [docs/architecture.md](docs/architecture.md) dibuja TicketStudio en C4: sus contenedores y lo que el edge puede cachear, los componentes del BFF, y el checkout y el mapa de asientos en vivo paso a paso. Las vistas también están exportadas como SVG y PNG en [docs/c4](docs/c4).

- **Sesión:** el servidor de SvelteKit cambia las credenciales con el auth de ticketmesh, guarda el JWT en una cookie httpOnly y llama al gateway en nombre del usuario. Por eso funciona como un backend del frontend (BFF). Renueva el token de acceso con el de refresco antes de que caduque, gasta cada token de refresco una sola vez aunque lleguen peticiones juntas, y se recupera cuando el navegador pierde la respuesta de una renovación (ver [la sesión](docs/architecture.md)).
- **Notificaciones en vivo:** solo los WebSockets van directo del navegador al gateway. El estado de una orden se abre con un ticket de un solo uso, válido 30 segundos, que emite el servidor. El mapa de asientos de un evento abre el canal público del evento, sin ticket: cada retención, liberación o venta aparece al instante en todos los mapas abiertos. Mientras ese canal no está disponible, el mapa lee la disponibilidad cada 5 s.
- **Mapas:** el pin de un local se elige en OpenStreetMap. El mapa (Leaflet) carga solo cuando un negocio lo abre, y solo las páginas de locales permiten sus teselas en la CSP. La búsqueda de direcciones pasa por el BFF hacia Nominatim, como pide su política de uso: una llamada por segundo, respuestas en caché un día, y solo cuando se pide. Los e2e nunca llaman a OpenStreetMap; responde el mock.
- **Enlaces de referido:** `/r/{code}` es solo código de servidor. Le pregunta a ticketmesh adónde lleva el código (C17, en menos de 1 s, o el visitante va al inicio), pone dos cookies httpOnly, el id aleatorio del visitante (`ts_vid`, un año) y el código por evento (`ts_ref`, 7 días), y responde 302 al evento. Las vistas previas de enlaces y los prefetch reciben el mismo redirect pero sin cookies; `/r` acepta 30 aperturas por minuto por dirección.

## Stack

| Aspecto     | Elección                                                                           |
| ----------- | ---------------------------------------------------------------------------------- |
| Framework   | SvelteKit 3 (runes de Svelte 5), TypeScript estricto, Node 24                      |
| Estilos     | Tailwind CSS 4, tokens de diseño como variables CSS                                |
| Componentes | Design system propio sobre las primitivas headless de Bits UI                      |
| i18n        | Paraglide, inglés y español; la URL lleva el idioma (`/`, `/es/…`)                 |
| Tests       | Vitest (node y modo navegador), Playwright                                         |
| Hosting     | Vercel (adapter-vercel)                                                            |
| Mapas       | Leaflet 1.9 sobre teselas de OpenStreetMap, al abrirlo; Nominatim para direcciones |

Las dependencias se instalan con un corte de 14 días (`npm install --before=…`) y el lockfile las fija, así una versión recién publicada nunca entra al build. Las razones de cada elección están en [SPEC.md](SPEC.md).

## Para empezar

```bash
nvm use                               # Node 24, desde .nvmrc
npm ci
git config core.hooksPath .githooks   # rechaza mensajes de commit que no sean convencionales
npm run dev                           # http://localhost:5173
```

La app habla con el gateway de ticketmesh (`make up` en el repo de ticketmesh lo sirve en `http://localhost:8080`). Sin él, `MOCK_GATEWAY=1 npm run dev` sirve la misma API con mocks en el proceso (MSW), incluidos un WebSocket de notificaciones simulado en el puerto 4175 y una página de pago de ejemplo en el 4179 (contra un gateway real, `PAYMENTS_ORIGIN` dice el origen del proveedor; por defecto, el sustituto local de ticketmesh en `http://localhost:8090`); `npm run seed:sample` crea los eventos de muestra en un gateway real, y `npm run seed:business` crea ahí un negocio y su primer miembro (con el endpoint de admin) e imprime el login del miembro, la entrada al Estudio; en el mock, `organizer@sample.test` ya es miembro del negocio de muestra, y el negocio ya tiene un recinto, "Sample theatre". `E2E_GATEWAY=real npx playwright test` corre los e2e contra ticketmesh; no necesita seed ni volúmenes nuevos, porque cada corrida crea y publica su propia copia del evento de muestra, y un negocio propio (`tests/global-setup.ts`).

| Comando                      | Qué hace                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| `npm run dev`                | Servidor de desarrollo                                                               |
| `npm run check`              | Compila los mensajes, luego svelte-check y TypeScript                                |
| `npm run lint`               | Prettier y ESLint                                                                    |
| `npm run test:unit -- --run` | Vitest: tests unitarios (node) y de componentes (navegador)                          |
| `npm run test:e2e`           | Playwright contra el build de producción (`npx playwright install chromium` una vez) |
| `npm run build`              | Build de producción para Vercel                                                      |

## Roadmap

Cada fase del frontend llega junto con la fase de ticketmesh que necesita, y todo el sistema corre en local mientras ambos crecen ([SPEC.md](SPEC.md#build-order-frontend-and-backend-together)).

| Fase | Qué entrega                                                                                                                                                  | Fase de ticketmesh                 | Estado                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1   | Design system (✅ tokens, componentes, Storybook) y plataforma (shell, sesión, cliente del gateway, guards)                                                  | auth actual                        | ✅ hecha                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| F2   | Boletería: página del evento, asientos y zonas de pie, reserva, checkout, estado en vivo, mis órdenes                                                        | B12 venues e inventario mixto      | ✅ hecha                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| F3   | Estudio: asistente de eventos, editor de venues por bloques, precios y límites de compra, publicación                                                        | B11 roles · B12                    | ✅ terminada (checkpoint F3, 2026-12-11): slice (a) lista (cuentas de negocio, sesiones que se renuevan, la puerta del Estudio); slice (b) lista (el Estudio lista los eventos de mi negocio); slice (c) lista (la biblioteca de recintos y su editor de bloques); slice (d) lista (el asistente de eventos, borradores que se guardan solos y se retoman); slice (e) lista (publicar, la página del evento en el Estudio con su enlace y sus datos, el recorrido de 3 minutos) |
| F4   | Descubrimiento y compartir: por ciudad y cerca de mí, páginas públicas con previsualización en redes                                                         | B14 descubrimiento                 | ✅ hecha (2026-12-14): listas por ciudad (LCP 0.8 s), un pin en locales y eventos, cerca de mí, Compartir y la imagen de vista previa del evento                                                                                                                                                                                                                                                                                                                                |
| F5   | Links de referidos con descuento                                                                                                                             | B15 referidos                      | ✅ lista (2026-12-16): códigos en el Studio, el enlace `/r/{code}`, el descuento en el checkout con órdenes gratis, resultados por código                                                                                                                                                                                                                                                                                                                                       |
| D    | Pasada de desktop: una grilla, la barra superior, el menú y el footer, el Studio como app con sidebar, movimiento, y luego cada página diseñada para desktop | —                                  | ✅ terminada (2026-12-21): slice (a) la grilla y el shell, (b) las páginas de la boletería, (c) las del Studio                                                                                                                                                                                                                                                                                                                                                                  |
| F6   | Admin: cuentas de negocio, volver a borrador y cancelar, ingresos y reportes                                                                                 | B13 ciclo de vida · B16 reportería | ✅ lista (2026-12-23): slice (a) la consola y sus negocios, (b) eventos, despublicar y el log de auditoría, (c) cancelar con reembolsos, (d) reportes, problemas y las ventas de un negocio                                                                                                                                                                                                                                                                                     |
| F7   | Pagos reales: paso de pago alojado                                                                                                                           | B17 pasarela de pagos              | 🚧 slices (a), (b) y (c) listos el 2026-12-23: pagar en la página del proveedor y volver, hagan lo que hagan su webhook y sus reembolsos; sigue (d), el propio Stripe                                                                                                                                                                                                                                                                                                           |
| F8   | Entregar una entrada: un comprador pasa una entrada pagada a otra cuenta                                                                                     | B19 entradas y transferencia       | 🗓 planificada                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Documentación

- [SPEC.md](SPEC.md): objetivo, stack, mapa de módulos, contrato con el backend y sus huecos, principios de diseño, estrategia de tests
- [tasks/plan.md](tasks/plan.md): el plan de la fase 1, tarea por tarea, con criterios de aceptación
- [SPEC-storefront.md](SPEC-storefront.md) y [tasks/plan-storefront.md](tasks/plan-storefront.md): la fase F2, sus pantallas, el contrato con el backend (C1–C7) y los slices (a)–(g)
- [SPEC-discovery.md](SPEC-discovery.md) y [tasks/plan-discovery.md](tasks/plan-discovery.md): la fase F4, descubrimiento y compartir (listas por ciudad, cerca de mí, un pin en los locales, vistas previas y compartir), su contrato con ticketmesh B14 (C12–C15) y sus slices.
- [SPEC-referrals.md](SPEC-referrals.md) y [tasks/plan-referrals.md](tasks/plan-referrals.md): la fase F5, enlaces de referido con descuento, su contrato con ticketmesh B15 (C16–C19) y sus slices.
- [SPEC-studio.md](SPEC-studio.md) y [tasks/plan-studio.md](tasks/plan-studio.md): la fase F3, el Estudio, su contrato con ticketmesh B11 y B12 (C8–C11) y los slices (a)–(e)
- [tasks/plan-desktop.md](tasks/plan-desktop.md): la pasada de desktop, antes de F6: sus decisiones (la grilla, el shell, el sidebar del Studio, el movimiento y su presupuesto) y los slices (a)–(c)
- [SPEC-admin.md](SPEC-admin.md) y [tasks/plan-admin.md](tasks/plan-admin.md): la fase F6, la consola de admin (negocios, despublicar, cancelar con reembolsos, el log de auditoría, reportes), su contrato con ticketmesh B13 y B16 (C20–C26) y sus slices
- [SPEC-payments.md](SPEC-payments.md) y [tasks/plan-payments.md](tasks/plan-payments.md): la fase F7, pagos reales en modo de prueba, en la página del proveedor, con ticketmesh B17 (C27–C28)
- [contracts/http](contracts/http): el contrato HTTP y WebSocket que TicketStudio lee de ticketmesh, en JSON Schema con un ejemplo cada uno. Se exportan desde los esquemas zod con `npm run contracts:export`; un test falla si se desincronizan, y el mock se valida contra ellos.
- [docs/architecture.md](docs/architecture.md): vistas C4 (contenedores, el BFF, el checkout, el mapa en vivo) y las reglas de caché del edge
- [docs/observability.md de ticketmesh](https://github.com/listerineh/ticketmesh/blob/main/docs/observability.md): seguir una petición de esta app por el backend: el `X-Trace-Id` del gateway, la traza en Jaeger, los dashboards de Grafana
- [docs/verified-facts.md](docs/verified-facts.md): cada número medido (tamaño del bundle, LCP, INP, latencia de la reserva) y los bugs que encontró cada checkpoint

## Licencia

MIT
