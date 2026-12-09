import type { ClientSession, Model, Types } from "mongoose";

import type { ActorType } from "@/constants/users";

export interface Actor {
  type: ActorType;
  /** User / customer id; null for system and agent actors. */
  id?: string | Types.ObjectId | null;
  /** Optional display name, e.g. the admin's name. */
  name?: string;
}

export interface AuditChange {
  from?: unknown;
  to?: unknown;
}

export interface AuditEntry {
  at: Date;
  actor: { type: ActorType; id: Types.ObjectId | string | null; name?: string };
  action: string;
  changes?: Record<string, AuditChange>;
  note?: string;
}

export const SYSTEM_ACTOR: Actor = { type: "system", id: null };
export const AGENT_ACTOR: Actor = { type: "agent", id: null };

/** Builds an audit entry (use inside `$push: { auditLog: entry }`). */
export function auditEntry(
  actor: Actor,
  action: string,
  changes?: Record<string, AuditChange>,
  note?: string
): AuditEntry {
  const entry: AuditEntry = {
    at: new Date(),
    actor: { type: actor.type, id: actor.id ?? null, ...(actor.name ? { name: actor.name } : {}) },
    action,
  };
  if (changes && Object.keys(changes).length) entry.changes = changes;
  if (note) entry.note = note;
  return entry;
}

function same(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a && b && typeof a === "object" && typeof b === "object") return JSON.stringify(a) === JSON.stringify(b);
  return String(a) === String(b) || (a == null && b == null);
}

/** `{ field: { from, to } }` for the listed fields whose values differ. */
export function diffChanges<T extends object>(
  before: Partial<T>,
  after: Partial<T>,
  fields: (keyof T & string)[]
): Record<string, AuditChange> {
  const changes: Record<string, AuditChange> = {};
  for (const field of fields) {
    if (!(field in after)) continue;
    if (!same(before[field], after[field])) changes[field] = { from: before[field], to: after[field] };
  }
  return changes;
}

/**
 * Appends an audit entry to a document's `auditLog` array (default field name).
 * Returns true when a document matched.
 */
export async function appendAudit(
  model: Model<any>, // eslint-disable-line @typescript-eslint/no-explicit-any
  filter: Record<string, unknown>,
  entry: AuditEntry,
  options: { session?: ClientSession; field?: string } = {}
): Promise<boolean> {
  const result = await model.updateOne(
    filter,
    { $push: { [options.field ?? "auditLog"]: entry } },
    { session: options.session }
  );
  return result.matchedCount > 0;
}
