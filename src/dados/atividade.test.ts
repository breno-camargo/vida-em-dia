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
