import type { ReactElement } from 'react';
import TextFieldsIcon from '@mui/icons-material/TextFields';
import SmartButtonIcon from '@mui/icons-material/SmartButton';
import AdsClickIcon from '@mui/icons-material/AdsClick';
import ImageIcon from '@mui/icons-material/Image';
import QuizIcon from '@mui/icons-material/Quiz';
import CodeIcon from '@mui/icons-material/Code';
import MovieIcon from '@mui/icons-material/Movie';
import AudiotrackIcon from '@mui/icons-material/Audiotrack';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import YouTubeIcon from '@mui/icons-material/YouTube';
import OndemandVideoIcon from '@mui/icons-material/OndemandVideo';
import WebIcon from '@mui/icons-material/Web';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import PlaceIcon from '@mui/icons-material/Place';
import PinIcon from '@mui/icons-material/Pin';
import BarChartIcon from '@mui/icons-material/BarChart';
import MouseIcon from '@mui/icons-material/Mouse';
import ExtensionIcon from '@mui/icons-material/Extension';
import ContactMailIcon from '@mui/icons-material/ContactMail';
import type { Overlay } from '../api/types';
import { uid } from './utils';

export type FieldKind =
  | 'text' | 'textarea' | 'richtext' | 'number' | 'slider' | 'color' | 'select' | 'switch'
  | 'url' | 'resource' | 'answers' | 'points' | 'formFields';

export interface Field {
  key: string;
  label: string;
  kind: FieldKind;
  options?: { value: string; label: string }[] | string[];
  min?: number; max?: number; step?: number;
  resourceType?: string;
  help?: string;
  /** Show only when this returns true */
  when?: (attrs: Record<string, any>) => boolean;
}

export interface OverlayTypeDef {
  type: string;
  label: string;
  category: 'Basic' | 'Interactive' | 'Media' | 'Embed' | 'Data';
  icon: ReactElement;
  description: string;
  size: { width: number; height: number };
  pause?: boolean;
  defaults: Record<string, any>;
  fields: Field[];
  /** Can the attribute `text`/`label` be edited in place on the stage */
  inlineText?: string;
}

const SHAPES = [
  { value: 'none', label: 'Plain text (no shape)' }, { value: 'rectangle', label: 'Rectangle' }, { value: 'rounded', label: 'Rounded rectangle' },
  { value: 'pill', label: 'Pill' }, { value: 'circle', label: 'Circle' }, { value: 'speechBubble', label: 'Speech bubble' },
  { value: 'cloud', label: 'Cloud' }, { value: 'arrow', label: 'Block arrow' },
];
const DIR_LABEL: Record<string, string> = { downLeft: 'Down left', down: 'Down', downRight: 'Down right', left: 'Left', right: 'Right', upLeft: 'Up left', up: 'Up', upRight: 'Up right', none: 'None' };
const dirs = (list: string[]) => list.map((d) => ({ value: d, label: DIR_LABEL[d] ?? d }));
const isShape = (a: Record<string, any>, ...names: string[]) => names.includes(a.shape === 'bubble' ? 'speechBubble' : a.shape);
const ALIGN = ['left', 'center', 'right'];
const FONTS = ['inherit', 'Roboto, sans-serif', 'Georgia, serif', '"Courier New", monospace', 'Impact, sans-serif', '"Trebuchet MS", sans-serif'];

const textStyleFields: Field[] = [
  { key: 'fontSize', label: 'Font size (% of video height)', kind: 'slider', min: 1, max: 20, step: 0.5 },
  { key: 'textColor', label: 'Text color', kind: 'color' },
  { key: 'backgroundColor', label: 'Background', kind: 'color' },
  { key: 'fontFamily', label: 'Font', kind: 'select', options: FONTS },
  { key: 'align', label: 'Align', kind: 'select', options: ALIGN },
];

