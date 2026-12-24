/**
 * The payment provider's page in the mock (C27, F7 slice a): what a buyer sees after Pay, on its
 * own port, as the provider's is on its own site. ticketmesh's `psp-sandbox` serves the same page
 * with the same words, so one e2e drives both. No card is asked for: the buyer says how it goes.
 *
 * Approve sends the buyer back at once and the order settles a moment later, as the provider's
 * webhook does; `?payment=done` on the way back is a hint for the page, never a proof of payment.
 *
 * Two actions no button shows, for tests, as on `psp-sandbox` (F7 slice c): a payment whose refund
 * waits, and one whose refund fails. A failed one is made again through the provider's own API, as
 * the owner does from its dashboard: `GET /v1/checkout/sessions/{id}`, then `POST /v1/refunds`.
 */
import { createServer, type IncomingMessage } from 'node:http';
import { money } from '#lib/format.js';
import {
	approvePayment,
	paymentSession,
	refundAgain,
	refusePayment,
	setPaymentOrigin,
	type PaymentSession,
	type RefundCourse
} from './orders.js';

/** The form's actions that pay, and what becomes of their refund. */
const APPROVALS = new Map<string, RefundCourse | undefined>([
	['approve', undefined],
	['approve_refund_waits', 'waits'],
	['approve_refund_fails', 'fails']
]);

const WORDS = {
	en: {
		title: 'Sample payment',
		note: 'This page stands in for the payment provider. No real payment is made and no card is asked for.',
		total: 'Total',
		approve: 'Approve',
		refuse: 'Refuse',
		bank: 'Ask my bank',
		leave: 'Leave without paying',
		refused: 'The card was refused. Try again, or leave without paying.',
		bankTitle: 'Your bank asks you to confirm',
		confirm: 'Confirm the payment',
		closed: 'This payment is closed',
		closedNote: 'It was already paid, or its time ran out.',
		back: 'Back to my order'
	},
	es: {
		title: 'Pago de ejemplo',
		note: 'Esta página hace de proveedor de pagos. No se cobra nada ni se pide ninguna tarjeta.',
		total: 'Total',
		approve: 'Aprobar',
		refuse: 'Rechazar',
		bank: 'Preguntar a mi banco',
		leave: 'Salir sin pagar',
		refused: 'La tarjeta fue rechazada. Inténtalo de nuevo o sal sin pagar.',
		bankTitle: 'Tu banco te pide confirmar',
		confirm: 'Confirmar el pago',
		closed: 'Este pago está cerrado',
		closedNote: 'Ya se pagó o se le acabó el tiempo.',
		back: 'Volver a mi orden'
	}
} as const;

const STYLE = `
:root{color-scheme:light dark}
body{margin:0;font:1.125rem/1.5 system-ui,sans-serif;background:Canvas;color:CanvasText}
main{max-width:30rem;margin:0 auto;padding:2rem 1.25rem}
h1{font-size:2rem;line-height:1.2;margin:0 0 .5rem}
dl{display:grid;grid-template-columns:1fr auto;gap:.25rem 1rem;border-block:2px solid;padding-block:1rem;margin-block:1.5rem}
dd{margin:0;font-weight:700;text-align:end}
form{display:grid;gap:.75rem;margin-bottom:1.5rem}
button{font:inherit;font-weight:700;min-height:3rem;border:2px solid;background:Canvas;color:CanvasText;cursor:pointer}
button[value=approve]{background:CanvasText;color:Canvas}
:focus-visible{outline:3px solid Highlight;outline-offset:3px}
a{color:inherit}
[role=alert]{border:2px solid;padding:.75rem;font-weight:700}`;

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const button = (action: string, label: string) =>
	`<button name="action" value="${action}">${label}</button>`;

