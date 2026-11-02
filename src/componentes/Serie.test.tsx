import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { SerieTreino } from '../dados/modelos'
import { Serie } from './Serie'
import { pesoReducao } from '../utilitarios/treino'
const base: SerieTreino = {
  id: 's1', user_id: null, criado_em: '2026-11-01T10:00:00.000Z', atualizado_em: '2026-11-01T10:00:00.000Z', apagado_em: null,
  treino_id: 't1', exercicio_id: 'e1', numero_serie: 1, tipo: 'normal',
  peso_digitado: 22.5, peso_total: 22.5, repeticoes: 12, recorde: false, modo_carga: 'total', peso_barra: 0,
}
const vazio = async () => {}
const montar = (serie: SerieTreino) => renderToStaticMarkup(
  <Serie serie={serie} destaque={false} salvar={vazio} concluir={vazio} desfazer={vazio} aplicarProximas={vazio} remover={vazio} />,
)
describe('Serie', () => {
  // O cabeçalho da tabela de séries é aria-hidden, então o aria-label do botão é
  // a única via pela qual o valor chega a quem usa leitor de tela. Enquanto ele
  // dizia apenas "Selecionar repetições", reps e carga ficavam inacessíveis.
  it('inclui reps e carga no nome acessível dos botões', () => {
    const html = montar(base)
    expect(html).toContain('aria-label="Repetições da série 1: 12. Alterar"')
    expect(html).toContain('aria-label="Carga da série 1: 22,5 kg. Alterar"')
  })
  it('diz o tipo da série em vez de só a letra do botão', () => {
    expect(montar({ ...base, tipo: 'dropset' })).toContain('aria-label="Série 1, tipo drop set. Alterar o tipo"')
  })
  it('formata a carga total em pt-BR', () => {
    const html = montar({ ...base, modo_carga: 'por_lado', peso_digitado: 1234.5, peso_barra: 20 })
    expect(html).toContain('2.489 kg')
    expect(html).not.toContain('2489 kg')
  })
  // O clique em "Adicionar redução sem descanso" não é observável sem DOM, então
  // o arredondamento é verificado na função que o botão usa.
  it('arredonda a redução do drop set ao passo de 0,25 kg do seletor', () => {
    expect(pesoReducao(32.5)).toBe(24.25)
    expect(pesoReducao(22.5)).toBe(16.75)
    expect(pesoReducao(7.5)).toBe(5.5)
    for (const carga of [32.5, 25, 22.5, 7.5, 45, 100.75]) {
      const reducao = pesoReducao(carga)
      expect(reducao * 4 % 1).toBe(0)
      expect(reducao).toBeLessThanOrEqual(carga)
    }
  })
  it('mantém a redução múltipla de 0,75 exata e nunca zera carga pequena', () => {
    expect(pesoReducao(25)).toBe(18.75)
    expect(pesoReducao(45)).toBe(33.75)
    expect(pesoReducao(0.5)).toBe(0.25)
    expect(pesoReducao(0.25)).toBe(0.25)
    expect(pesoReducao(0)).toBe(0)
  })
})
