export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, "") ?? "";
export const SUPABASE_PUBLISHABLE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? "";
export const APP_VERSION: string = __APP_VERSION__;

export const configMissing = !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY;
