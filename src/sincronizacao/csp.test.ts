import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { PROJETO_SUPABASE_PADRAO } from './projetoSupabase'

// A mesma conferência que scripts/conferir-csp.mjs faz no build, aqui para
// aparecer na suíte: com a CSP aplicada, o connect-src divergir do projeto em uso
// não dá erro nenhum na tela — o navegador bloqueia e a sincronização para calada.
const vercel = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')) as { headers: { headers: { key: string; value: string }[] }[] }
const cabecalhos = vercel.headers.flatMap(h => h.headers)
const csp = cabecalhos.find(h => h.key === 'Content-Security-Policy')
const diretiva = (nome: string) => csp!.value.split(';').map(d => d.trim().split(/\s+/)).find(d => d[0] === nome)?.slice(1) ?? []

test('a CSP é aplicada, não apenas reportada', () => {
  expect(csp, 'o cabeçalho precisa ser Content-Security-Policy').toBeTruthy()
  expect(cabecalhos.some(h => h.key === 'Content-Security-Policy-Report-Only')).toBe(false)
})
test('o connect-src cobre o projeto Supabase que o cliente usa por padrão', () => {
  expect(diretiva('connect-src')).toContain(new URL(PROJETO_SUPABASE_PADRAO).origin)
})
test('o cliente não traz a origem do Supabase escrita à mão', () => {
  // Um segundo literal volta a permitir que a CSP e o cliente divirjam sem que
  // nada acuse: a origem tem um único dono, projetoSupabase.ts.
  const cliente = readFileSync(new URL('./cliente.ts', import.meta.url), 'utf8')
  expect(cliente).toContain('PROJETO_SUPABASE_PADRAO')
  expect(cliente).not.toMatch(/https:\/\/[a-z0-9]+\.supabase\.co/)
})
test('o connect-src não abre wss sem o app usar Realtime', () => {
  // Trocar isto por uma permissão real exige antes um .channel() no código.
  expect(diretiva('connect-src').some(v => v.startsWith('wss://'))).toBe(false)
})
