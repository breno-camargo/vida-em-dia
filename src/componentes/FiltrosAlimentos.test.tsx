import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { FiltrosAlimentos } from './FiltrosAlimentos'

describe('FiltrosAlimentos (grupos acessíveis)', () => {
  test('abas e tipos expõem role="group" para que o aria-label não seja descartado', () => {
    const html = renderToStaticMarkup(<FiltrosAlimentos filtro="tipo" definirFiltro={() => {}} tipo="" definirTipo={() => {}} />)
    const abas = html.match(/<div class="abas-catalogo"[^>]*>/)?.[0]
    expect(abas).toContain('role="group"')
    expect(abas).toContain('aria-label="Filtrar alimentos"')
    const tipos = html.match(/<div class="musculos-catalogo"[^>]*>/)?.[0]
    expect(tipos).toContain('role="group"')
    expect(tipos).toContain('aria-label="Tipos de alimentos"')
    expect(html).not.toContain('role="tab"')
  })
})
