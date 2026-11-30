# TicketStudio

**Powered by [ticketmesh](https://github.com/listerineh/ticketmesh).** [Read in English](README.md)

TicketStudio es el producto web sobre ticketmesh, un backend de venta de entradas para preventas masivas. Tiene dos áreas en una sola app de SvelteKit:

- **Boletería:** el comprador encuentra un evento, elige asientos en un mapa en vivo, los reserva con una cuenta regresiva, paga y ve llegar el resultado en tiempo real.
- **Estudio:** el organizador crea eventos y mapas de asientos, los publica y sigue sus ventas.

Es un proyecto de portafolio y de aprendizaje, construido fase por fase. Solo se afirman cifras medidas: ver [docs/verified-facts.md](docs/verified-facts.md).

> **Estado:** fase 1 (design system y plataforma), tarea 2 de 9. Las pantallas del producto todavía no existen. El plan está en [tasks/plan.md](tasks/plan.md).

## Cómo encaja

```mermaid
flowchart LR
    browser([navegador]) -->|HTML, form actions| kit[TicketStudio<br/><sub>SvelteKit · su servidor es el BFF</sub>]
    kit -->|token de la cookie de sesión| gw[gateway de ticketmesh]
    browser -.->|WebSocket, ticket de un solo uso| gw
    gw --> services[auth · catalog · inventory · orders · notifier]
```

El navegador nunca tiene un token.

- **Sesión:** el servidor de SvelteKit cambia las credenciales con el auth de ticketmesh, guarda el JWT en una cookie httpOnly y llama al gateway en nombre del usuario. Por eso funciona como un backend del frontend (BFF).
- **Notificaciones en vivo:** solo el WebSocket va directo del navegador al gateway. Se abre con un ticket de un solo uso, válido 30 segundos, que emite el servidor.

## Stack

| Aspecto     | Elección                                                           |
| ----------- | ------------------------------------------------------------------ |
| Framework   | SvelteKit 3 (runes de Svelte 5), TypeScript estricto, Node 24      |
| Estilos     | Tailwind CSS 4, tokens de diseño como variables CSS                |
| Componentes | Design system propio sobre las primitivas headless de Bits UI      |
| i18n        | Paraglide, inglés y español; la URL lleva el idioma (`/`, `/es/…`) |
| Tests       | Vitest (node y modo navegador), Playwright                         |
| Hosting     | Vercel (adapter-vercel)                                            |

Las dependencias se instalan con un corte de 14 días (`npm install --before=…`) y el lockfile las fija, así una versión recién publicada nunca entra al build. Las razones de cada elección están en [SPEC.md](SPEC.md).

## Para empezar

```bash
nvm use                               # Node 24, desde .nvmrc
npm ci
git config core.hooksPath .githooks   # rechaza mensajes de commit que no sean convencionales
npm run dev                           # http://localhost:5173
```

La app habla con el gateway de ticketmesh (`make up` en el repo de ticketmesh lo sirve en `http://localhost:8080`). Hasta que lleguen las tareas de plataforma, la home no necesita nada corriendo.

| Comando                      | Qué hace                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| `npm run dev`                | Servidor de desarrollo                                                               |
| `npm run check`              | Compila los mensajes, luego svelte-check y TypeScript                                |
| `npm run lint`               | Prettier y ESLint                                                                    |
| `npm run test:unit -- --run` | Vitest: tests unitarios (node) y de componentes (navegador)                          |
| `npm run test:e2e`           | Playwright contra el build de producción (`npx playwright install chromium` una vez) |
| `npm run build`              | Build de producción para Vercel                                                      |

## Roadmap

| Fase | Módulo          | Qué entrega                                                                                                     | Estado        |
| ---- | --------------- | --------------------------------------------------------------------------------------------------------------- | ------------- |
| 1    | `design-system` | Tokens, temas claro y oscuro, componentes accesibles sobre Bits UI, Storybook                                   | 🚧 en curso   |
| 1    | `platform`      | Shell de la app, sesión BFF (registro, login, logout), cliente tipado del gateway, guards, headers de seguridad | 🚧 en curso   |
| 2    | `storefront`    | Eventos, mapa de asientos, reservas con cuenta regresiva, checkout, estado de la orden en vivo, mis órdenes     | 🗓 planificada |
| 3    | `studio`        | Editor de eventos y mapas de asientos, publicación; ventas y ocupación cuando ticketmesh las sirva              | 🗓 planificada |

El trabajo de backend del que depende el frontend está en el plan de ticketmesh:

- lecturas para el comprador y el organizador;
- el rol de organizador;
- push de asientos;
- una pasarela de pagos real (fase 11);
- reportería (fase 12) y analítica (fase 13).

## Documentación

- [SPEC.md](SPEC.md): objetivo, stack, mapa de módulos, contrato con el backend y sus huecos, principios de diseño, estrategia de tests
- [tasks/plan.md](tasks/plan.md): el plan de la fase 1, tarea por tarea, con criterios de aceptación
- [docs/verified-facts.md](docs/verified-facts.md): solo resultados medidos

## Licencia

MIT
