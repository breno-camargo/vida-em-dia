import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import type { Exercicio } from '../dados/modelos'
import { useFiltroExercicios } from './FiltrosExercicios'

const comum = { user_id: null, criado_em: '2026-10-10T10:00:00Z', atualizado_em: '2026-10-10T10:00:00Z', apagado_em: null }
const exercicio: Exercicio = { ...comum, id: 'ex1', nome: 'Supino', tipo: 'forca', grupo_muscular: 'Peito', equipamento: 'Barra', descanso_padrao_segundos: 90, modo_carga: 'total', peso_barra: 20, nota_fixa: '', como_fazer: '', musculos: '', origem: 'manual' }

// O hook devolve JSX; um hospedeiro mínimo basta para observar a marcação.
function Hospedeiro() {
  const { filtros } = useFiltroExercicios([exercicio], '')
  return filtros
}

describe('FiltrosExercicios (grupos acessíveis)', () => {
  test('as abas de catálogo expõem role="group" para que o aria-label não seja descartado', () => {
    const html = renderToStaticMarkup(<Hospedeiro />)
    const abas = html.match(/<div class="abas-catalogo"[^>]*>/)?.[0]
    expect(abas).toContain('role="group"')
    expect(abas).toContain('aria-label="Filtrar exercícios"')
    expect(html).not.toContain('role="tab"')
  })
})
