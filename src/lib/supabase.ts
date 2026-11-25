import { createClient, type PostgrestError } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

if (!url || !key) {
  throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env.local.');
}

// The browser only ever holds the publishable key. Every request runs as the
// signed-in user, so row-level security in the database decides what they see.
export const supabase = createClient(url, key);

/** Turn a database error into a message a staff member can act on. */
export function describeError(error: PostgrestError | Error | null | undefined): string {
  if (!error) return '';
  const pg = error as PostgrestError;
  switch (pg.code) {
    case '42501':
      // RLS / privilege failures. Our own RAISEs already explain themselves.
      return pg.message.startsWith('Your role')
        ? pg.message
        : 'Your role is not allowed to make this change.';
    case '23505':
      return 'That record already exists (duplicate value).';
    case '23503':
      return 'This record is still referenced by other records, or refers to one that does not exist.';
    case '23P01':
      return 'That time range overlaps an existing housing assignment for this animal.';
    case '23514':
      // Business-rule triggers raise readable messages; plain CHECKs do not.
      if (pg.message.startsWith('new row')) {
        return 'One of the values is not allowed. Check dates, amounts and required fields.';
      }
      return pg.hint ? `${pg.message}. ${pg.hint}` : pg.message;
    default:
      return pg.message || String(error);
  }
}
