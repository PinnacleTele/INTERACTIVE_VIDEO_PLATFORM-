# InteractiV — Interactive Video Platform (SaaS)

Turn ordinary videos into interactive ones: buttons, hotspots, links, images, text, questions,
lead forms, CTAs, chapters, transcripts, annotations, personalisation and branching between videos.

The features and workflows follow the open-source hypervideo environment
[FrameTrail](https://github.com/OpenHypervideo/FrameTrail). This is a new application written from
scratch in **React + Node.js**; no FrameTrail (PHP) code is used.

| Layer | Tech |
|---|---|
| Frontend | React 18, TypeScript, Material UI 6, React Router 6, Redux Toolkit (auth + editor document), Axios, MUI X Charts, Vite |
| Backend | Node.js 22, Express, TypeScript, REST, Prisma ORM, Zod validation, JWT |
| Database | PostgreSQL 16 |
| Infra | Docker, Docker Compose (db, backend, frontend/nginx), env-based config |

---

## Quick start

```bash
cp .env.example .env        # optional — every value has a default
docker compose up -d --build
```

| What | URL |
|---|---|
| App | http://localhost:8088 |
| API | http://localhost:8088/api (also exposed directly on :4000) |
| Postgres | localhost:5433 (user/pass/db: `ivp` / `ivp_password` / `ivp`) |

First login: **admin@demo.com / admin123** (created automatically on an empty database; change via
`SEED_ADMIN_*` in `.env`). Or click *Create your organization* to register a new tenant.

Migrations run automatically on backend start (`prisma migrate deploy`).

### Typical workflow

1. **Video Library → Upload** an MP4 (duration, size and a thumbnail are read in the browser).
2. **Make interactive** (or *Interactive Videos → New*) to open the editor.
3. Add overlays at the playhead, drag/resize/rotate them on the video, trim them in the timeline,
   set actions (open link, jump, branch to another video, set variables…).
4. Add chapters, subtitles/transcripts, annotations, variables; adjust layout and player settings.
5. **Preview**, then **Publish** and **Share** the public link or embed code.
6. Watch results in **Dashboard** and per-video **Analytics**.

---

## Feature map (FrameTrail → this platform)

| FrameTrail | Here |
|---|---|
| Hypervideos (video + timed content) | *Interactive videos* (`Project`) linked to an uploaded `Video` |
| Overlay types: text, html, quiz, hotspot (circle/rect/rounded/arrow/underline/freeform), cursor, counter, chart, image, video, audio, pdf, youtube, vimeo, wistia/loom/twitch/soundcloud/spotify/codepen/figma, webpage, wikipedia, location | All of them: `text`, `html` (sanitised), `quiz`, `hotspot` (all 6 shapes incl. freeform drawing), `cursor`, `counter` (count/roll), `chart` (bar/line/donut/progress), `image`, `video`, `audio` (both can play in sync with the main video), `pdf`, `youtube`, `vimeo`, `embed` (Wistia, Loom, Twitch, SoundCloud, Spotify, CodePen, Figma, any iframe), `webpage`, `wikipedia`, `location` (OpenStreetMap). **Plus** `button` (CTA) and `form` (lead capture) |
| Overlay box in % of the video, scaling with the player | Same; font sizes use container units (`cqh`) so overlays scale with any player size |
| Box motion (keyframes, eases) and rotation | Keyframes with 30 eases; dragging at a time edits that keyframe; rotate handle |
| Overlay animation: entrance / emphasis / exit / text reveal | Same four phases, time-driven (scrubbing shows them exactly) |
| Hover style, opacity, z-order | Same (front/back/±1), lock and hide |
| Pause at start (`frametrail:pause`) | Same, for overlays and annotations |
| Actions: open URL, jump to time, jump to hypervideo, set variables | Same, plus pause/play, show/hide another overlay, next chapter; on click / on start / on end |
| Quiz: multipleChoice / multiSelect / freeText / rating, per-answer actions, feedback, correct answers, default answer | Same |
| Viewer variables, conditions (`is` / one of / none of / no value / has value), values bound into attributes, `data-var` in text, built-ins (`now.*`, `language`) | Same; also from the URL (`?var.region=north`); "Viewing as" in the editor |
| Conditional subtitle cues (JSON cue identifier) | Same |
| Chapters (list view, progress-bar segments) | Same; split at playhead, drag/trim in timeline |
| Transcripts / subtitles edit mode (WebVTT) | Multiple tracks, import .vtt/.srt, cue editor, export .vtt, default track; transcript panel with search and click-to-seek |
| Annotations (per user, tags, timelines) | Same: owned by author (admins can edit all), tags, conditions, Notes panel and progress-bar markers |
| Layout areas / content views | Side or bottom panel with Chapters / Transcript / Notes tabs; theme, accent colour, title bar, controls, markers |
| Clips (in/out) and end of hypervideo | Clip in/out, start time, end action: replay / end screen / loop / continue with another video / open URL |
| Tags with groups and colours | Same (Tags page); timeline filter by tag and type |
| Resource manager | Resources library: upload images/audio/video/PDF or add links, pick them in overlays |
| Overview map | Branching Map: all videos as draggable nodes, branch edges derived from actions |
| Users, roles, login | JWT auth, roles Owner / Admin / Editor / Viewer, multi-tenant organisations |
| Hypervideo CSS | Custom CSS per interactive video, scoped to its player |
| Fork / copy | Duplicate |
| Export / import | JSON export bundle and import (choose the video to attach) |
| Save conflict protection (CAS) | Optimistic concurrency: version check on save, "reload theirs / overwrite" dialog |
| Unsaved changes prompt, autosave | Same; plus undo/redo, copy/paste, duplicate, keyboard shortcuts, snapping guides |
| Embedding | `/embed/:slug` iframe, can be disabled per video |
| — (SaaS additions) | Dashboard KPIs, per-video analytics: views, sessions, completion, retention milestones, clicks per overlay, quiz answer distribution, branches taken, lead-form submissions |

### Deliberate differences

- **No arbitrary JavaScript** in content. FrameTrail can run event code and code snippets; in a
  multi-tenant SaaS that would let one customer run scripts on viewers, so interactions are
  declarative actions instead, and HTML is sanitised (DOMPurify).
- Device pairing (phones), local-folder/file storage modes and live collaboration locks are not
  included. Saves use optimistic concurrency instead of locks.

---

## Project structure

```
interactive-video-platform/
├── docker-compose.yml        db + backend + frontend (nginx)
├── .env.example
├── backend/
│   ├── prisma/schema.prisma  Organization, User, Video, Project, Overlay, Annotation,
│   │                         Chapter, Subtitle, Resource, Tag, AnalyticsEvent
│   ├── prisma/migrations/
│   └── src/
│       ├── index.ts          Express app, route mounting, seeding
│       ├── middleware/auth.ts JWT + role checks
│       ├── storage/          StorageProvider interface + LocalStorageProvider (S3-ready)
│       ├── lib/              config, prisma, zod schemas, upload helpers, errors
│       └── routes/           auth, users, organization, videos, media (range streaming),
│                             projects (+content, publish, duplicate, export/import, subtitles,
│                             annotations, map), resources, tags, analytics, public (player + events)
└── frontend/
    ├── nginx.conf            SPA + /api proxy (large uploads, streaming)
    └── src/
        ├── api/              axios client, shared types
        ├── store/            Redux: auth slice, editor slice (document, selection, undo/redo)
        ├── interactive/      the engine shared by editor and player:
        │                     overlay type registry, renderers, animations, easing, keyframes,
        │                     conditions/variables, WebVTT, InteractivePlayer
        ├── editor/           EditorPage, EditorStage (drag/resize/rotate/snap), Timeline,
        │                     Inspector, panels (overlays, chapters, annotations, transcripts,
        │                     variables, settings), form controls
        ├── pages/            Dashboard, Video Library, Interactive Videos, Branching Map,
        │                     Resources, Tags, Team, Settings, Analytics, Watch/Embed, auth
        └── components/       layout, notifications, dialogs
```

### Multi-tenancy & permissions

Every row belongs to an organisation; every authenticated query filters by the organisation in the
JWT, so tenants never see each other's videos, projects, resources, tags or analytics.

| Role | Can |
|---|---|
| Viewer | Read content and analytics |
| Editor | + upload videos, create/edit/publish interactive videos, resources, tags, own annotations |
| Admin | + manage team members, edit anyone's annotations |
| Owner | + organisation settings, manage owners |

### Storage

Video files never go into PostgreSQL. Files are written by a `StorageProvider`
(`backend/src/storage`); the default `LocalStorageProvider` writes to the Docker volume `uploads`
(`/data/uploads`) and files are streamed by `GET /api/media/*` with HTTP Range support (seeking).
To add S3-compatible storage, implement `StorageProvider` (put/stat/stream/delete/publicUrl) and
select it with `STORAGE_DRIVER=s3` in `storage/index.ts`.

---

## API overview

All routes are under `/api`. Authenticated routes need `Authorization: Bearer <token>`.

| Method & path | Purpose |
|---|---|
| `POST /auth/register`, `POST /auth/login`, `GET/PUT /auth/me` | Accounts |
| `GET/POST/PUT/DELETE /users` | Team (admin) |
| `GET/PUT /organization` | Organisation (owner) |
| `GET/POST /videos`, `GET/PUT/DELETE /videos/:id` | Video library (multipart upload, search, sort, tag filter, pagination) |
| `GET /media/*` | Stream stored files (Range) |
| `GET/POST /projects`, `GET/PUT/DELETE /projects/:id` | Interactive videos |
| `PUT /projects/:id/content` | Save overlays + chapters + settings atomically (`baseVersion` → 409 on conflict) |
| `POST /projects/:id/publish` · `unpublish` · `duplicate` · `regenerate-link` | Lifecycle |
| `GET /projects/:id/export`, `POST /projects/import` | Export / import bundle |
| `PUT/DELETE /projects/:id/subtitles/:lang` | Subtitle tracks (WebVTT) |
| `GET/POST/PUT/DELETE /projects/:id/annotations[/:aid]` | Annotations |
| `GET /projects/map` | Branching map nodes and edges |
| `GET/POST/PUT/DELETE /resources`, `POST /resources/upload` | Resource library |
| `GET/POST/PUT/DELETE /tags` | Tags |
| `GET /analytics/dashboard`, `GET /analytics/projects/:id` | Analytics |
| `GET /public/p/:slug`, `POST /public/p/:slug/events` | Public player data and event tracking (no auth) |

---

## Development without Docker

```bash
docker compose up -d db                     # just Postgres on :5433
cd backend && cp .env.example .env && npm install && npx prisma migrate deploy && npm run dev
cd frontend && npm install && npm run dev   # http://localhost:5173 (proxies /api to :4000)
```

After changing `schema.prisma`: `npx prisma migrate dev --name <change>`.

### Editor shortcuts

Space play/pause · ←/→ frame step (Shift 5 s) · arrows nudge selection (Shift 5 %) · Shift+click
multi-select · Ctrl+C/V copy/paste at playhead · Ctrl+D duplicate · Del delete · Ctrl+Z/Y undo/redo ·
Ctrl+S save · Shift while resizing keeps proportions · Alt while dragging disables snapping · Esc deselect.
