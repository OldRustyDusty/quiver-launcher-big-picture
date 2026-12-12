/**
 * Lightweight, zero-dependency runtime boundary guards for catalog API JSON responses.
 * Rejects malformed or proxy/captive-portal payloads at the API seam with a typed ApiError
 * instead of letting `undefined` propagate deep into UI or sync state.
 */
import { ApiError } from "./errors";
import type { DeveloperProfile, Facets, GameDetail, Page, PortSetupFile, Readme, SharedList } from "./index";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(label: string): never {
  throw new ApiError(502, `Unexpected catalog response (${label})`);
}

export function expectPage<T>(data: unknown, label: string): Page<T> {
  if (!isRecord(data) || !Array.isArray(data.items)) invalid(label);
  if (data.nextCursor !== null && data.nextCursor !== undefined && typeof data.nextCursor !== "string") invalid(label);
  return data as Page<T>;
}

export function expectItems<T>(data: unknown, label: string): T[] {
  if (!isRecord(data) || !Array.isArray(data.items)) invalid(label);
  return data.items as T[];
}

export function expectFacets(data: unknown): Facets {
  if (!isRecord(data) || typeof data.total !== "number" || !Array.isArray(data.consoles)) invalid("facets");
  return data as Facets;
}

export function expectReadme(data: unknown): Readme {
  if (!isRecord(data) || typeof data.markdown !== "string") invalid("readme");
  return data as Readme;
}

export function expectSetupFile(data: unknown): PortSetupFile {
  if (!isRecord(data) || typeof data.text !== "string" || typeof data.changedAt !== "number") invalid("setup-file");
  return data as PortSetupFile;
}

export function expectGameDetail(data: unknown): GameDetail {
  if (!isRecord(data) || !isRecord(data.game) || typeof data.game.slug !== "string" || !Array.isArray(data.entries)) invalid("game");
  return data as GameDetail;
}

export function expectSharedList(data: unknown): SharedList {
  if (!isRecord(data) || typeof data.slug !== "string" || !Array.isArray(data.items)) invalid("shared-list");
  return data as SharedList;
}

export function expectDeveloper(data: unknown): DeveloperProfile {
  if (!isRecord(data) || typeof data.key !== "string" || typeof data.name !== "string") invalid("developer");
  return data as DeveloperProfile;
}
