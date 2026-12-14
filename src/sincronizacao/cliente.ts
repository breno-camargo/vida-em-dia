import { createClient } from '@supabase/supabase-js'
import type { User } from '@supabase/supabase-js'
import { PROJETO_SUPABASE_PADRAO } from './projetoSupabase'
// O app publicado acha seu projeto sem variável de ambiente nenhuma, pelo padrão
// de projetoSupabase.ts. O efeito colateral era que supabase nunca ficava null, e
// com ele todo o caminho "sem nuvem" — que App.tsx, estado.ts e
// ContaConfiguracoes.tsx já tratam inteiro: sem tela de login, perfil local
// direto e o aviso "A conexão com a nuvem ainda não foi configurada" — era código
// inalcançável. Quem constrói o app só para o próprio aparelho declara
// VITE_SEM_BACKEND=1 e passa a usar esse caminho de verdade.
const semBackend = ['1','true','sim'].includes(import.meta.env.VITE_SEM_BACKEND?.trim() ?? '')
const url = semBackend ? '' : import.meta.env.VITE_SUPABASE_URL?.trim() || PROJETO_SUPABASE_PADRAO
const chave = semBackend ? '' : import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || 'sb_publishable_oBYB7JoErnVaIkz_NeLSVA_y1_4uJ6X'
export const supabase = url && chave ? createClient(url, chave, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
}) : null
export function removerSessaoLocal(){
 supabase?.auth.stopAutoRefresh()
 if(url){const base=`sb-${new URL(url).hostname.split('.')[0]}-auth-token`;localStorage.removeItem(base);localStorage.removeItem(base+'-code-verifier')}
}

// Mesma chave padrão do SDK. Leitura local: não pede refresh nem validação de rede.
export function sessaoLocal(): { user: User } | null {
 if (!url || typeof localStorage === 'undefined') return null
 try {
  const chaveSessao = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`
  return interpretarSessaoLocal(localStorage.getItem(chaveSessao))
 } catch { return null }
}

export function interpretarSessaoLocal(serializada: string | null): { user: User } | null {
 try {
  const sessao=JSON.parse(serializada ?? 'null')
  // Expiração não elimina acesso aos dados offline; o servidor decide a autorização de rede.
  return sessao?.user && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessao.user.id) ? {user:sessao.user} : null
 }catch{return null}
}
