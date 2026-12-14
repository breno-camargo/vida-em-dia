import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { ValorMedida } from './ValorMedida'

describe('ValorMedida (grupo acessível)', () => {
  test('o alternador Rolar/Digitar expõe role="group" com o aria-label existente', () => {
    const html = renderToStaticMarkup(<ValorMedida campo="peso" valor={77.83} fechar={() => {}} confirmar={() => {}} />)
    const alternador = html.match(/<div class="alternador-seletor"[^>]*>/)?.[0]
    expect(alternador).toContain('role="group"')
    expect(alternador).toContain('aria-label="Modo de seleção"')
    expect(html).toContain('aria-pressed')
    expect(html).not.toContain('role="tab"')
  })
})
