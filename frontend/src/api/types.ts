export type Role = 'OWNER' | 'ADMIN' | 'EDITOR' | 'VIEWER';

export interface User {
  id: string; email: string; name: string; role: Role; color: string; organizationId: string;
  active: boolean; isSuperAdmin: boolean; createdAt: string; lastLoginAt: string | null;
}
export interface Organization { id: string; name: string; slug: string; settings: Record<string, unknown>; suspended?: boolean; createdAt: string }

// ---- Platform super-admin console ----
export interface OrgSummary {
  id: string; name: string; slug: string; suspended: boolean; createdAt: string; updatedAt: string;
  counts: { users: number; videos: number; projects: number; resources: number };
  /** quotaMb null = unlimited */
  storage: { usedBytes: number; quotaMb: number | null };
}

/** GET /organization/usage */
export interface StorageLimits {
  usage: { videos: number; renditions: number; resources: number; used: number };
  quotaBytes: number | null; remainingBytes: number | null; maxUploadBytes: number; maxVideoSec: number | null;
}
export interface OrgDetail extends OrgSummary { users: User[] }
export interface AdminUser extends User { organization: { id: string; name: string; slug: string; suspended: boolean } }
export interface PlatformStats {
  totals: {
    organizations: number; suspended: number; activeOrganizations: number;
    users: number; superAdmins: number; videos: number; projects: number;
    published: number; resources: number; events: number; storageBytes: number;
  };
  recentOrganizations: OrgSummary[];
}

export interface Video {
  id: string; title: string; description: string; originalName: string; mimeType: string;
  sizeBytes: number; durationSec: number; width: number | null; height: number | null;
  tags: string[]; createdAt: string; updatedAt: string; url: string; thumbnailUrl: string | null;
  /** playback choices, best first (converted 1080p / 720p and/or the original) */
  sources?: { label: string; height: number; url: string }[];
  originalUrl?: string;
  processingStatus?: 'none' | 'queued' | 'processing' | 'ready' | 'failed'; processingError?: string | null;
  /** 'youtube': plays in YouTube's player (externalId = YouTube video id); nothing is stored */
  sourceType?: 'file' | 'youtube'; externalId?: string | null;
  uploadedBy?: { id: string; name: string }; _count?: { projects: number };
}

export interface Resource {
  id: string; type: string; name: string; url: string | null; thumbnailUrl: string | null;
  mimeType: string | null; sizeBytes: number | null; attributes: Record<string, unknown>; tags: string[]; createdAt: string;
}

export interface Tag { id: string; key: string; label: string; description: string; color: string; group: string | null }

export type ConditionClause = string | number | boolean | null | Array<string | number | boolean | null> | { not: Array<string | number | boolean | null> | null };
export type Condition = Record<string, ConditionClause>;

export type ActionType = '' | 'pause' | 'play' | 'openUrl' | 'jumpToTime' | 'jumpToHypervideo' | 'setVariable' | 'showOverlay' | 'hideOverlay' | 'nextChapter';
export interface Action {
  type: ActionType;
  target?: string | number;
  targetTime?: number;
  newTab?: boolean;
  set?: Record<string, unknown>;
}

export interface Keyframe { time: number; x: number; y: number; width: number; height: number; rotation?: number; ease?: string }

export interface Overlay {
  id: string; type: string; name: string; start: number; end: number;
  x: number; y: number; width: number; height: number; rotation: number; zIndex: number;
  attributes: Record<string, any>;
  keyframes: Keyframe[];
  pause: boolean;
  condition?: Condition | null;
  bindings?: Record<string, string> | null;
  events?: { onClick?: Action[]; onStart?: Action[]; onEnd?: Action[] } | null;
  tags: string[]; locked: boolean; hidden: boolean;
}

export interface Chapter { id: string; title: string; start: number; end: number; color: string; description: string }

export interface Annotation {
  id: string; type: string; name: string; start: number; end: number; attributes: Record<string, any>;
  tags: string[]; pause: boolean; condition?: Condition | null; uri?: string | null;
  userId?: string | null; user?: { id: string; name: string; color: string } | null; createdAt?: string;
}

export interface Subtitle { id?: string; language: string; label: string; vtt: string; isDefault: boolean }

export interface VariableDef { name: string; defaultValue?: string | number | null; values?: string[]; description?: string }

export interface ProjectSettings {
  theme: 'dark' | 'light';
  accentColor: string;
  autoplay: boolean; muted: boolean; loop: boolean; showControls: boolean; showTitle: boolean;
  showChapterMarkers: boolean; showAnnotationMarkers: boolean;
  panels: { chapters: boolean; transcript: boolean; annotations: boolean };
  panelPosition: 'right' | 'bottom' | 'hidden';
  defaultSubtitle: string;
  clip: { in: number; out: number | null };
  startTime: number;
  endAction: { type: 'none' | 'loop' | 'jumpToHypervideo' | 'openUrl' | 'showEndScreen'; target: string; targetTime: number; message?: string };
  allowEmbed: boolean;
  collectEmail: boolean;
}

export interface Project {
  id: string; title: string; description: string; status: 'DRAFT' | 'PUBLISHED'; publicSlug: string;
  videoId: string | null; video: Video | null; settings: ProjectSettings; variables: VariableDef[];
  customCss: string; tags: string[]; hidden: boolean; version: number; publishedAt: string | null;
  createdAt: string; updatedAt: string; mapPosition?: { x: number; y: number } | null;
  overlays: Overlay[]; chapters: Chapter[]; subtitles: Subtitle[]; annotations: Annotation[];
  views?: number; createdBy?: { id: string; name: string } | null;
  _count?: { overlays: number; chapters: number; annotations: number };
}

/** What the player needs, from the public endpoint or the editor. */
export interface PlayerData {
  id: string; title: string; description: string; settings: ProjectSettings; variables: VariableDef[]; customCss: string;
  video: Video; overlays: Overlay[]; chapters: Chapter[]; subtitles: Subtitle[]; annotations: Annotation[];
  links: Record<string, { slug: string; title: string }>;
  tags?: Tag[];
}
