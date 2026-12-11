import type { ReactElement } from 'react';
import LinkIcon from '@mui/icons-material/Link';
import ArticleOutlinedIcon from '@mui/icons-material/ArticleOutlined';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import PlaceIcon from '@mui/icons-material/Place';
import StopIcon from '@mui/icons-material/Stop';
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';
import CircleIcon from '@mui/icons-material/Circle';
import ChatBubbleIcon from '@mui/icons-material/ChatBubble';
import CloudIcon from '@mui/icons-material/Cloud';
import ForwardIcon from '@mui/icons-material/Forward';
import EastIcon from '@mui/icons-material/East';
import ReplyIcon from '@mui/icons-material/Reply';
import FormatUnderlinedIcon from '@mui/icons-material/FormatUnderlined';
import PolylineOutlinedIcon from '@mui/icons-material/PolylineOutlined';
import NearMeIcon from '@mui/icons-material/NearMe';
import TagIcon from '@mui/icons-material/Tag';
import BarChartIcon from '@mui/icons-material/BarChart';
import ShowChartIcon from '@mui/icons-material/ShowChart';
import DonutLargeIcon from '@mui/icons-material/DonutLarge';
import DataUsageIcon from '@mui/icons-material/DataUsage';
import FormatQuoteIcon from '@mui/icons-material/FormatQuote';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import CodeIcon from '@mui/icons-material/Code';
import SmartButtonIcon from '@mui/icons-material/SmartButton';
import ContactMailIcon from '@mui/icons-material/ContactMail';
import ImageIcon from '@mui/icons-material/Image';
import MovieIcon from '@mui/icons-material/Movie';
import AudiotrackIcon from '@mui/icons-material/Audiotrack';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import YouTubeIcon from '@mui/icons-material/YouTube';
import OndemandVideoIcon from '@mui/icons-material/OndemandVideo';
import ExtensionIcon from '@mui/icons-material/Extension';
import WebIcon from '@mui/icons-material/Web';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import type { Keyframe, Overlay } from '../api/types';
import { TYPE_MAP } from './overlayTypes';
import { uid } from './utils';
import type { OverlayAnimation } from './animations';

/**
 * One tile of the "Custom Overlay" gallery: an overlay type plus the attributes, size and
 * behaviour a dropped overlay starts with (e.g. Speech Bubble is a text overlay in a shape).
 */
export interface OverlayPreset {
  id: string;
  type: string;
  label: string;
  icon: ReactElement;
  attributes?: Record<string, any>;
  /** width, height in % of the video */
  size?: [number, number];
  /** pause at start (missing: the type's default) */
  pause?: boolean;
  /** start with box motion (two keyframes) */
  motion?: boolean;
  /** open the outline drawing tool right after adding */
  draw?: boolean;
  description?: string;
}

const ACCENT = '#2196f3';
const DARK = '#1b1d22';
const LIGHT = '#ffffff';

/** A text in a shape: filled with the accent, text in white, unless `extra` says otherwise. */
const shape = (name: string, extra: Record<string, any> = {}, text = ''): Record<string, any> => ({
  shape: name, backgroundColor: ACCENT, textColor: LIGHT, padding: 3, fontSize: 5, align: 'center', borderWidth: 0, shadow: false,
  text: text ? `<p>${text}</p>` : '', ...extra,
});

/** Hotspot variants draw themselves in and erase themselves out. */
const hotspotVariant = (s: string, extra: Record<string, any> = {}) => ({
  color: ACCENT, borderWidth: 6, shape: s, borderRadius: 10, pulse: false, backgroundColor: '',
  animation: { in: { preset: 'draw' }, out: { preset: 'undraw' } } as OverlayAnimation, ...extra,
});

