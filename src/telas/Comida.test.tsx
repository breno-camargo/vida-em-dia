import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test, vi } from 'vitest'
import { criarRegistro } from '../dados/repositorio'
import { dataMedida } from '../dados/medidas'

// O resumo do dia só é observável com dados vindos do banco. Sem jsdom, o
// useLiveQuery nunca resolve na renderização estática: a consulta é respondida
// aqui pelo nome da tabela que ela pede.
const { dados } = vi.hoisted(() => ({ dados: {} as Record<string, unknown> }))
vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: (consulta: () => unknown, _deps?: unknown[], inicial?: unknown) => {
    const fonte = String(consulta)
    for (const tabela of Object.keys(dados)) if (fonte.includes(tabela)) return dados[tabela]
    return inicial
  },
}))
vi.mock('../componentes/PerfilEnergia', () => ({ ResumoEnergia: () => null, PainelEnergia: () => null }))

const { Comida } = await import('./Comida')

const hoje = dataMedida()
const linha = (extra: Record<string, unknown>) => ({ ...criarRegistro(), data: hoje, refeicao: 'Almoço', horario: '12:00', descricao: 'Alimento sintético', precisao: 'exato' as const, kcal: 0, ...extra })

describe('Comida (resumo nutricional do dia)', () => {
  test('nutriente ausente em uma das linhas não aparece como medido no total do dia', () => {
    dados.refeicoes_dia = [linha({ descricao: 'Sem proteína', kcal: 200, carbo_g: 50 }), linha({ descricao: 'Completo', horario: '13:00', kcal: 100, proteina_g: 10, carbo_g: 5, gordura_g: 1, fibra_g: 0 })]
    const html = renderToStaticMarkup(<Comida />)
    const resumo = html.slice(html.indexOf('aria-label="Resumo nutricional do dia"'))
    expect(resumo).toContain('<span>Proteína<strong>—</strong></span>')
    expect(resumo).toContain('<span>Carboidratos<strong>55,0 g</strong></span>')
    expect(resumo).toContain('<span>Gorduras totais<strong>—</strong></span>')
    expect(resumo).toContain('300 <small>kcal</small>')
    // A linha do item e o total da refeição falam a mesma língua do total do dia.
    const refeicao = html.slice(html.indexOf('Total nutricional de Almoço'), html.indexOf('aria-label="Resumo nutricional do dia"'))
    expect(refeicao).toContain('Proteína<strong>—</strong>')
    expect(refeicao).toContain('P — · C 50,0 g')
    expect(refeicao).toContain('P 10,0 g · C 5,0 g · Fibra 0,0 g')
  })

  test('dia com todos os nutrientes informados continua somando', () => {
    dados.refeicoes_dia = [linha({ kcal: 200, proteina_g: 4, carbo_g: 50, gordura_g: 2, fibra_g: 1, acucares_g: 3, sodio_mg: 10 }), linha({ horario: '13:00', kcal: 100, proteina_g: 10, carbo_g: 5, gordura_g: 1, fibra_g: 0, acucares_g: 1, sodio_mg: 5 })]
    const resumo = renderToStaticMarkup(<Comida />)
    expect(resumo.slice(resumo.indexOf('aria-label="Resumo nutricional do dia"'))).toContain('<span>Proteína<strong>14,0 g</strong></span>')
  })
})

