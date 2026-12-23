/** Configuración leída de variables de entorno de Vite (sin cargar el SDK). */
export const supabaseConfig = {
  url: import.meta.env.VITE_SUPABASE_URL ?? '',
  /** Clave publicable: es segura en el navegador; los permisos los aplica RLS en la base de datos. */
  key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '',
};

/** true cuando las variables VITE_SUPABASE_* están configuradas */
export const isSupabaseConfigured = Boolean(supabaseConfig.url && supabaseConfig.key);
