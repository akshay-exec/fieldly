/**
 * Core Fieldly domain types (architecture planning stage).
 * Authoritative values (timestamps, user identity, distance checks) must always
 * be computed and enforced server-side by Supabase/PostGIS.
 */

export type UserRole = 'employee' | 'admin';

export type AttendanceEventType = 'punch_in' | 'punch_out';

export type VisitStatus = 'in_progress' | 'completed' | 'cancelled';

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
  /** Horizontal accuracy in meters reported by the device GPS sensor. */
  accuracyMeters: number | null;
}

export interface SyncMetadata {
  /** Client-generated UUID used server-side to prevent duplicate punch requests. */
  idempotencyKey: string;
  /** Client timestamp captured at action time (informational only; never authoritative). */
  clientCapturedAt: string;
  /** Server-generated timestamp assigned on receipt (authoritative). */
  serverRecordedAt: string | null;
  /** Tracks future offline sync queue state. */
  syncState: 'pending' | 'synced' | 'conflict' | 'failed';
}
