/**
 * BOOKING BACKEND  –  connection settings for Supabase.
 *
 * The URL and the *anon (public)* key are designed to be public: they are safe to commit. Row Level Security and
 * the database rules protect the data. NEVER put the service-role key, Razorpay secret or any other secret here.
 *
 * Fill these in after creating your Supabase project (see docs/BOOKING_SETUP.md), or set the
 * VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY environment variables at build time.
 * While they are null the booking page shows a clear "not connected yet" notice instead of fake availability.
 */
export const backend = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL as string | undefined) || 'https://yjkgjyzptzdjnydcrulz.supabase.co',
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || 'sb_publishable_A4Ia8O9IYmCUawJHiFxVKA_2sfjDfi6',
}

export const backendReady = Boolean(backend.supabaseUrl && backend.supabaseAnonKey)
