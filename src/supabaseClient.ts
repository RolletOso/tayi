import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

// This browser client only uses the publishable key. Database RLS controls
// which transport records public riders can read and which reports they can submit.
export const supabase = url && key ? createClient(url, key) : null;
