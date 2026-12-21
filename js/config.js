/* ============================================================
   config.js — Configurações do Supabase
   ⚠️  Preencher com os valores reais após criar o projeto no Supabase
       Settings > API > Project URL e anon public key
   ============================================================ */

const SUPABASE_URL      = 'https://jimkkxlrrsjdylrccnpb.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImppbWtreGxycnNqZHlscmNjbnBiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA2MDgzNjAsImV4cCI6MjA5NjE4NDM2MH0.Vjhy8qQlYfQMG7gvaxIVrvsrMhRcRaMV2eMQDvZCyg0';

/* Número de WhatsApp da Bruna (com código do país, sem +, sem espaços) */
const WHATSAPP_NUM = '5581992726432';

/* Monta o número para um link wa.me a partir do telefone salvo do cliente.
   - Se começar com "+", já é internacional (estrangeiro): usa os dígitos como estão.
   - Senão, número brasileiro: exige DDD (10 ou 11 dígitos) e prefixa 55.
   Devolve só os dígitos (ex.: "5581999999999") ou null se não der para montar. */
function _waNumero(raw) {
  const s = (raw || '').trim();
  const d = s.replace(/\D/g, '');
  if (!d) return null;
  if (s.charAt(0) === '+') return d.length >= 8 ? d : null;   // já internacional
  if (d.length === 10 || d.length === 11) return '55' + d;    // brasileiro com DDD
  return null;
}
