import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { metasCaloriasSeparadas } from './atividade'
const config = (metas_calorias_separadas: boolean | undefined, util: number, fds: number) =>
  ({ metas_calorias_separadas, meta_calorias_gastas_util: util, meta_calorias_gastas_fds_feriado: fds })
describe('metasCaloriasSeparadas', () => {
  it('respeita a escolha salva', () => {
    expect(metasCaloriasSeparadas(config(true, 400, 400))).toBe(true)
    expect(metasCaloriasSeparadas(config(false, 400, 600))).toBe(false)
  })
  // Dados anteriores à opção não têm o flag. Quem já tinha metas diferentes
  // escolheu, na prática, metas separadas; ConfigurarAtividade sempre deduziu
  // assim e salvarAtividade grava a meta de fim de semana nesses dias.
  it('deduz dos valores quando a opção nunca foi salva', () => {
    expect(metasCaloriasSeparadas(config(undefined, 400, 600))).toBe(true)
    expect(metasCaloriasSeparadas(config(undefined, 400, 400))).toBe(false)
  })
  // O cartão de hoje lia o flag cru: num fim de semana de dados antigos ele
  // mostrava a meta de dia útil enquanto a tela de configuração dizia "separadas"
  // e o registro do dia guardava a de fim de semana.
  it('é a única fonte da decisão nas telas', () => {
    const fonte = readFileSync(new URL('../componentes/AtividadeHoje.tsx', import.meta.url), 'utf8')
    expect(fonte).toContain('metasCaloriasSeparadas(config)')
    expect(fonte).not.toContain('config.metas_calorias_separadas&&')
  })
})
// Sem jsdom não há como renderizar AtividadeHoje (useLiveQuery devolve undefined
// e o componente sai em null), então o que se pode fixar é a origem de cada
// valor no código — como o teste acima já faz para metasCaloriasSeparadas.
describe('AtividadeHoje: uma só meta por dia na tela', () => {
  // metaKcal ignorava o valor gravado no dia e usava a configuração viva: o
  // cartão dizia "Meta: 700" enquanto o gráfico e o contador "X de 7 dias"
  // comparavam o mesmo dia com os 300 gravados, contra a promessa da própria
  // tela ("Metas já registradas no histórico ficam preservadas").
  it('o cartão de calorias lê a meta gravada, igual a passos, gráfico e contador', () => {
    const fonte = readFileSync(new URL('../componentes/AtividadeHoje.tsx', import.meta.url), 'utf8')
    expect(fonte).toContain('const metaPassos=registro?.meta_passos_aplicada??')
    expect(fonte).toContain('const metaKcal=registro?.meta_calorias_gastas_aplicada??')
    expect(fonte).not.toContain('O resumo de hoje acompanha ajustes da meta')
  })
  // O aviso de total parcial era concatenado sem olhar o modo e só enxergava o
  // cardio; a decisão passou para totalParcialDoDia, que resolve o modo do dia.
  it('o aviso de total parcial vem do domínio, não do modo cru da configuração', () => {
    const fonte = readFileSync(new URL('../componentes/AtividadeHoje.tsx', import.meta.url), 'utf8')
    expect(fonte).toContain("modoGasto==='total_manual'")
    expect(fonte).not.toContain("config.modo_calorias_gastas==='total_manual'")
    expect(fonte).not.toContain('calorias_estimadas===undefined')
  })
})
