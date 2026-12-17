import { DEFAULT_TIMEZONE } from '../../packages/shared/src/constants';

/**
 * Returns today's date as YYYY-MM-DD in the given IANA timezone (default: Asia/Kolkata).
 */
export function getTodayDateInTimezone(timeZone: string = DEFAULT_TIMEZONE): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

/**
 * Formats a UTC ISO timestamp as a readable local date and time (e.g., "17 Dec 2026, 08:15 pm").
 */
export function formatDateTime(isoString: string, timeZone: string = DEFAULT_TIMEZONE): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }

  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Formats a UTC ISO timestamp as time only (e.g., "08:15 pm").
 */
export function formatTime(isoString: string, timeZone: string = DEFAULT_TIMEZONE): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }

  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Formats a distance or GPS accuracy reading in meters (switches to km >= 1000 m).
 */
export function formatMeters(meters: number | null | undefined): string {
  if (meters == null || Number.isNaN(meters)) {
    return '—';
  }
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${Math.round(meters * 10) / 10} m`;
}

/**
 * Formats customer name + optional address into a readable place label.
 */
export function formatPlaceLabel(name: string, address?: string | null): string {
  const trimmedAddress = address?.trim();
  return trimmedAddress ? `${name} — ${trimmedAddress}` : name;
}
