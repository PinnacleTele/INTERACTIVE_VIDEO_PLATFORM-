import type { Overlay, Resource } from '../api/types';
import { overlayFromPreset, PRESET_MAP } from '../interactive/overlayPresets';

export const PRESET_MIME = 'application/x-ivp-preset';
export const RESOURCE_MIME = 'application/x-ivp-resource';

/** The overlay type a library resource becomes, and the attribute its address goes into. */
const RESOURCE_TO_OVERLAY: Record<string, [string, string]> = {
  image: ['image', 'src'], video: ['video', 'src'], audio: ['audio', 'src'], pdf: ['pdf', 'src'],
  youtube: ['youtube', 'url'], vimeo: ['vimeo', 'url'], embed: ['embed', 'url'], webpage: ['webpage', 'url'],
  wikipedia: ['wikipedia', 'title'], location: ['location', 'label'],
};

export const resourceOverlayType = (r: Pick<Resource, 'type'>) => RESOURCE_TO_OVERLAY[r.type]?.[0] ?? 'webpage';

export function overlayFromResource(r: Resource, at: number, duration: number, z: number, center?: { x: number; y: number }): Overlay {
  const [type, key] = RESOURCE_TO_OVERLAY[r.type] ?? ['webpage', 'url'];
  const o = overlayFromPreset(PRESET_MAP[type] ?? PRESET_MAP.webpage, at, duration, z, center);
  let value: unknown = r.url;
  if (type === 'wikipedia' && r.url) value = decodeURIComponent(r.url.split('/wiki/')[1] ?? r.name).replace(/_/g, ' ');
  if (type === 'location') {
    const a = r.attributes as { lat?: number; lon?: number; zoom?: number };
    o.attributes = { ...o.attributes, label: r.name, ...(a?.lat ? { lat: a.lat, lon: a.lon, zoom: a.zoom ?? 13 } : {}) };
  } else o.attributes = { ...o.attributes, [key]: value };
  if (type === 'image' && r.name) o.attributes.alt = r.name;
  o.name = r.name || o.name;
  return o;
}

/** What a drop onto the video stage adds, or null when the drop is not ours. */
export function overlayFromDrop(dt: DataTransfer, at: number, duration: number, z: number, center: { x: number; y: number }): Overlay | null {
  const presetId = dt.getData(PRESET_MIME);
  if (presetId && PRESET_MAP[presetId]) return overlayFromPreset(PRESET_MAP[presetId], at, duration, z, center);
  const res = dt.getData(RESOURCE_MIME);
  if (res) {
    try { return overlayFromResource(JSON.parse(res) as Resource, at, duration, z, center); } catch { return null; }
  }
  return null;
}
