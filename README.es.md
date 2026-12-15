# TicketStudio

**Powered by [ticketmesh](https://github.com/listerineh/ticketmesh).** [Read in English](README.md)

TicketStudio es el producto web sobre ticketmesh, un backend de venta de entradas que nunca vende un asiento dos veces, para eventos pequeños y medianos. Su meta es ser la forma más rápida de crear un evento y de comprar una entrada. Una sola app de SvelteKit tiene tres áreas:

- **Boletería:** el comprador encuentra eventos cerca, elige asientos o entradas de pie, los reserva con una cuenta regresiva, paga y ve llegar el resultado en tiempo real.
- **Estudio:** el negocio crea eventos y distribuciones de venue con bloques (secciones con asientos y zonas de pie), publica, comparte, reparte links de referidos y sigue sus ventas.
- **Admin:** los operadores crean cuentas de negocio, controlan eventos (volver a borrador, cancelar con reembolsos) y ven ingresos y reportes.

Es un proyecto de portafolio y de aprendizaje, construido fase por fase. Solo se afirman cifras medidas: ver [docs/verified-facts.md](docs/verified-facts.md).

> **Estado:** empezó la fase F4, descubrimiento y compartir: su slice (a), listas por ciudad, está construido y medido (2026-12-14). La página de inicio lista lo que está a la venta en una ciudad, lo más próximo primero, y nunca un evento que empezó hace más de 3 horas; la ciudad sale del enlace, de la última elección del comprador o de la ciudad de su IP, y un selector de ciudad la cambia con o sin JavaScript. Su LCP es 0.8 s (presupuesto 1.5 s), y ticketmesh responde sus lecturas con un p95 bajo 6 ms a 200 por segundo. El slice (b), un pin en locales y eventos, está construido y pasó en los dos stacks (2026-12-14): un negocio pone el pin de un local escribiendo sus coordenadas (sin JavaScript), en un mapa (Leaflet, que carga solo al abrirlo y se usa con teclado), con "Usar mi ubicación" o buscando una dirección (Nominatim de OpenStreetMap, a través del BFF, una llamada por segundo); un evento copia el pin con la distribución del local. El editor de locales carga 74.0 KB de JavaScript (presupuesto 90), y el mapa 40.8 KB más al abrirlo. El slice (c), cerca de mí, está construido y pasó en los dos stacks (2026-12-14): un toque pide al navegador su posición, que sale de la página redondeada a cerca de 1 km (`/?near=-0.21,-78.49`), así que cada celda se guarda en el edge; la lista viene de lo más cercano a lo más lejano con la distancia en cada tarjeta ("A unos 3,2 km"), se amplía a 100 km cuando no hay nada a 25 y luego ofrece las ciudades más cercanas; una posición rechazada o que no llega deja la lista por ciudad y dice por qué. La página de inicio carga 57.6 KB de JavaScript (presupuesto 60), y ticketmesh responde una lectura por cercanía con un p95 de 4.6 ms ([hechos verificados](docs/verified-facts.md)). Lo siguiente: compartir.
>
> Antes, la fase F2, la boletería, está terminada (checkpoint F2, 2026-12-09): cada historia pasa contra el mock y contra ticketmesh dentro de sus presupuestos (LCP de la página del evento 0.8 s), con axe en 0 en los dos idiomas. La fase F3, el Estudio, tiene sus cinco slices hechos: un negocio publica un evento desde la revisión del asistente, comparte su enlace desde la página del evento en el Estudio, edita después su nombre, fecha y descripción, y el evento se vende en la boletería. El recorrido de 3 minutos con script (un negocio nuevo publica un evento de dos bloques y luego un comprador paga un asiento) pasa contra el mock y contra ticketmesh; sus tiempos están en verified-facts. La fase F3 se cerró con su checkpoint el 2026-12-11: una sesión ya sobrevive a una respuesta de refresh perdida en cualquier instancia (ADR 0011 de ticketmesh), y están medidos el refresh y la lista de eventos del Estudio (p95 bajo 20 ms con 50 negocios) y el paso de precios del asistente (INP de 32 ms con 2.000 asientos). Los dos repos prueban el mismo contrato HTTP.
>
> Un miembro de un negocio ya puede:
>
> - entrar al Estudio y seguir con la sesión abierta mientras trabaja (la sesión se renueva sola con los refresh tokens de ticketmesh);
> - ver los eventos del negocio, borradores incluidos, del más nuevo al más viejo, con las entradas que le quedan a cada uno;
> - guardar una biblioteca de recintos, con diseños hechos en un editor de bloques (secciones con asientos, con filas, pasillos y asientos que faltan, y zonas de pie) que los muestra tal como los verá un comprador;
> - crear un evento en un asistente de cinco pasos (datos, lugar y plano, precios, límite de compra, revisión), copiando al evento el plano de un recinto o armándolo ahí; cada paso funciona también sin JavaScript;
> - dejar un borrador y retomarlo en cualquier dispositivo: con JavaScript cada paso se guarda solo tras una pausa, y el borrador se abre en su primer paso sin terminar.
>
> Dos personas que editan el mismo recinto o borrador nunca se pisan: a la segunda se le avisa que cambió en otro lado. Un comprador ya puede:
>
> - ver eventos y abrir una sección;
> - elegir asientos y lugares de pie en varias secciones, y ver en el mapa las reservas de otros compradores en el momento en que ocurren;
> - reservar lo elegido de una vez, con cuenta regresiva;
> - pagar con una tarjeta de prueba y ver la orden resolverse en vivo;
> - encontrar sus órdenes en Mis entradas;
> - ver lo que está a la venta en su ciudad, o en todas, y cambiar de ciudad con o sin JavaScript.
>
> Los planes están en [tasks/plan-storefront.md](tasks/plan-storefront.md) , [tasks/plan-studio.md](tasks/plan-studio.md) y [tasks/plan-discovery.md](tasks/plan-discovery.md); los resultados medidos, en [docs/verified-facts.md](docs/verified-facts.md).

## Cómo encaja

```mermaid
flowchart LR
    browser([navegador]) -->|HTML, form actions| kit[TicketStudio<br/><sub>SvelteKit · su servidor es el BFF</sub>]
    kit -->|token de la cookie de sesión| gw[gateway de ticketmesh]
    browser -.->|WebSocket: una orden con ticket de un solo uso,<br/>el canal público de un evento| gw
    gw --> services[auth · catalog · inventory · orders · notifier]
    kit -.->|búsqueda de direcciones, solo el Studio| osm[OpenStreetMap]
    browser -.->|teselas del mapa, solo páginas de locales| osm
```

El navegador nunca tiene un token. [docs/architecture.md](docs/architecture.md) dibuja TicketStudio en C4: sus contenedores y lo que el edge puede cachear, los componentes del BFF, y el checkout y el mapa de asientos en vivo paso a paso. Las vistas también están exportadas como SVG y PNG en [docs/c4](docs/c4).

- **Sesión:** el servidor de SvelteKit cambia las credenciales con el auth de ticketmesh, guarda el JWT en una cookie httpOnly y llama al gateway en nombre del usuario. Por eso funciona como un backend del frontend (BFF). Renueva el token de acceso con el de refresco antes de que caduque, gasta cada token de refresco una sola vez aunque lleguen peticiones juntas, y se recupera cuando el navegador pierde la respuesta de una renovación (ver [la sesión](docs/architecture.md)).
- **Notificaciones en vivo:** solo los WebSockets van directo del navegador al gateway. El estado de una orden se abre con un ticket de un solo uso, válido 30 segundos, que emite el servidor. El mapa de asientos de un evento abre el canal público del evento, sin ticket: cada retención, liberación o venta aparece al instante en todos los mapas abiertos. Mientras ese canal no está disponible, el mapa lee la disponibilidad cada 5 s.
- **Mapas:** el pin de un local se elige en OpenStreetMap. El mapa (Leaflet) carga solo cuando un negocio lo abre, y solo las páginas de locales permiten sus teselas en la CSP. La búsqueda de direcciones pasa por el BFF hacia Nominatim, como pide su política de uso: una llamada por segundo, respuestas en caché un día, y solo cuando se pide. Los e2e nunca llaman a OpenStreetMap; responde el mock.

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

La app habla con el gateway de ticketmesh (`make up` en el repo de ticketmesh lo sirve en `http://localhost:8080`). Sin él, `MOCK_GATEWAY=1 npm run dev` sirve la misma API con mocks en el proceso (MSW), incluido un WebSocket de notificaciones simulado en el puerto 4175; `npm run seed:sample` crea los eventos de muestra en un gateway real, y `npm run seed:business` crea ahí un negocio y su primer miembro (con el endpoint de admin) e imprime el login del miembro, la entrada al Estudio; en el mock, `organizer@sample.test` ya es miembro del negocio de muestra, y el negocio ya tiene un recinto, "Sample theatre". `E2E_GATEWAY=real npx playwright test` corre los e2e contra ticketmesh; no necesita seed ni volúmenes nuevos, porque cada corrida crea y publica su propia copia del evento de muestra, y un negocio propio (`tests/global-setup.ts`).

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

| Fase | Qué entrega                                                                                                 | Fase de ticketmesh                 | Estado                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1   | Design system (✅ tokens, componentes, Storybook) y plataforma (shell, sesión, cliente del gateway, guards) | auth actual                        | ✅ hecha                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| F2   | Boletería: página del evento, asientos y zonas de pie, reserva, checkout, estado en vivo, mis órdenes       | B12 venues e inventario mixto      | ✅ hecha                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| F3   | Estudio: asistente de eventos, editor de venues por bloques, precios y límites de compra, publicación       | B11 roles · B12                    | ✅ terminada (checkpoint F3, 2026-12-11): slice (a) lista (cuentas de negocio, sesiones que se renuevan, la puerta del Estudio); slice (b) lista (el Estudio lista los eventos de mi negocio); slice (c) lista (la biblioteca de recintos y su editor de bloques); slice (d) lista (el asistente de eventos, borradores que se guardan solos y se retoman); slice (e) lista (publicar, la página del evento en el Estudio con su enlace y sus datos, el recorrido de 3 minutos) |
| F4   | Descubrimiento y compartir: por ciudad y cerca de mí, páginas públicas con previsualización en redes        | B14 descubrimiento                 | 🚧 en curso: slices (a) listas por ciudad (LCP 0.8 s), (b) un pin en locales y eventos y (c) cerca de mí hechos; sigue (d) compartir                                                                                                                                                                                                                                                                                                                                            |
| F5   | Links de referidos con descuento                                                                            | B15 referidos                      | 🗓 planificada                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| F6   | Admin: cuentas de negocio, volver a borrador y cancelar, ingresos y reportes                                | B13 ciclo de vida · B16 reportería | 🗓 planificada                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| F7   | Pagos reales: paso de pago alojado                                                                          | B17 pasarela de pagos              | 🗓 planificada                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| F8   | Entregar una entrada: un comprador pasa una entrada pagada a otra cuenta                                    | B19 entradas y transferencia       | 🗓 planificada                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Documentación

- [SPEC.md](SPEC.md): objetivo, stack, mapa de módulos, contrato con el backend y sus huecos, principios de diseño, estrategia de tests
- [tasks/plan.md](tasks/plan.md): el plan de la fase 1, tarea por tarea, con criterios de aceptación
- [SPEC-storefront.md](SPEC-storefront.md) y [tasks/plan-storefront.md](tasks/plan-storefront.md): la fase F2, sus pantallas, el contrato con el backend (C1–C7) y los slices (a)–(g)
- [SPEC-discovery.md](SPEC-discovery.md) y [tasks/plan-discovery.md](tasks/plan-discovery.md): la fase F4, descubrimiento y compartir (listas por ciudad, cerca de mí, un pin en los locales, vistas previas y compartir), su contrato con ticketmesh B14 (C12–C15) y sus slices.
- [SPEC-studio.md](SPEC-studio.md) y [tasks/plan-studio.md](tasks/plan-studio.md): la fase F3, el Estudio, su contrato con ticketmesh B11 y B12 (C8–C11) y los slices (a)–(e)
- [contracts/http](contracts/http): el contrato HTTP y WebSocket que TicketStudio lee de ticketmesh, en JSON Schema con un ejemplo cada uno. Se exportan desde los esquemas zod con `npm run contracts:export`; un test falla si se desincronizan, y el mock se valida contra ellos.
- [docs/architecture.md](docs/architecture.md): vistas C4 (contenedores, el BFF, el checkout, el mapa en vivo) y las reglas de caché del edge
- [docs/observability.md de ticketmesh](https://github.com/listerineh/ticketmesh/blob/main/docs/observability.md): seguir una petición de esta app por el backend: el `X-Trace-Id` del gateway, la traza en Jaeger, los dashboards de Grafana
- [docs/verified-facts.md](docs/verified-facts.md): cada número medido (tamaño del bundle, LCP, INP, latencia de la reserva) y los bugs que encontró cada checkpoint

## Licencia

MIT
