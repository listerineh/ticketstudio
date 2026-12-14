// Leaflet 1.9 ships an ES module build beside its UMD one, but its package.json names only the
// UMD one. The picker imports the ES module directly; its types are @types/leaflet's.
declare module 'leaflet/dist/leaflet-src.esm.js' {
	export * from 'leaflet';
}