export const OVERLAY_TYPES: OverlayTypeDef[] = [
  {
    type: 'text', label: 'Text', category: 'Basic', icon: <TextFieldsIcon />, description: 'Rich text: titles, captions, callouts, labels.',
    size: { width: 34, height: 16 }, inlineText: 'text',
    defaults: { title: '', text: '<p><strong>Your text here</strong></p>', fontSize: 5, textColor: '#ffffff', titleColor: '', backgroundColor: 'rgba(0,0,0,0.6)', shape: 'rounded', direction: 'downLeft', radius: 12, align: 'center', padding: 2, fontFamily: 'inherit', shadow: false, autoSize: false, borderWidth: 0, borderColor: '#000000' },
    fields: [
      { key: 'title', label: 'Title (optional)', kind: 'text' },
      { key: 'text', label: 'Text', kind: 'richtext' },
      { key: 'shape', label: 'Shape', kind: 'select', options: SHAPES },
      { key: 'direction', label: 'Tail points', kind: 'select', options: dirs(['downLeft', 'down', 'downRight', 'left', 'right', 'upLeft', 'up', 'upRight']), when: (a) => isShape(a, 'speechBubble') },
      { key: 'direction', label: 'Trailing puffs', kind: 'select', options: dirs(['downLeft', 'down', 'downRight', 'left', 'right', 'upLeft', 'up', 'upRight', 'none']), when: (a) => isShape(a, 'cloud') },
      { key: 'direction', label: 'Arrow points', kind: 'select', options: dirs(['right', 'left', 'up', 'down']), when: (a) => isShape(a, 'arrow'), help: 'Other directions: rotate the overlay (Layout tab or the rotate handle).' },
      { key: 'radius', label: 'Corner radius (px)', kind: 'slider', min: 0, max: 60, step: 1, when: (a) => isShape(a, 'rounded', 'speechBubble') },
      ...textStyleFields,
      { key: 'titleColor', label: 'Title color', kind: 'color', when: (a) => !!a.title },
      { key: 'padding', label: 'Padding', kind: 'slider', min: 0, max: 10, step: 0.5, when: (a) => a.shape !== 'none' },
      { key: 'borderColor', label: 'Outline color', kind: 'color', when: (a) => a.shape !== 'none' },
      { key: 'borderWidth', label: 'Outline width (px)', kind: 'slider', min: 0, max: 12, step: 1, when: (a) => a.shape !== 'none' },
      { key: 'shadow', label: 'Drop shadow', kind: 'switch' },
    ],
  },
  {
    type: 'button', label: 'Button / CTA', category: 'Interactive', icon: <SmartButtonIcon />, description: 'Clickable call-to-action button that opens a link, jumps or branches.',
    size: { width: 22, height: 10 }, inlineText: 'label',
    defaults: { label: 'Learn more', variant: 'contained', color: '#2196f3', textColor: '#ffffff', fontSize: 4, radius: 8, icon: 'none' },
    fields: [
      { key: 'label', label: 'Label', kind: 'text' },
      { key: 'variant', label: 'Style', kind: 'select', options: ['contained', 'outlined', 'text', 'pill'] },
      { key: 'color', label: 'Color', kind: 'color' },
      { key: 'textColor', label: 'Text color', kind: 'color' },
      { key: 'fontSize', label: 'Font size (% of video height)', kind: 'slider', min: 1, max: 15, step: 0.5 },
      { key: 'radius', label: 'Corner radius (px)', kind: 'slider', min: 0, max: 40, step: 1 },
      { key: 'icon', label: 'Icon', kind: 'select', options: ['none', 'arrow', 'play', 'cart', 'link', 'download', 'info'] },
    ],
  },
  {
    type: 'hotspot', label: 'Hotspot', category: 'Interactive', icon: <AdsClickIcon />, description: 'Clickable shape over something in the picture, or a drawn mark (arrow, underline, outline).',
    size: { width: 12, height: 20 }, pause: true,
    defaults: { shape: 'circle', color: '#0096ff', borderWidth: 4, borderRadius: 10, backgroundColor: '', pulse: true, blink: false, text: '', textColor: '#ffffff', direction: 'right', curve: 'straight', points: [] },
    fields: [
      { key: 'shape', label: 'Shape', kind: 'select', options: ['circle', 'rectangle', 'rounded', 'arrow', 'underline', 'freeform'] },
      { key: 'color', label: 'Outline color', kind: 'color' },
      { key: 'borderWidth', label: 'Line width (px)', kind: 'slider', min: 0, max: 40, step: 1 },
      { key: 'borderRadius', label: 'Corner radius (px)', kind: 'slider', min: 0, max: 60, step: 1, when: (a) => a.shape === 'rounded' },
      { key: 'backgroundColor', label: 'Fill', kind: 'color', when: (a) => !['arrow', 'underline'].includes(a.shape) },
      { key: 'pulse', label: 'Pulse ring', kind: 'switch', when: (a) => !['arrow', 'underline'].includes(a.shape) },
      { key: 'blink', label: 'Blink', kind: 'switch', when: (a) => !['arrow', 'underline'].includes(a.shape) },
      { key: 'text', label: 'Label', kind: 'text', when: (a) => !['arrow', 'underline'].includes(a.shape) },
      { key: 'textColor', label: 'Label color', kind: 'color', when: (a) => !['arrow', 'underline'].includes(a.shape) },
      { key: 'direction', label: 'Direction', kind: 'select', options: ['right', 'left', 'up', 'down', 'upRight', 'upLeft', 'downRight', 'downLeft'], when: (a) => a.shape === 'arrow' },
      { key: 'curve', label: 'Curve', kind: 'select', options: ['straight', 'curved', 'swoop'], when: (a) => a.shape === 'arrow' },
      { key: 'points', label: 'Outline points', kind: 'points', when: (a) => a.shape === 'freeform', help: 'Click "Draw outline" then click on the video to add points.' },
    ],
  },
  {
    type: 'quiz', label: 'Question / Quiz', category: 'Interactive', icon: <QuizIcon />, description: 'Multiple choice, multi-select, free text or rating. Answers can branch, jump or set variables.',
    size: { width: 50, height: 56 }, pause: true,
    defaults: {
      questionType: 'multipleChoice', question: 'What would you like to see next?',
      answers: [{ id: uid(), text: 'Option A', correct: true, action: '', actionTarget: '', feedback: '' }, { id: uid(), text: 'Option B', correct: false, action: '', actionTarget: '', feedback: '' }],
      ratingScale: 5, showResult: true, allowSkip: false, voiceInput: false, voiceAutoStart: true, voiceLang: 'en-IN', submitLabel: 'Submit', backgroundColor: 'rgba(18,18,18,0.92)', textColor: '#ffffff', accentColor: '#2196f3',
      onAnswered: { action: '', actionTarget: '', feedback: '' }, fontSize: 3.2,
    },
    fields: [
      { key: 'questionType', label: 'Question type', kind: 'select', options: [{ value: 'multipleChoice', label: 'Multiple choice (one answer)' }, { value: 'multiSelect', label: 'Multi select' }, { value: 'freeText', label: 'Free text' }, { value: 'rating', label: 'Rating' }] },
      { key: 'question', label: 'Question', kind: 'textarea' },
      { key: 'answers', label: 'Answers', kind: 'answers', when: (a) => ['multipleChoice', 'multiSelect'].includes(a.questionType) },
      { key: 'ratingScale', label: 'Rating steps', kind: 'slider', min: 2, max: 10, step: 1, when: (a) => a.questionType === 'rating' },
      { key: 'showResult', label: 'Show right/wrong + feedback', kind: 'switch' },
      { key: 'allowSkip', label: 'Allow skipping', kind: 'switch' },
      { key: 'voiceInput', label: 'Allow spoken answers (microphone)', kind: 'switch', when: (a) => a.questionType !== 'freeText', help: 'Viewers can say an answer. It matches the answer text or its voice keywords; ratings match a spoken number.' },
      { key: 'voiceAutoStart', label: 'Start listening automatically', kind: 'switch', when: (a) => !!a.voiceInput && a.questionType !== 'freeText' },
      { key: 'voiceLang', label: 'Speech language', kind: 'select', options: [{ value: 'en-IN', label: 'English (India)' }, { value: 'en-US', label: 'English (US)' }, { value: 'en-GB', label: 'English (UK)' }, { value: 'hi-IN', label: 'Hindi' }], when: (a) => !!a.voiceInput && a.questionType !== 'freeText' },
      { key: 'submitLabel', label: 'Submit label', kind: 'text' },
      { key: 'fontSize', label: 'Font size (% of video height)', kind: 'slider', min: 1.5, max: 8, step: 0.1 },
      { key: 'backgroundColor', label: 'Background', kind: 'color' },
      { key: 'textColor', label: 'Text color', kind: 'color' },
      { key: 'accentColor', label: 'Accent color', kind: 'color' },
    ],
  },
  {
    type: 'form', label: 'Lead form', category: 'Interactive', icon: <ContactMailIcon />, description: 'Collect name, email or other fields from viewers (stored as interactions).',
    size: { width: 44, height: 50 }, pause: true,
    defaults: { title: 'Get the full guide', fields: [{ id: uid(), label: 'Name', type: 'text', required: true }, { id: uid(), label: 'Email', type: 'email', required: true }], submitLabel: 'Send', thankYou: 'Thanks! We will be in touch.', allowSkip: true, backgroundColor: 'rgba(255,255,255,0.96)', textColor: '#111111', accentColor: '#2196f3', fontSize: 3 },
    fields: [
      { key: 'title', label: 'Title', kind: 'text' },
      { key: 'fields', label: 'Fields', kind: 'formFields' },
      { key: 'submitLabel', label: 'Submit label', kind: 'text' },
      { key: 'thankYou', label: 'Thank-you message', kind: 'textarea' },
      { key: 'allowSkip', label: 'Allow skipping', kind: 'switch' },
      { key: 'fontSize', label: 'Font size (% of video height)', kind: 'slider', min: 1.5, max: 8, step: 0.1 },
      { key: 'backgroundColor', label: 'Background', kind: 'color' },
      { key: 'textColor', label: 'Text color', kind: 'color' },
      { key: 'accentColor', label: 'Accent color', kind: 'color' },
    ],
  },
  {
    type: 'image', label: 'Image', category: 'Media', icon: <ImageIcon />, description: 'A picture, diagram, logo or photo.',
    size: { width: 25, height: 30 },
    defaults: { src: '', fit: 'contain', radius: 0, alt: '', shadow: false },
    fields: [
      { key: 'src', label: 'Image', kind: 'resource', resourceType: 'image' },
      { key: 'alt', label: 'Alt text', kind: 'text' },
      { key: 'fit', label: 'Fit', kind: 'select', options: ['contain', 'cover', 'fill'] },
      { key: 'radius', label: 'Corner radius (px)', kind: 'slider', min: 0, max: 100, step: 1 },
      { key: 'shadow', label: 'Drop shadow', kind: 'switch' },
    ],
  },
  {
    type: 'video', label: 'Video clip', category: 'Media', icon: <MovieIcon />, description: 'A video file shown over the main video (picture in picture).',
    size: { width: 32, height: 32 },
    defaults: { src: '', controls: true, syncWithVideo: true, muted: false, loop: false },
    fields: [
      { key: 'src', label: 'Video', kind: 'resource', resourceType: 'video' },
      { key: 'syncWithVideo', label: 'Play along with the main video', kind: 'switch' },
      { key: 'controls', label: 'Show controls', kind: 'switch' },
      { key: 'muted', label: 'Muted', kind: 'switch' },
      { key: 'loop', label: 'Loop', kind: 'switch' },
    ],
  },
  {
    type: 'audio', label: 'Audio', category: 'Media', icon: <AudiotrackIcon />, description: 'Narration, music or a sound clip.',
    size: { width: 30, height: 10 },
    defaults: { src: '', controls: true, syncWithVideo: true, hiddenPlayer: false },
    fields: [
      { key: 'src', label: 'Audio', kind: 'resource', resourceType: 'audio' },
      { key: 'syncWithVideo', label: 'Play along with the main video', kind: 'switch' },
      { key: 'controls', label: 'Show controls', kind: 'switch' },
      { key: 'hiddenPlayer', label: 'Invisible (background audio)', kind: 'switch' },
    ],
  },
  {
    type: 'pdf', label: 'PDF', category: 'Media', icon: <PictureAsPdfIcon />, description: 'A handout, paper or slides in a viewer.',
    size: { width: 40, height: 60 },
    defaults: { src: '' },
    fields: [{ key: 'src', label: 'PDF', kind: 'resource', resourceType: 'pdf' }],
  },
  {
    type: 'youtube', label: 'Link / YouTube', category: 'Embed', icon: <YouTubeIcon />, description: 'A clickable link to any website or YouTube video; it opens in a new tab.',
    size: { width: 30, height: 14 },
    defaults: { url: '', name: '', display: 'link', color: '#ffffff', textColor: '#111827', start: 0, autoplay: false },
    fields: [
      { key: 'url', label: 'URL', kind: 'url', help: 'Any website or YouTube link, e.g. https://youtube.com/watch?v=… or example.com' },
      { key: 'name', label: 'Name (text shown on the video)', kind: 'text', help: 'Empty: the site name is shown.' },
      { key: 'display', label: 'Show as', kind: 'select', options: [{ value: 'link', label: 'Link (opens the URL on click)' }, { value: 'embed', label: 'Video player inside the video (YouTube only)' }] },
      { key: 'color', label: 'Background', kind: 'color', when: (a) => a.display !== 'embed' },
      { key: 'textColor', label: 'Text color', kind: 'color', when: (a) => a.display !== 'embed' },
      { key: 'start', label: 'Start at (s)', kind: 'number', when: (a) => a.display === 'embed' },
      { key: 'autoplay', label: 'Autoplay (muted)', kind: 'switch', when: (a) => a.display === 'embed' },
    ],
  },
  {
    type: 'vimeo', label: 'Vimeo', category: 'Embed', icon: <OndemandVideoIcon />, description: 'An embedded Vimeo video.',
    size: { width: 40, height: 40 },
    defaults: { url: '' },
    fields: [{ key: 'url', label: 'Vimeo URL', kind: 'url' }],
  },
  {
    type: 'embed', label: 'Embed', category: 'Embed', icon: <ExtensionIcon />, description: 'CodePen, Figma, Spotify, SoundCloud, Loom, Wistia, Twitch or any embeddable URL.',
    size: { width: 40, height: 40 },
    defaults: { url: '', provider: 'auto' },
    fields: [
      { key: 'url', label: 'URL', kind: 'url', help: 'Paste a share link; known providers are converted to their embed URL.' },
      { key: 'provider', label: 'Provider', kind: 'select', options: ['auto', 'codepen', 'figma', 'spotify', 'soundcloud', 'loom', 'wistia', 'twitch', 'iframe'] },
    ],
  },
  {
    type: 'webpage', label: 'Web page', category: 'Embed', icon: <WebIcon />, description: 'A web page in a frame (the site must allow embedding).',
    size: { width: 45, height: 55 },
    defaults: { url: 'https://example.com' },
    fields: [{ key: 'url', label: 'URL', kind: 'url' }],
  },
  {
    type: 'wikipedia', label: 'Wikipedia', category: 'Embed', icon: <MenuBookIcon />, description: 'Summary card of a Wikipedia article.',
    size: { width: 34, height: 40 },
    defaults: { title: 'Hypervideo', lang: 'en', showImage: true },
    fields: [{ key: 'title', label: 'Article title', kind: 'text' }, { key: 'lang', label: 'Language', kind: 'text' }, { key: 'showImage', label: 'Show image', kind: 'switch' }],
  },
  {
    type: 'location', label: 'Map location', category: 'Embed', icon: <PlaceIcon />, description: 'An OpenStreetMap map with a marker.',
    size: { width: 34, height: 40 },
    defaults: { lat: 52.52, lon: 13.405, zoom: 13, label: '' },
    fields: [
      { key: 'label', label: 'Place name', kind: 'text' },
      { key: 'lat', label: 'Latitude', kind: 'number' },
      { key: 'lon', label: 'Longitude', kind: 'number' },
      { key: 'zoom', label: 'Zoom', kind: 'slider', min: 2, max: 18, step: 1 },
    ],
  },
  {
    type: 'html', label: 'Custom HTML', category: 'Embed', icon: <CodeIcon />, description: 'Your own (sanitised) HTML for what other types cannot show.',
    size: { width: 30, height: 20 },
    defaults: { html: '<div style="color:white;font-size:3cqh;text-align:center">Custom <b>HTML</b></div>' },
    fields: [{ key: 'html', label: 'HTML', kind: 'textarea', help: 'Scripts are removed. Use cqh units to scale with the player. <span data-var="name">fallback</span> shows a variable.' }],
  },
  {
    type: 'counter', label: 'Counter', category: 'Data', icon: <PinIcon />, description: 'A number that counts up or rolls, for a figure the video mentions.',
    size: { width: 22, height: 14 },
    defaults: { from: 0, to: 100, decimals: 0, prefix: '', suffix: '%', style: 'count', duration: 1500, ease: 'power2Out', color: '#ffffff', fontSize: 9, weight: 700, align: 'center' },
    fields: [
      { key: 'from', label: 'From', kind: 'number' },
      { key: 'to', label: 'To', kind: 'number' },
      { key: 'decimals', label: 'Decimals', kind: 'slider', min: 0, max: 4, step: 1 },
      { key: 'prefix', label: 'Prefix', kind: 'text' },
      { key: 'suffix', label: 'Suffix', kind: 'text' },
      { key: 'style', label: 'Style', kind: 'select', options: ['count', 'roll'] },
      { key: 'duration', label: 'Duration (ms)', kind: 'number' },
      { key: 'ease', label: 'Easing', kind: 'select', options: ['linear', 'easeOut', 'power2Out', 'power3Out', 'power4Out', 'expoOut', 'backOut', 'springQuick', 'bounceOut'] },
      { key: 'weight', label: 'Font weight', kind: 'select', options: ['300', '400', '500', '600', '700', '800', '900'] },
      { key: 'color', label: 'Color', kind: 'color' },
      { key: 'fontSize', label: 'Font size (% of video height)', kind: 'slider', min: 2, max: 30, step: 0.5 },
      { key: 'align', label: 'Align', kind: 'select', options: ALIGN },
    ],
  },
  {
    type: 'chart', label: 'Chart', category: 'Data', icon: <BarChartIcon />, description: 'Animated bar, line or donut chart or a progress ring.',
    size: { width: 36, height: 40 },
    defaults: { chartType: 'bar', data: 'North: 42\nSouth: 28\nEast: 35\nWest: 19', title: 'Sales by region', color: '#2196f3', textColor: '#ffffff', duration: 1200, max: 100, backgroundColor: 'rgba(0,0,0,0.5)', unit: '', showValues: true, highlight: -1, highlightColor: '#ffca28' },
    fields: [
      { key: 'chartType', label: 'Chart type', kind: 'select', options: [{ value: 'bar', label: 'Bar chart' }, { value: 'line', label: 'Line chart' }, { value: 'donut', label: 'Donut chart' }, { value: 'progress', label: 'Progress ring' }] },
      { key: 'title', label: 'Title', kind: 'text' },
      { key: 'data', label: 'Data (one "Label: value" per line)', kind: 'textarea', help: 'The progress ring uses the first value.' },
      { key: 'unit', label: 'Unit (after each value, e.g. %)', kind: 'text' },
      { key: 'max', label: 'Max (progress)', kind: 'number', when: (a) => a.chartType === 'progress' || a.chartType === 'ring' },
      { key: 'showValues', label: 'Show values', kind: 'switch' },
      { key: 'highlight', label: 'Highlight item # (-1 = none, 0 = first)', kind: 'number', when: (a) => a.chartType !== 'progress' && a.chartType !== 'ring' },
      { key: 'highlightColor', label: 'Highlight color', kind: 'color', when: (a) => Number(a.highlight ?? -1) >= 0 },
      { key: 'color', label: 'Color', kind: 'color' },
      { key: 'textColor', label: 'Text color', kind: 'color' },
      { key: 'backgroundColor', label: 'Background', kind: 'color' },
      { key: 'duration', label: 'Animation (ms)', kind: 'number' },
    ],
  },
  {
    type: 'cursor', label: 'Cursor', category: 'Data', icon: <MouseIcon />, description: 'A mouse pointer with click ripples for screen recordings. Moves with keyframes.',
    size: { width: 5, height: 9 },
    defaults: { style: 'arrow', color: '#ffffff', outlineColor: '#111111', clicks: [] },
    fields: [
      { key: 'style', label: 'Pointer', kind: 'select', options: ['arrow', 'hand'] },
      { key: 'color', label: 'Color', kind: 'color' },
      { key: 'outlineColor', label: 'Outline', kind: 'color' },
      { key: 'clicks', label: 'Click times (s from start, comma separated)', kind: 'text' },
    ],
  },
];

export const TYPE_MAP: Record<string, OverlayTypeDef> = Object.fromEntries(OVERLAY_TYPES.map((t) => [t.type, t]));

export function createOverlay(type: string, at: number, duration: number, zIndex: number): Overlay {
  const def = TYPE_MAP[type];
  const len = Math.max(1, Math.min(5, Math.max(0, duration - at)));
  return {
    id: uid(), type, name: def.label, start: Math.round(at * 10) / 10, end: Math.round((at + len) * 10) / 10,
    x: 50 - def.size.width / 2, y: 50 - def.size.height / 2, width: def.size.width, height: def.size.height,
    rotation: 0, zIndex, attributes: JSON.parse(JSON.stringify(def.defaults)), keyframes: [], pause: !!def.pause,
    condition: null, bindings: null, events: type === 'button' || type === 'hotspot' ? { onClick: [] } : null,
    tags: [], locked: false, hidden: false,
  };
}

/** Annotation types (side-panel notes) use a subset of the overlay types. */
export const ANNOTATION_TYPES = ['text', 'image', 'quiz', 'webpage', 'youtube', 'vimeo', 'wikipedia', 'location', 'pdf', 'audio', 'video', 'embed'];
