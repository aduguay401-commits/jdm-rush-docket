import "server-only";
import { createServerClient } from "@/lib/supabase/server";
import { mentionsSource, withheld } from "./sourcePrivacy";
import type { Role } from "./types";

// Approval belongs to the immutable stored file, never to the supplied name.
export async function visibleFiles(ids: string[]): Promise<Set<string>> {
  const allowed = new Set<string>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i + 50);
    try {
      const { data, error } = await createServerClient().from("pipeline_files")
        .select("id,agent_visible").in("id", batch);
      if (error) continue;
      for (const row of data ?? []) {
        if (row.agent_visible === true && batch.includes(row.id)) allowed.add(row.id);
      }
    } catch {
      // Keep the board available while withholding unverified files.
    }
  }
  return allowed;
}

type Row = Record<string, unknown>;
function fileId(file: unknown) {
  const id = (file as Row | null)?.id;
  return typeof id === "string" ? id : "";
}

function collect(value: unknown, ids: string[]) {
  if (!value || typeof value !== "object") return;
  for (const [key, item] of Object.entries(value)) {
    if (key === "files" && Array.isArray(item)) ids.push(...item.map(fileId));
    else if (key === "photoId" && typeof item === "string") ids.push(item);
    else collect(item, ids);
  }
}

function project(value: unknown, allowed: Set<string>): unknown {
  if (typeof value === "string") return mentionsSource(value) ? withheld : value;
  if (Array.isArray(value)) return value.map(item => project(item, allowed));
  if (!value || typeof value !== "object") return value;
  const result: Row = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === "files") {
      if (Array.isArray(item)) {
        const approved = item.filter(file => allowed.has(fileId(file)));
        result.files = project(approved, allowed);
        if (approved.length < item.length) result.filesHeld = true;
      }
    } else if (key === "photoId") {
      if (typeof item === "string" && allowed.has(item)) result.photoId = item;
    } else if (!/^(?:ref|inventory_refs|sourceUrl|supplier|photoUrl|listingUrl|privateRef)$/i.test(key)
        && !mentionsSource(key)) {
      result[key] = project(item, allowed);
    }
  }
  return result;
}

// Only for outbound JSON / React props. Never replace stored data with this copy.
export async function staffView<T>(role: Role, data: T): Promise<T> {
  const ids: string[] = [];
  collect(data, ids);
  const allowed = await visibleFiles(ids);
  if (role === "Adam") {
    if (!ids.length) return data;
    const copy = structuredClone(data);
    const annotate = (value: unknown) => {
      if (!value || typeof value !== "object") return;
      for (const [key, item] of Object.entries(value)) {
        if (key === "files" && Array.isArray(item)) {
          for (const file of item) file.agentVisible = allowed.has(fileId(file));
        } else annotate(item);
      }
    };
    annotate(copy);
    return copy;
  }
  return project(data, allowed) as T;
}
