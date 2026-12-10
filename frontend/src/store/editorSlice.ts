import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { Chapter, Overlay, Project, ProjectSettings, VariableDef } from '../api/types';

export interface EditorMeta {
  title: string; description: string; videoId: string | null; settings: ProjectSettings;
  variables: VariableDef[]; customCss: string; tags: string[];
}

export interface EditorDoc { overlays: Overlay[]; chapters: Chapter[]; meta: EditorMeta }

interface EditorState {
  projectId: string | null;
  baseVersion: number;
  doc: EditorDoc | null;
  past: EditorDoc[];
  future: EditorDoc[];
  dirty: boolean;
  selected: string[];
  selectedChapter: string | null;
  clipboard: Overlay[];
}

const initialState: EditorState = {
  projectId: null, baseVersion: 0, doc: null, past: [], future: [], dirty: false, selected: [], selectedChapter: null, clipboard: [],
};

const HISTORY_LIMIT = 100;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

function record(s: EditorState) {
  if (!s.doc) return;
  s.past.push(clone(s.doc));
  if (s.past.length > HISTORY_LIMIT) s.past.shift();
  s.future = [];
  s.dirty = true;
}

type Opt<T> = T & { silent?: boolean };

const slice = createSlice({
  name: 'editor',
  initialState,
  reducers: {
    loadProject(s, a: PayloadAction<Project>) {
      const p = a.payload;
      s.projectId = p.id; s.baseVersion = p.version;
      s.doc = {
        overlays: p.overlays, chapters: p.chapters,
        meta: { title: p.title, description: p.description, videoId: p.videoId, settings: p.settings, variables: p.variables ?? [], customCss: p.customCss, tags: p.tags },
      };
      s.past = []; s.future = []; s.dirty = false; s.selected = []; s.selectedChapter = null;
    },
    /** `stillDirty`: the document changed while the save was running, so those edits still need saving. */
    markSaved(s, a: PayloadAction<Project & { stillDirty?: boolean }>) {
      s.baseVersion = a.payload.version; s.dirty = !!a.payload.stillDirty;
    },
    /** Push a snapshot before a series of silent changes (drag, resize). */
    checkpoint(s) { record(s); },
    addOverlay(s, a: PayloadAction<Overlay>) {
      if (!s.doc) return; record(s);
      s.doc.overlays.push(a.payload); s.selected = [a.payload.id];
    },
    updateOverlay(s, a: PayloadAction<Opt<{ id: string; patch: Partial<Overlay> }>>) {
      if (!s.doc) return; if (!a.payload.silent) record(s); else s.dirty = true;
      const o = s.doc.overlays.find((x) => x.id === a.payload.id);
      if (o) Object.assign(o, a.payload.patch);
    },
    updateOverlayAttributes(s, a: PayloadAction<Opt<{ id: string; attributes: Record<string, unknown> }>>) {
      if (!s.doc) return; if (!a.payload.silent) record(s); else s.dirty = true;
      const o = s.doc.overlays.find((x) => x.id === a.payload.id);
      if (o) o.attributes = { ...o.attributes, ...a.payload.attributes };
    },
    moveOverlays(s, a: PayloadAction<Opt<{ ids: string[]; dx?: number; dy?: number; dt?: number }>>) {
      if (!s.doc) return; if (!a.payload.silent) record(s); else s.dirty = true;
      for (const o of s.doc.overlays) {
        if (!a.payload.ids.includes(o.id) || o.locked) continue;
        if (a.payload.dx) o.x += a.payload.dx;
        if (a.payload.dy) o.y += a.payload.dy;
        if (a.payload.dt) {
          const dt = Math.max(-o.start, a.payload.dt);
          o.start += dt; o.end += dt;
          o.keyframes = o.keyframes.map((k) => ({ ...k, time: k.time + dt }));
        }
      }
    },
    deleteOverlays(s, a: PayloadAction<string[]>) {
      if (!s.doc) return; record(s);
      s.doc.overlays = s.doc.overlays.filter((o) => !a.payload.includes(o.id));
      s.selected = s.selected.filter((id) => !a.payload.includes(id));
    },
    pasteOverlays(s, a: PayloadAction<Overlay[]>) {
      if (!s.doc || !a.payload.length) return; record(s);
      s.doc.overlays.push(...a.payload); s.selected = a.payload.map((o) => o.id);
    },
    copySelection(s) {
      if (!s.doc) return;
      s.clipboard = clone(s.doc.overlays.filter((o) => s.selected.includes(o.id)));
    },
    reorderOverlay(s, a: PayloadAction<{ id: string; to: 'front' | 'back' | 'forward' | 'backward' }>) {
      if (!s.doc) return; record(s);
      const list = [...s.doc.overlays].sort((x, y) => x.zIndex - y.zIndex);
      const i = list.findIndex((o) => o.id === a.payload.id);
      if (i < 0) return;
      const [item] = list.splice(i, 1);
      const to = a.payload.to;
      const ni = to === 'front' ? list.length : to === 'back' ? 0 : to === 'forward' ? Math.min(list.length, i + 1) : Math.max(0, i - 1);
      list.splice(ni, 0, item);
      list.forEach((o, idx) => { const t = s.doc!.overlays.find((x) => x.id === o.id)!; t.zIndex = idx; });
    },
    select(s, a: PayloadAction<{ id: string | null; additive?: boolean }>) {
      const { id, additive } = a.payload;
      if (!id) { s.selected = []; return; }
      if (additive) s.selected = s.selected.includes(id) ? s.selected.filter((x) => x !== id) : [...s.selected, id];
      else s.selected = [id];
      s.selectedChapter = null;
    },
    selectAll(s) { if (s.doc) s.selected = s.doc.overlays.map((o) => o.id); },
    selectChapter(s, a: PayloadAction<string | null>) { s.selectedChapter = a.payload; s.selected = []; },
    setChapters(s, a: PayloadAction<Opt<{ chapters: Chapter[] }>>) {
      if (!s.doc) return; if (!a.payload.silent) record(s); else s.dirty = true;
      s.doc.chapters = [...a.payload.chapters].sort((x, y) => x.start - y.start);
    },
    setMeta(s, a: PayloadAction<Opt<{ patch: Partial<EditorMeta> }>>) {
      if (!s.doc) return; if (!a.payload.silent) record(s); else s.dirty = true;
      s.doc.meta = { ...s.doc.meta, ...a.payload.patch };
    },
    setSettings(s, a: PayloadAction<Partial<ProjectSettings>>) {
      if (!s.doc) return; record(s);
      s.doc.meta.settings = { ...s.doc.meta.settings, ...a.payload };
    },
    undo(s) {
      if (!s.doc || !s.past.length) return;
      s.future.push(clone(s.doc)); s.doc = s.past.pop()!; s.dirty = true;
      s.selected = s.selected.filter((id) => s.doc!.overlays.some((o) => o.id === id));
    },
    redo(s) {
      if (!s.doc || !s.future.length) return;
      s.past.push(clone(s.doc)); s.doc = s.future.pop()!; s.dirty = true;
    },
    resetEditor() { return initialState; },
  },
});

export const E = slice.actions;
export default slice.reducer;
