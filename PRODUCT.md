# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Buyers.** People looking for something to do nearby, most often on their phone: a small concert, a fair, a theatre night. They browse what is close and interesting, fall for an event, pick seats or a standing ticket, pay, and need to know the outcome without refreshing.
- **Businesses.** Venues, promoters and organizers of small and medium events. They create events and their venue layouts, put them on sale, share them on social media, hand out referral links, and follow their sales. A business account is created by an admin.
- **Admins.** The platform's operators. They create business accounts, watch for problems, see revenue and reports, and enforce the rules: unpublishing an event back to draft, or cancelling it when regulation requires.

## Product Purpose

TicketStudio is the web product on top of ticketmesh, a ticketing backend built so that a seat is never sold twice. It lets people discover events near them and buy tickets, lets businesses create events and sell them, and lets admins keep the platform healthy. Success: the fastest path in the market from "I want to go" to a paid ticket, and from "I have an event" to an event on sale and shared, in English or Spanish.

## Positioning

**The fastest and most efficient platform to create events and buy tickets.** No bottlenecks and no slow screens: every page and interaction is built and measured against a speed budget, and the backend's guarantees (no overselling, holds with a visible time, live outcomes) make the speed trustworthy. Event experience comes first in the storefront: the show leads, and buying is the last band of the poster.

## Operating Context

- Scale: small and medium events (bars, theatres, fairs, small concerts), not 20,000-seat stadiums. Sales can still spike when an event opens.
- Venues can be fully seated, fully standing, or mixed: seated zones and standing zones in one event.
- Buyers are mobile-first; businesses and admins mostly work at a desk, but the business flows must work on a phone too. Mobile-first does not mean desktop-second: the desktop version of every page is designed and refined to the same standard as the phone's (owner, 2026-12-15).
- Latin America as the home scene (Ecuador and the region): example venues, cities and prices in USD; English and Spanish are both complete, and the URL carries the language.
- Backed by the ticketmesh gateway; the browser never holds a token (SvelteKit BFF). Everything runs locally end to end (ticketmesh in Compose, TicketStudio against it), so both grow and are tested together.

## Capabilities and Constraints

Business rules confirmed by the owner:

1. **Mixed venues.** A venue layout is built from blocks: seated sections (rows × seats, numbering, aisles, removed seats) and standing zones (a capacity). Each block has its price.
2. **Purchase limits per event.** A business sets a maximum of tickets per order, or "one per person". One per person means one purchase per buyer account, with a verified email.
3. **Three roles.** Buyer, business, admin. An admin creates business accounts.
4. **A friendly block editor** for layouts: add, edit and reorder blocks with a live preview, no free-hand drawing.
5. **Nearby events.** The buyer picks a city (suggested from an approximate location) and can share their location to sort by distance. A business places its venue with a pin on a map (OpenStreetMap; no paid geocoding).
6. **Referral links with discounts.** A business creates links with a code (per promoter, influencer or channel), each optionally carrying a discount for the buyer: a fixed amount or a percentage, with no cap (100% makes a free ticket). A price never goes below zero, and a free order skips payment. The business sees the visits and sales each link brought.
7. **Admin controls.** Create business accounts; unpublish an event back to draft; cancel an event with a reason (paid orders are refunded); see revenue, reports and problems.
8. **Sharing.** Every event has a public page with share previews (Open Graph) for social media.
9. **A venue library.** A venue and its layout are saved once and reused by later events ("I already built bar X"); each event keeps its own copy of the layout.

Today ticketmesh offers: registration and login, events with seat-map layouts, publishing, seat availability, holds, orders, simulated payments (`tok_ok`, `tok_declined`, `tok_flaky`), live notifications. Everything else above is backend work planned in ticketmesh's `docs/plan.md`; the frontend must not fake missing features as working.

## Brand Commitments

- Name: **TicketStudio**, shown with "Powered by ticketmesh". Logo: "el talón", a ticket stub made of the pink, yellow and green bands (src/lib/brand; one geometry for the mark, favicon and icons; `npm run brand:icons` regenerates static/). Domain: Vercel's free domain now; `ticketstudio.online` or similar later.
- An identity of its own: the chicha poster world chosen by the owner (fluorescent inks as bands, poster black and paper, Anton and Geist). Distinct from the author's portfolio (Lumen) and from ticketmesh.
- Bilingual voice, equally natural in English and Spanish.

## Evidence on Hand

- No real events, artists, photos, venues, businesses, customers or sales exist yet. Demonstration content may be authored but must be labelled as sample data; no invented partnerships, prices presented as real, testimonials or attendance claims.
- Measured engineering facts live in `docs/verified-facts.md` and in ticketmesh's verified facts (for example: 500 buyers on 100 seats produced exactly 100 holds; a hold's p99 was 3.59 ms at 200 holds per second).

## Product Principles

1. **Speed is the product.** Every screen has a budget, measured in CI; a feature that breaks the budget is not done.
2. The screen never lies: what looks available is available, and time and outcomes are always visible.
3. The show leads in the storefront; in the business and admin areas, the task leads.
4. Both languages are first-class; neither is a translation of the other.
5. Honest by construction: sample content is labelled, missing backend features are absent rather than faked.

## Accessibility & Inclusion

WCAG 2.2 AA. Seat maps and the layout editor are fully operable by keyboard and screen reader, and seat state is never conveyed by colour alone. Motion respects `prefers-reduced-motion`. Built for mid-range phones on 4G.
