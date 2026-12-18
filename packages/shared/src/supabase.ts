import { createBrowserClient } from '@supabase/ssr';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && key && url.startsWith('http'));

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
  if (!client) client = createBrowserClient(url!, key!);
  return client;
}

export async function supabaseCall<T>(fn: (sb: SupabaseClient) => PromiseLike<{ data: T | null; error: { message?: string } | null }>): Promise<T | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await fn(getSupabase());
    if (error) { console.error(error); return null; }
    return data;
  } catch (e) { console.error(e); return null; }
}
