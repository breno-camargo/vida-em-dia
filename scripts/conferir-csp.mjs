// Falha o build quando o projeto Supabase em uso não está no connect-src da CSP.
// Com a CSP aplicada (e não só reportada), essa divergência não dá erro visível:
// o navegador bloqueia a requisição e login e sincronização param em silêncio.
// O vercel.json é um só para Preview e Produção, então um VITE_SUPABASE_URL
// apontando para outro projeto no Preview é exatamente o caso que isto pega.
import { readFile } from 'node:fs/promises'

const raiz = new URL('..', import.meta.url)
const ler = async caminho => readFile(new URL(caminho, raiz), 'utf8')
const problemas = []

const vercel = JSON.parse(await ler('vercel.json'))
const cabecalhos = vercel.headers?.flatMap(h => h.headers ?? []) ?? []
const csp = cabecalhos.find(h => h.key === 'Content-Security-Policy')
const reportOnly = cabecalhos.find(h => h.key === 'Content-Security-Policy-Report-Only')
if (!csp && reportOnly) problemas.push('A CSP está só em Report-Only: nada é bloqueado. Troque a chave para Content-Security-Policy quando quiser aplicá-la.')
if (!csp && !reportOnly) problemas.push('Nenhum cabeçalho de CSP no vercel.json.')

if (csp) {
  const diretivas = new Map(csp.value.split(';').map(d => d.trim()).filter(Boolean).map(d => { const [nome, ...valores] = d.split(/\s+/); return [nome, valores] }))
  const connect = diretivas.get('connect-src')
  if (!connect) problemas.push("A CSP não tem connect-src, então cai no default-src e só 'self' é permitido: nenhuma chamada ao Supabase passa.")

  const fonte = await ler('src/sincronizacao/projetoSupabase.ts')
  const achado = fonte.match(/PROJETO_SUPABASE_PADRAO\s*=\s*'([^']+)'/)
  if (!achado) problemas.push('Não encontrei PROJETO_SUPABASE_PADRAO em src/sincronizacao/projetoSupabase.ts. Se a constante mudou de nome, atualize esta verificação junto.')

  const configurada = process.env.VITE_SUPABASE_URL?.trim()
  const emUso = configurada || achado?.[1]
  if (connect && emUso) {
    const origem = new URL(emUso).origin
    if (!connect.includes(origem)) problemas.push(`O connect-src da CSP não permite ${origem}` +
      (configurada ? ' (vindo de VITE_SUPABASE_URL neste build).' : ' (o padrão de projetoSupabase.ts).') +
      `\n  connect-src atual: ${connect.join(' ')}` +
      '\n  Acrescente a origem ao connect-src do vercel.json antes de publicar, ou o login e a sincronização falharão sem mensagem.')
  }
  // wss:// só é necessário com Supabase Realtime; sem nenhum .channel() no
  // código, deixá-lo aberto é superfície sem uso.
  if (connect?.some(v => v.startsWith('wss://'))) problemas.push('connect-src permite wss:// mas o app não usa Supabase Realtime. Remova, ou passe a usar e apague esta checagem.')
}

if (problemas.length) { console.error('CSP inconsistente:\n- ' + problemas.join('\n- ')); process.exit(1) }
console.log('CSP conferida: connect-src cobre o projeto Supabase em uso.')
