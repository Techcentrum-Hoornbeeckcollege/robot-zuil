import { ApiError } from '../../api/client';
import type { AdminFieldError } from '../../api/types';

export interface SaveFailure {
  /** Per-field errors, shown next to the field they belong to. */
  errors: AdminFieldError[];
  /**
   * Always set: what went wrong, in Dutch, for the box above the form. It
   * repeats the field errors too, because a field the page does not show
   * (or an error with no field at all) would otherwise be invisible.
   */
  message: string;
}

/** Turns anything a save can throw into something the admin can read. */
export function readSaveFailure(caught: unknown): SaveFailure {
  if (!(caught instanceof ApiError)) {
    return {
      errors: [],
      message: 'Geen verbinding met de server. Er is niets opgeslagen.',
    };
  }

  const errors = parseErrors(caught.body);
  if (errors.length > 0) {
    return {
      errors,
      message: `Niet opgeslagen: ${errors.map((e) => e.message).join(' · ')}`,
    };
  }

  const detail = parseProblemDetail(caught.body);
  const suffix = detail ? ` ${detail}` : '';

  switch (caught.status) {
    case 400:
      return {
        errors,
        message: `De server weigerde de gegevens (fout 400). Er is niets opgeslagen.${suffix}`,
      };
    case 401:
      return { errors, message: 'Je sessie is verlopen. Log opnieuw in.' };
    case 403:
      return { errors, message: `Geen toegang (fout 403).${suffix}` };
    case 429:
      return { errors, message: 'Te veel verzoeken. Wacht even en probeer het opnieuw.' };
    default:
      if (caught.status >= 500) {
        return {
          errors,
          message: `Fout op de server (fout ${caught.status}). Er is niets opgeslagen. Kijk onder Diagnose.${suffix}`,
        };
      }
      return { errors, message: `Opslaan is niet gelukt (fout ${caught.status}).${suffix}` };
  }
}

export function parseErrors(body: string): AdminFieldError[] {
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed === 'object' && parsed !== null && 'errors' in parsed) {
      const errors = (parsed as { errors: unknown }).errors;
      if (Array.isArray(errors)) {
        return errors.filter(
          (e): e is AdminFieldError =>
            typeof e === 'object' &&
            e !== null &&
            typeof (e as AdminFieldError).message === 'string',
        );
      }
    }
  } catch {
    // Not JSON: no field errors.
  }
  return [];
}

/** The text of an ASP.NET problem response (Results.Problem), if that is what came back. */
function parseProblemDetail(body: string): string | null {
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed === 'object' && parsed !== null) {
      const { detail } = parsed as { detail?: unknown };
      if (typeof detail === 'string' && detail.length > 0) {
        return detail;
      }
    }
  } catch {
    // Not JSON.
  }
  return null;
}

/**
 * Why a request that is not a save went wrong (a test, a scan, a command), in
 * Dutch: the server's own message when it sent one, otherwise what the status
 * means. Replaces bare "mislukt" texts that left the admin guessing.
 */
export function describeRequestFailure(caught: unknown): string {
  if (!(caught instanceof ApiError)) {
    return 'Geen verbinding met de server.';
  }

  const errors = parseErrors(caught.body);
  if (errors.length > 0) {
    return errors.map((e) => e.message).join(' · ');
  }

  const detail = parseProblemDetail(caught.body);
  if (detail) {
    return detail;
  }

  if (caught.status === 401) return 'Je sessie is verlopen. Log opnieuw in.';
  if (caught.status === 403) return 'Geen toegang (fout 403).';
  if (caught.status === 429) return 'Te veel verzoeken. Wacht even en probeer het opnieuw.';
  if (caught.status >= 500) return `Fout op de server (fout ${caught.status}). Kijk onder Diagnose.`;
  return `De server gaf fout ${caught.status}.`;
}