export const GALLERY: OverlayPreset[] = [
  { id: 'hotspot', type: 'hotspot', label: 'Hotspot / Link', icon: <LinkIcon />, size: [20, 30], attributes: { color: ACCENT, borderWidth: 5, shape: 'circle', borderRadius: 10 }, description: 'Clickable area that opens a link, jumps or branches. Pauses at its start.' },
  { id: 'text', type: 'text', label: 'Text', icon: <ArticleOutlinedIcon />, size: [30, 14], attributes: { text: '<p>Text</p>', shape: 'none', textColor: LIGHT, fontSize: 11, align: 'left', shadow: true }, description: 'Plain text on the video. Double-click it on the video to type.' },
  { id: 'quiz', type: 'quiz', label: 'Quiz', icon: <HelpOutlineIcon />, size: [44, 52], description: 'A question with answers. Pauses until answered.' },
  { id: 'location', type: 'location', label: 'Location', icon: <PlaceIcon />, size: [30, 34], attributes: { label: 'Amsterdam', lat: 52.3731, lon: 4.8922, zoom: 12 }, description: 'A map with a marker.' },
  { id: 'rectangle', type: 'text', label: 'Rectangle', icon: <StopIcon />, size: [20, 20], attributes: shape('rectangle') },
  { id: 'roundedRectangle', type: 'text', label: 'Rounded Rectangle', icon: <CheckBoxOutlineBlankIcon />, size: [20, 20], attributes: shape('rounded', { radius: 18 }) },
  { id: 'circle', type: 'text', label: 'Circle', icon: <CircleIcon />, size: [12, 21.33], attributes: shape('circle') },
  { id: 'speechBubble', type: 'text', label: 'Speech Bubble', icon: <ChatBubbleIcon />, size: [26, 20], attributes: shape('speechBubble', { direction: 'downLeft', radius: 20, backgroundColor: LIGHT, textColor: DARK, shadow: true }, 'Hello!') },
  { id: 'cloud', type: 'text', label: 'Cloud', icon: <CloudIcon />, size: [28, 28], attributes: shape('cloud', { direction: 'downLeft', backgroundColor: LIGHT, textColor: DARK, shadow: true }, 'Hmm…') },
  { id: 'blockArrow', type: 'text', label: 'Block Arrow', icon: <ForwardIcon />, size: [24, 16], attributes: shape('arrow', { direction: 'right' }, 'Next') },
  { id: 'arrow', type: 'hotspot', label: 'Arrow', icon: <EastIcon />, size: [22, 10], pause: false, attributes: hotspotVariant('arrow', { direction: 'right', curve: 'straight' }) },
  { id: 'curvedArrow', type: 'hotspot', label: 'Curved Arrow', icon: <ReplyIcon sx={{ transform: 'scaleX(-1)' }} />, size: [22, 18], pause: false, attributes: hotspotVariant('arrow', { direction: 'right', curve: 'curved' }) },
  { id: 'underline', type: 'hotspot', label: 'Underline', icon: <FormatUnderlinedIcon />, size: [24, 6], pause: false, attributes: hotspotVariant('underline') },
  {
    id: 'freeform', type: 'hotspot', label: 'Freeform Hotspot', icon: <PolylineOutlinedIcon />, size: [20, 30], pause: false, draw: true,
    attributes: hotspotVariant('freeform', { borderWidth: 4, points: [{ x: 50, y: 4 }, { x: 96, y: 36 }, { x: 80, y: 94 }, { x: 20, y: 94 }, { x: 4, y: 36 }] }),
  },
  { id: 'cursor', type: 'cursor', label: 'Cursor', icon: <NearMeIcon sx={{ transform: 'scaleX(-1)' }} />, size: [4, 8], motion: true, attributes: { style: 'arrow', color: LIGHT, outlineColor: '#111111', clicks: [] }, description: 'A pointer that moves with keyframes; add click times for ripples.' },
  { id: 'counter', type: 'counter', label: 'Counter', icon: <TagIcon />, size: [24, 16], attributes: { from: 0, to: 1250, decimals: 0, prefix: '', suffix: '', duration: 1500, ease: 'power2Out', style: 'count', color: LIGHT, weight: 700, align: 'center', fontSize: 11 } },
  { id: 'barChart', type: 'chart', label: 'Bar Chart', icon: <BarChartIcon />, size: [36, 36], attributes: { chartType: 'bar', data: '2022: 40\n2023: 65\n2024: 90', unit: '', color: '#4cc3ff', highlight: -1, showValues: true, duration: 1500, textColor: LIGHT, title: '', backgroundColor: '' } },
  { id: 'lineChart', type: 'chart', label: 'Line Chart', icon: <ShowChartIcon />, size: [40, 32], attributes: { chartType: 'line', data: 'Jan: 12\nFeb: 19\nMar: 15\nApr: 28\nMay: 33', unit: '', color: '#4cc3ff', highlight: -1, showValues: true, duration: 1800, textColor: LIGHT, title: '', backgroundColor: '' } },
  { id: 'donutChart', type: 'chart', label: 'Donut Chart', icon: <DonutLargeIcon />, size: [30, 36], attributes: { chartType: 'donut', data: 'A: 55\nB: 30\nC: 15', unit: '%', color: '#4cc3ff', highlight: -1, showValues: true, duration: 1500, textColor: LIGHT, title: '', backgroundColor: '' } },
  { id: 'progressRing', type: 'chart', label: 'Progress Ring', icon: <DataUsageIcon />, size: [20, 34], attributes: { chartType: 'progress', data: '72', max: 100, unit: '%', color: '#4cc3ff', highlight: -1, showValues: true, duration: 1500, textColor: LIGHT, title: '', backgroundColor: '' } },
  {
    id: 'quote', type: 'text', label: 'Quote', icon: <FormatQuoteIcon />, size: [40, 30],
    attributes: { ...shape('rounded', { backgroundColor: LIGHT, textColor: DARK, padding: 5, radius: 6, align: 'left', fontSize: 6.5 }), text: '<p>“Every video can start a conversation.”</p><p><span style="font-size: 0.6em">— Your Name</span></p>', animation: { in: { preset: 'fadeIn', duration: 600 }, out: { preset: 'fadeOut' } } },
  },
  {
    id: 'notification', type: 'text', label: 'Notification', icon: <NotificationsNoneIcon />, size: [34, 18],
    attributes: { ...shape('rounded', { backgroundColor: LIGHT, textColor: DARK, titleColor: ACCENT, padding: 4, radius: 16, shadow: true, align: 'left', fontSize: 4.5 }), title: 'New message', text: '<p>Something just happened.</p>', animation: { in: { preset: 'slideFromTop', duration: 600, ease: 'springQuick' }, out: { preset: 'slideToTop' } } },
  },
  { id: 'html', type: 'html', label: 'Custom HTML', icon: <CodeIcon />, size: [30, 30] },
];

