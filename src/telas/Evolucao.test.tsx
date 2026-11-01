import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test, vi } from 'vitest'

vi.mock('../dados/historico', () => ({
  useHistorico: () => ({ treinos: [], series: [], exercicios: [], itens: [] }),
  removerTreino: async () => {},
  restaurarTreino: async () => {},
}))

const { default: Evolucao } = await import('./Evolucao')

describe('Evolucao (grupo acessível)', () => {
  test('as abas da tela formam um grupo com nome acessível', () => {
    const html = renderToStaticMarkup(<Evolucao />)
    const abas = html.match(/<div class="abas-treino"[^>]*>/)?.[0]
    expect(abas).toContain('role="group"')
    expect(abas).toContain('aria-label=')
    expect(html).toContain('aria-pressed')
    expect(html).not.toContain('role="tab"')
  })
})
