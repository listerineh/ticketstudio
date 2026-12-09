/**
 * The event the e2e suite buys from. The mock serves `sample-band-live`; against ticketmesh
 * (E2E_GATEWAY=real) tests/global-setup.ts creates a copy with a slug of its own per run and
 * passes it in E2E_EVENT_SLUG, because paid seats stay sold and a shared event runs out.
 */
export const EVENT_SLUG = process.env.E2E_EVENT_SLUG ?? 'sample-band-live';
export const EVENT = `/events/${EVENT_SLUG}`;