/** Types that are not in FrameTrail's gallery (FrameTrail adds them from resources) but are useful as tiles. */
export const MORE: OverlayPreset[] = [
  { id: 'button', type: 'button', label: 'Button / CTA', icon: <SmartButtonIcon /> },
  { id: 'form', type: 'form', label: 'Lead form', icon: <ContactMailIcon /> },
  { id: 'image', type: 'image', label: 'Image', icon: <ImageIcon /> },
  { id: 'video', type: 'video', label: 'Video clip', icon: <MovieIcon /> },
  { id: 'audio', type: 'audio', label: 'Audio', icon: <AudiotrackIcon /> },
  { id: 'pdf', type: 'pdf', label: 'PDF', icon: <PictureAsPdfIcon /> },
  { id: 'youtube', type: 'youtube', label: 'Link / YouTube', icon: <YouTubeIcon />, size: [30, 14], description: 'A clickable link to any website or YouTube video; it opens in a new tab.' },
  { id: 'vimeo', type: 'vimeo', label: 'Vimeo', icon: <OndemandVideoIcon /> },
  { id: 'embed', type: 'embed', label: 'Embed', icon: <ExtensionIcon /> },
  { id: 'webpage', type: 'webpage', label: 'Web page', icon: <WebIcon /> },
  { id: 'wikipedia', type: 'wikipedia', label: 'Wikipedia', icon: <MenuBookIcon /> },
];

/** "Engage & shop" tiles: one per engagement type, using the type's own defaults. */
export const ENGAGE_IDS = ['wheel', 'scratch', 'coupon', 'countdown', 'carousel', 'variants', 'poll', 'rating', 'beforeAfter', 'contact', 'calendar', 'zoom'];
MORE.push(...ENGAGE_IDS.map((id) => ({ id, type: id, label: TYPE_MAP[id].label, icon: TYPE_MAP[id].icon, description: TYPE_MAP[id].description })));

export const PRESET_MAP: Record<string, OverlayPreset> = Object.fromEntries([...GALLERY, ...MORE].map((p) => [p.id, p]));

/**
 * Build an overlay from a gallery tile. `at` is the playhead; `center` (in % of the video) places it
 * where it was dropped, otherwise in the middle.
 */
export function overlayFromPreset(p: OverlayPreset, at: number, duration: number, zIndex: number, center?: { x: number; y: number }): Overlay {
  const def = TYPE_MAP[p.type];
  const [w, h] = p.size ?? [def.size.width, def.size.height];
  const len = Math.max(1, Math.min(5, Math.max(0, duration - at)));
  const start = Math.round(at * 10) / 10, end = Math.round((at + len) * 10) / 10;
  const cx = center?.x ?? 50, cy = center?.y ?? 50;
  const x = Math.min(100 - w, Math.max(0, cx - w / 2)), y = Math.min(100 - h, Math.max(0, cy - h / 2));
  const attributes = { ...JSON.parse(JSON.stringify(def.defaults)), ...JSON.parse(JSON.stringify(p.attributes ?? {})) };
  let keyframes: Keyframe[] = [];
  if (p.motion) {
    // Start moving: from here to a bit right and down, easing in and out.
    keyframes = [
      { time: start, x, y, width: w, height: h, rotation: 0, ease: 'easeInOut' },
      { time: end, x: Math.min(100 - w, x + 20), y: Math.min(100 - h, y + 12), width: w, height: h, rotation: 0, ease: 'easeInOut' },
    ];
  }
  return {
    id: uid(), type: p.type, name: p.label.replace(' / Link', ''), start, end, x, y, width: w, height: h,
    rotation: 0, zIndex, attributes, keyframes, pause: p.pause ?? !!def.pause,
    condition: null, bindings: null, events: p.type === 'button' || p.type === 'hotspot' ? { onClick: [] } : null,
    tags: [], locked: false, hidden: false,
  };
}