function html(s: PaymentSession, view: 'pay' | 'refused' | 'bank' | 'closed') {
	const t = WORDS[s.locale];
	const title = view === 'bank' ? t.bankTitle : view === 'closed' ? t.closed : t.title;
	const total = money(s.totalCents, s.currency, s.locale);
	const summary = `<p><strong>${escape(s.eventName)}</strong></p><dl><dt>${t.total}</dt><dd>${escape(total)}</dd></dl>`;
	const buttons =
		view === 'bank'
			? button('approve', t.confirm) + button('refuse', t.refuse)
			: button('approve', t.approve) + button('refuse', t.refuse) + button('bank', t.bank);
	const body =
		view === 'closed'
			? `<p>${t.closedNote}</p><p><a href="${escape(s.returnUrl)}">${t.back}</a></p>`
			: `${view === 'refused' ? `<p role="alert">${t.refused}</p>` : ''}${summary}<form method="post">${buttons}</form><p><a href="${escape(s.returnUrl)}">${t.leave}</a></p>`;
	return `<!doctype html><html lang="${s.locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><style>${STYLE}</style></head><body><main><h1>${title}</h1><p>${t.note}</p>${body}</main></body></html>`;
}

/** One field of a small form; anything longer than a few bytes is not one of ours. */
async function fieldOf(req: IncomingMessage, name: string): Promise<string | null> {
	let body = '';
	for await (const chunk of req) {
		body += String(chunk);
		if (body.length > 1000) return null;
	}
	return new URLSearchParams(body).get(name);
}

export interface PaymentPage {
	/** Where it listens (useful when started on port 0). */
	origin: string;
	close(): Promise<void>;
}

export function startPaymentPage(port: number): Promise<PaymentPage> {
	const server = createServer((req, res) => {
		void (async () => {
			const answer = (status: number, body: string) =>
				res
					.writeHead(status, {
						'content-type': 'text/html; charset=utf-8',
						'cache-control': 'no-store',
						'referrer-policy': 'no-referrer'
					})
					.end(body);
			const json = (status: number, body: object) =>
				res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
			const read = /^\/v1\/checkout\/sessions\/([0-9a-f-]{36})$/.exec(req.url ?? '')?.[1];
			if (read)
				return paymentSession(read)
					? json(200, { id: read, payment_intent: read })
					: json(404, { error: { code: 'resource_missing' } });
			if (req.method === 'POST' && req.url === '/v1/refunds')
				return refundAgain((await fieldOf(req, 'payment_intent')) ?? '')
					? json(200, { object: 'refund', status: 'succeeded' })
					: json(400, { error: { code: 'charge_already_refunded' } });
			const id = /^\/pay\/([0-9a-f-]{36})$/.exec(req.url ?? '')?.[1];
			const session = id ? paymentSession(id) : null;
			if (!id || !session) return answer(404, 'No such payment.');
			if (req.method !== 'POST')
				return session.open
					? answer(200, html(session, 'pay'))
					: answer(410, html(session, 'closed'));
			const action = (await fieldOf(req, 'action')) ?? '';
			if (!APPROVALS.has(action) && action !== 'refuse' && action !== 'bank')
				return answer(400, 'Unknown action.');
			if (!session.open) return answer(410, html(session, 'closed'));
			if (action === 'refuse') refusePayment(id);
			if (APPROVALS.has(action)) {
				if (!approvePayment(id, APPROVALS.get(action)))
					return answer(410, html({ ...session, open: false }, 'closed'));
				res.writeHead(303, { location: `${session.returnUrl}?payment=done` }).end();
				return;
			}
			answer(200, html(session, action === 'bank' ? 'bank' : 'refused'));
		})().catch(() => {
			if (!res.headersSent) res.writeHead(500);
			res.end();
		});
	});
	return new Promise((resolve, reject) => {
		server.once('error', reject);
		server.listen(port, () => {
			const address = server.address();
			const origin = `http://localhost:${typeof address === 'object' && address ? address.port : port}`;
			setPaymentOrigin(origin);
			resolve({
				origin,
				close: () =>
					new Promise((done) => {
						server.close(() => done());
						server.closeAllConnections();
					})
			});
		});
	});
}
