import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test, vi } from 'vitest'
import { criarRegistro } from './repositorio'
import { dataMedida } from './medidas'

// Mesma montagem de Comida.test.tsx: sem jsdom o useLiveQuery não resolve na
// renderização estática, então a consulta é respondida pelo nome da tabela.
const { dados } = vi.hoisted(() => ({ dados: {} as Record<string, unknown> }))
vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: (consulta: () => unknown, _deps?: unknown[], inicial?: unknown) => {
    const fonte = String(consulta)
    for (const tabela of Object.keys(dados)) if (fonte.includes(tabela)) return dados[tabela]
    return inicial
  },
}))
vi.mock('../componentes/PerfilEnergia', () => ({ ResumoEnergia: () => null, PainelEnergia: () => null }))

const { Comida } = await import('../telas/Comida')
const { lerNutrienteOpcional } = await import('./alimentacao')

const hoje = dataMedida()
const linha = (extra: Record<string, unknown>) => ({ ...criarRegistro(), data: hoje, refeicao: 'Almoço', horario: '12:00', descricao: 'Alimento sintético', precisao: 'exato' as const, kcal: 0, ...extra })
const aviso = 'Total parcial: há alimentos sem todos os nutrientes informados.'
const renderizar = () => {
  const html = renderToStaticMarkup(<Comida />)
  return {
    dia: html.slice(html.indexOf('aria-label="Resumo nutricional do dia"')),
    refeicao: html.slice(html.indexOf('Total nutricional de Almoço'), html.indexOf('aria-label="Resumo nutricional do dia"')),
  }
}

describe('Comida: totais que não fecham precisam se declarar parciais', () => {
  test('macro presente em uma linha e ausente na outra avisa total parcial no dia e na refeição', () => {
    // Linha com macros parciais, como chega de backup antigo, legado ou sync de
    // versão anterior: refeicoes_dia só exige data, refeicao, horario, descricao,
    // kcal e precisao.
    dados.refeicoes_dia = [linha({ descricao: 'Parcial', kcal: 200, proteina_g: 12 }), linha({ descricao: 'Completo', horario: '13:00', kcal: 100, proteina_g: 10, carbo_g: 5, gordura_g: 1, fibra_g: 2, acucares_g: 1, sodio_mg: 5 })]
    const { dia, refeicao } = renderizar()
    expect(dia).toContain('<span>Proteína<strong>22,0 g</strong></span>')
    expect(dia).toContain('<span>Carboidratos<strong>—</strong></span>')
    expect(dia).toContain(aviso)
    expect(refeicao).toContain(aviso)
  })

  test('fibra 0 medida ao lado de fibra não informada não soma zero calado', () => {
    // O formulário convertia fibra vazia em 0: o alimento desconhecido entrava com
    // 0 g e o total do dia parecia fechado. Com a ausência preservada, o dia mostra
    // "—" e diz que é parcial.
    dados.refeicoes_dia = [linha({ descricao: 'Fibra medida em 0', kcal: 90, proteina_g: 1, carbo_g: 1, gordura_g: 1, fibra_g: 0 }), linha({ descricao: 'Fibra desconhecida', horario: '13:00', kcal: 150, proteina_g: 2, carbo_g: 2, gordura_g: 2 })]
    const { dia } = renderizar()
    expect(dia).toContain('<span>Fibras<strong>—</strong></span>')
    expect(dia).toContain(aviso)
    // A linha do item continua distinguindo medido de não informado.
    expect(renderToStaticMarkup(<Comida />)).toContain('Fibra 0,0 g')
  })

  test('nutriente que ninguém informou não vira aviso: o travessão já é a resposta inteira', () => {
    dados.refeicoes_dia = [linha({ kcal: 200, proteina_g: 4, carbo_g: 50, gordura_g: 2, fibra_g: 1 }), linha({ horario: '13:00', kcal: 100, proteina_g: 10, carbo_g: 5, gordura_g: 1, fibra_g: 0 })]
    const { dia, refeicao } = renderizar()
    expect(dia).toContain('<span>Sódio<strong>—</strong></span>')
    expect(dia).not.toContain(aviso)
    expect(refeicao).not.toContain(aviso)
  })

  test('dia inteiro completo não ganha aviso', () => {
    dados.refeicoes_dia = [linha({ kcal: 200, proteina_g: 4, carbo_g: 50, gordura_g: 2, fibra_g: 1, acucares_g: 3, sodio_mg: 10 })]
    expect(renderizar().dia).not.toContain(aviso)
  })

  test('campo opcional vazio continua não informado; preenchido inválido avisa', () => {
    expect(lerNutrienteOpcional('', 10000)).toBeUndefined()
    expect(lerNutrienteOpcional('   ', 10000)).toBeUndefined()
    expect(lerNutrienteOpcional('0', 10000)).toBe(0)
    expect(lerNutrienteOpcional('3,5', 10000)).toBe(3.5)
    expect(lerNutrienteOpcional('10001', 10000)).toBeNull()
    expect(lerNutrienteOpcional('abc', 10000)).toBeNull()
    expect(lerNutrienteOpcional('-1', 10000)).toBeNull()
  })
})
