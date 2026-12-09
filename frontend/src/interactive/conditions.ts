import type { Condition, ConditionClause } from '../api/types';

export type Variables = Record<string, unknown>;

const has = (v: unknown) => v !== undefined && v !== null && v !== '';
const eq = (a: unknown, b: unknown) => (a === null ? !has(b) : String(a) === String(b));

function clauseHolds(clause: ConditionClause, value: unknown): boolean {
  if (clause === null) return !has(value);
  if (Array.isArray(clause)) return clause.some((c) => eq(c, value));
  if (typeof clause === 'object') {
    const not = (clause as { not: unknown }).not;
    if (not === null) return has(value);
    if (Array.isArray(not)) return !not.some((c) => eq(c, value));
    return true;
  }
  return eq(clause, value);
}

/** FrameTrail-style conditions: every clause (one per variable) must hold. */
export function conditionHolds(cond: Condition | null | undefined, vars: Variables): boolean {
  if (!cond) return true;
  return Object.entries(cond).every(([name, clause]) => clauseHolds(clause, vars[name]));
}

/** Built-in variables known by the player. */
export function builtinVariables(): Variables {
  const d = new Date();
  const h = d.getHours();
  return {
    'now.time': `${String(h).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
    'now.hour': h,
    'now.daypart': h >= 23 || h < 5 ? 'night' : h >= 18 ? 'evening' : h >= 12 ? 'afternoon' : 'morning',
    'now.date': d.toISOString().slice(0, 10),
    'now.weekday': d.toLocaleDateString(undefined, { weekday: 'long' }),
    language: navigator.language.slice(0, 2),
  };
}

export function formatVar(value: unknown, format?: string | null): string {
  if (value === undefined || value === null) return '';
  if (!format) return String(value);
  if (format.startsWith('number')) {
    const dec = Number(format.split(':')[1] ?? 0);
    const n = Number(value);
    return isNaN(n) ? String(value) : n.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }
  const s = String(value);
  if (format === 'time') { const m = /T?(\d{1,2}):(\d{2})/.exec(s); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : s; }
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (format === 'date') return d.toLocaleDateString();
    if (format === 'weekday') return d.toLocaleDateString(undefined, { weekday: 'long' });
  }
  return s;
}

/** Parse a condition from the editor's text box: JSON. */
export function parseCondition(text: string): Condition | null {
  const t = text.trim();
  if (!t) return null;
  const v = JSON.parse(t);
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Condition must be a JSON object');
  return v as Condition;
}
