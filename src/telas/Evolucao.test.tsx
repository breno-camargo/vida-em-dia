import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Exercicio, SerieTreino, Treino } from '../dados/modelos'

const comum = { user_id: null, criado_em: '2026-10-10T10:00:00Z', atualizado_em: '2026-10-10T10:00:00Z', apagado_em: null }
const vazio = { treinos: [] as Treino[], series: [] as SerieTreino[], exercicios: [] as Exercicio[], itens: [] }
let historico = vazio

vi.mock('../dados/historico', () => ({
  useHistorico: () => historico,
  removerTreino: async () => {},
  restaurarTreino: async () => {},
}))

const { default: Evolucao } = await import('./Evolucao')
afterEach(() => { historico = vazio })

describe('Evolucao (grupo acessível)', () => {
  test('as abas da tela formam um grupo com nome acessível', () => {
    const html = renderToStaticMarkup(<Evolucao />)
    const abas = html.match(/<div class="abas-treino"[^>]*>/)?.[0]
    expect(abas).toContain('role="group"')
    expect(abas).toContain('aria-label=')
    expect(html).toContain('aria-pressed')
    expect(html).not.toContain('role="tab"')
  })

  // O volume ignora aquecimentos; a contagem de séries precisa do mesmo recorte,
  // senão "12 séries" aparece ao lado de um volume de 9 séries.
  test('a contagem de séries exclui o aquecimento e o informa à parte', () => {
    const treino: Treino = { ...comum, id: 't1', data: '2026-10-10', inicio: '2026-10-10T10:00:00Z', fim: '2026-10-10T11:00:00Z', titulo: 'Treino A', observacao: '' }
    const serie = (numero: number, tipo: SerieTreino['tipo']): SerieTreino => ({
      ...comum, id: `s${numero}`, treino_id: 't1', exercicio_id: 'ex1', numero_serie: numero, tipo,
      peso_digitado: 10, peso_total: 10, repeticoes: 10, concluida_em: '2026-10-10T10:30:00Z', recorde: false, modo_carga: 'total',
    })
    historico = { ...vazio, treinos: [treino], series: [...Array.from({ length: 3 }, (_, i) => serie(i + 1, 'aquecimento')), ...Array.from({ length: 9 }, (_, i) => serie(i + 4, 'normal'))] }
    const html = renderToStaticMarkup(<Evolucao />)
    expect(html).toContain('9 séries')
    expect(html).toContain('3 aquecimentos')
    expect(html).not.toContain('12 séries')
  })
})
