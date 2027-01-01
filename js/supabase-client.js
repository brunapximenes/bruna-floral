/* ============================================================
   supabase-client.js — Inicialização do cliente Supabase
   Requer: config.js carregado antes deste arquivo
   ============================================================ */

const { createClient } = supabase;
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,      // guarda a sessão no navegador
    autoRefreshToken: true,    // renova o token sozinho antes de vencer
    detectSessionInUrl: false,
  },
});

/* Quando a aba volta a ficar visível (computador acordou, trocou de aba),
   garante que a sessão esteja renovada — evita o token vencido derrubar a
   próxima consulta. */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    sb.auth.getSession().catch(() => {});
  }
});

/* Renova a sessão sob demanda. Retorna true se há sessão válida depois. */
async function garantirSessao() {
  try {
    const r = await sb.auth.refreshSession();
    if (r && r.data && r.data.session) return true;
  } catch (_) { /* segue pro getSession */ }
  try {
    const s = await sb.auth.getSession();
    return !!(s && s.data && s.data.session);
  } catch (_) { return false; }
}
