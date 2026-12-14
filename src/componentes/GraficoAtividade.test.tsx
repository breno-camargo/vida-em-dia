import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { GraficoAtividade } from './GraficoAtividade'

const dados = [
  { data: '01/11', passos: 1234, kcal: 2500, metaPassos: 10000, metaKcal: 3000 },
  { data: '02/11', passos: null, kcal: null, metaPassos: null, metaKcal: null },
]

describe('GraficoAtividade (formato pt-BR e grupo acessível)', () => {
  test('a tabela do <details> separa milhares e preserva o marcador de ausência', () => {
    const html = renderToStaticMarkup(<GraficoAtividade dados={dados} />)
    expect(html).toContain('1.234')
    expect(html).toContain('10.000')
    expect(html).not.toContain('1234')
    expect(html).not.toContain('10000')
    // '—'/'Sem registro' não podem passar por toLocaleString
    expect(html).toContain('Sem registro')
    expect(html).toContain('meta —')
  })

  test('as abas de métrica formam um grupo com nome acessível', () => {
    const html = renderToStaticMarkup(<GraficoAtividade dados={dados} />)
    const abas = html.match(/<div class="abas-treino"[^>]*>/)?.[0]
    expect(abas).toContain('role="group"')
    expect(abas).toContain('aria-label=')
    // controle segmentado: aria-pressed, não role="tab"
    expect(html).toContain('aria-pressed')
    expect(html).not.toContain('role="tab"')
  })
})
