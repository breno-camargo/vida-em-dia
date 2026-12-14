import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test, vi } from 'vitest'
import type { Exercicio, SerieTreino, Treino } from '../dados/modelos'

const comum = { user_id: null, criado_em: '2026-10-10T10:00:00Z', atualizado_em: '2026-10-10T10:00:00Z', apagado_em: null }
const exercicio: Exercicio = { ...comum, id: 'ex1', nome: 'Supino', tipo: 'forca', grupo_muscular: 'Peito', equipamento: 'Barra', descanso_padrao_segundos: 90, modo_carga: 'total', peso_barra: 20, nota_fixa: '', como_fazer: '', musculos: '', origem: 'manual' }
const treino: Treino = { ...comum, id: 't1', data: '2026-10-10', inicio: '2026-10-10T10:00:00Z', fim: '2026-10-10T11:00:00Z', observacao: '', titulo: 'Treino A' }
const serie: SerieTreino = { ...comum, id: 's1', treino_id: 't1', exercicio_id: 'ex1', numero_serie: 1, tipo: 'dropset', peso_digitado: 1234, peso_total: 1234, repeticoes: 10, concluida_em: '2026-10-10T10:30:00Z', recorde: false, modo_carga: 'total', reducoes: [{ peso_digitado: 22.5, repeticoes: 8 }] }

vi.mock('../dados/historico', () => ({
  useHistorico: () => ({ treinos: [treino], series: [serie], exercicios: [exercicio], itens: [] }),
}))

const { EvolucaoExercicio } = await import('./EvolucaoExercicio')

describe('EvolucaoExercicio (formato pt-BR e grupo acessível)', () => {
  test('as reduções do drop set usam vírgula decimal e separador de milhar', () => {
    const html = renderToStaticMarkup(<EvolucaoExercicio id="ex1" />)
    expect(html).toContain('22,5 kg')
    expect(html).not.toContain('22.5')
    expect(html).toContain('1.234 kg')
  })

  test('as abas de métrica formam um grupo com nome acessível', () => {
    const html = renderToStaticMarkup(<EvolucaoExercicio id="ex1" />)
    const abas = html.match(/<div class="abas-treino"[^>]*>/)?.[0]
    expect(abas).toContain('role="group"')
    expect(abas).toContain('aria-label=')
    expect(html).not.toContain('role="tab"')
  })
})
