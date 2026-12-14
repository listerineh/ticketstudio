/**
 * The map behind the pin picker (F4 slice b, decision 1): Leaflet and its stylesheet, imported
 * only when the location field's map opens, so they are their own chunk and never part of the
 * venue editor's first load (tests/bundle.e2e.ts checks it). The pin is a div icon drawn with
 * the design tokens: no marker images to fetch. Leaflet's own keyboard handling is off; the
 * picker moves the pin with the arrow keys itself and says where it went.
 */
import 'leaflet/dist/leaflet.css';
// Leaflet 1.9's ESM build: its package.json points only at the UMD one (leaflet-esm.d.ts).
import {
	divIcon,
	map as leafletMap,
	marker as leafletMarker,
	tileLayer,
	type Marker
} from 'leaflet/dist/leaflet-src.esm.js';
import type { Coordinates } from '#lib/api/schemas.js';

export interface PinMap {
	/** Shows the pin there, or removes it; the view follows a pin that left it. */
	setPin(pin: Coordinates | null): void;
	/** The middle of the view, where Enter drops the pin. */
	center(): Coordinates;
	destroy(): void;
}

export interface PinMapOptions {
	pin: Coordinates | null;
	/** A tile URL template, or null for no tiles (tests). */
	tiles: string | null;
	/** The tiles' attribution, as HTML Leaflet shows in its corner. */
	attribution: string;
	/** The pin's accessible name. */
	pinLabel: string;
	/** Called when the pin is dropped by a click or a tap, or dragged. */
	onPick(pin: Coordinates): void;
}

/** Ecuador, whole, when there is no pin yet: where the first venues are. */
const START = { center: { lat: -1.5, lng: -78.5 }, zoom: 6 } as const;
const PINNED_ZOOM = 16;

const icon = (label: string) =>
	divIcon({
		className: '',
		// A poster-ink drop: a square turned 45°, its point on the spot.
		html: `<span role="img" aria-label="${label.replace(/"/g, '&quot;')}" class="block size-5 -translate-y-1/2 rotate-45 rounded-tl-full rounded-tr-full rounded-bl-full border-2 border-text bg-live"></span>`,
		iconSize: [20, 20],
		iconAnchor: [10, 20]
	});

export function mountMap(element: HTMLElement, options: PinMapOptions): PinMap {
	const view = leafletMap(element, {
		keyboard: false,
		attributionControl: true,
		zoomControl: true
	}).setView(options.pin ?? START.center, options.pin ? PINNED_ZOOM : START.zoom);
	view.attributionControl.setPrefix(false);
	if (options.tiles)
		tileLayer(options.tiles, { maxZoom: 19, attribution: options.attribution }).addTo(view);

	let pin: Marker | null = null;
	const place = (at: Coordinates) => {
		if (!pin) {
			pin = leafletMarker(at, {
				icon: icon(options.pinLabel),
				draggable: true,
				keyboard: false,
				autoPan: true
			}).addTo(view);
			pin.on('dragend', () => {
				const { lat, lng } = pin!.getLatLng();
				options.onPick({ lat, lng });
			});
		} else pin.setLatLng(at);
		if (!view.getBounds().pad(-0.1).contains(at)) view.panTo(at);
	};
	if (options.pin) place(options.pin);
	view.on('click', (e) => options.onPick({ lat: e.latlng.lat, lng: e.latlng.lng }));

	return {
		setPin(at) {
			if (at) place(at);
			else if (pin) {
				pin.remove();
				pin = null;
			}
		},
		center() {
			const { lat, lng } = view.getCenter();
			return { lat, lng };
		},
		destroy() {
			view.remove();
		}
	};
}
