import { z } from 'zod';

const json = z.any();

export const overlaySchema = z.object({
  id: z.string().min(1).max(64),
  type: z.string().min(1),
  name: z.string().default(''),
  start: z.number().min(0),
  end: z.number().min(0),
  x: z.number().default(10),
  y: z.number().default(10),
  width: z.number().default(30),
  height: z.number().default(20),
  rotation: z.number().default(0),
  zIndex: z.number().int().default(0),
  attributes: z.record(json).default({}),
  keyframes: z.array(json).default([]),
  pause: z.boolean().default(false),
  condition: z.record(json).nullable().optional(),
  bindings: z.record(z.string()).nullable().optional(),
  events: z.record(json).nullable().optional(),
  tags: z.array(z.string()).default([]),
  locked: z.boolean().default(false),
  hidden: z.boolean().default(false),
}).refine((o) => o.end >= o.start, { message: 'end must be >= start' });

export const chapterSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().default(''),
  start: z.number().min(0),
  end: z.number().min(0),
  color: z.string().default('#1976d2'),
  description: z.string().default(''),
});

export const annotationSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  type: z.string().default('text'),
  name: z.string().default(''),
  start: z.number().min(0),
  end: z.number().min(0),
  attributes: z.record(json).default({}),
  tags: z.array(z.string()).default([]),
  pause: z.boolean().default(false),
  condition: z.record(json).nullable().optional(),
  uri: z.string().nullable().optional(),
});

export const subtitleSchema = z.object({
  language: z.string().min(1).max(20),
  label: z.string().min(1),
  vtt: z.string(),
  isDefault: z.boolean().default(false),
});

export const projectMetaSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  videoId: z.string().nullable().optional(),
  settings: z.record(json).optional(),
  variables: z.array(json).optional(),
  customCss: z.string().optional(),
  tags: z.array(z.string()).optional(),
  hidden: z.boolean().optional(),
  mapPosition: z.object({ x: z.number(), y: z.number() }).nullable().optional(),
});
