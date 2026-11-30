# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Buyers (primary).** Someone on their phone in the minute a show goes on sale: impatient, sometimes on a weak connection, competing with thousands of others for the same seats. They browse what is on, fall for a show, pick seats, pay, and need to know the outcome without refreshing.
- **Organizers (later surface).** People at a desk who create events and seat maps, publish them, and follow their sales. Their studio is built after the box office.

## Product Purpose

TicketStudio is the web product on top of ticketmesh, a flash-sale ticketing backend. It lets people discover live events and buy seats for them, and lets organizers put events on sale. Success: a buyer goes from "I want to see this" to a paid seat in one calm path, even when a sale is crowded, in English or Spanish.

## Positioning

The experience of the event comes first. The box office sells the show itself — the artist, the night, the venue — and treats buying as the last step of that experience, not as a form. Under it, ticketmesh guarantees what the screen shows: a seat is never sold twice, a hold has a visible time, a taken seat is replaced in one step, and the payment outcome arrives live.

## Operating Context

- Mobile-first for buyers; the organizer studio is a desktop surface.
- Latin America as the home scene (Ecuador and the region): example venues, cities and prices in USD; English and Spanish are both complete, and the URL carries the language.
- Flash-sale conditions shape the flow: holds with a countdown, 409 conflicts when someone else takes a seat, payment outcomes delivered over a WebSocket.
- Backed by the ticketmesh gateway; the browser never holds a token (SvelteKit BFF).

## Capabilities and Constraints

- Today ticketmesh offers: registration and login, events with seat-map layouts, publishing, seat availability, holds, orders, simulated payments (`tok_ok`, `tok_declined`, `tok_flaky`), live notifications.
- Not yet in the backend: event imagery and artist data, a buyer's order list, organizer sales reads, real payments, refresh tokens. The frontend must not fake these as working features.
- Undecided: logo mark, domain, polling versus push for live seats, the fixture venue.

## Brand Commitments

- Name: **TicketStudio**, shown with "Powered by ticketmesh".
- An identity of its own, distinct from the author's portfolio (Lumen) and from ticketmesh. The owner approved a warm "stage light" accent over sober neutrals as the starting point.
- Bilingual voice, equally natural in English and Spanish.

## Evidence on Hand

- No real events, artists, photos, venues, customers or sales exist yet. Demonstration content may be authored but must be labelled as sample data; no invented partnerships, prices presented as real, testimonials or attendance claims.
- Measured engineering facts live in `docs/verified-facts.md` and in ticketmesh's verified facts (for example: 500 buyers on 100 seats produced exactly 100 holds).

## Product Principles

1. The show leads; the transaction follows and never interrupts the feeling of going to it.
2. The screen never lies: what looks available is available, and time and outcomes are always visible.
3. Calm under pressure: a crowded sale should feel orderly, never frantic.
4. Both languages are first-class; neither is a translation of the other.
5. Honest by construction: sample content is labelled, missing backend features are absent rather than faked.

## Accessibility & Inclusion

WCAG 2.2 AA. The seat map is fully operable by keyboard and screen reader, and seat state is never conveyed by colour alone. Motion respects `prefers-reduced-motion`. Built for mid-range phones on 4G.
