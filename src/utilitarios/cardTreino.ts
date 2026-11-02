import type { CardioSessao, Treino } from '../dados/modelos'
import { formatarNomeFicha } from '../dados/fichas'
import { duracaoSessao } from './sessao'
import { metricasAdesivo, type LayoutAdesivo } from './adesivoTreino'
// Sem 'classico'. O modelo nunca chegou à interface — CardCompartilhavel.tsx só
// oferece adesivo, foto e editorial — e o único código que o desenhava,
// criarCardTreino, não tinha chamador de produção nenhum: a tela chama
// criarImagensCardAprovado direto, e esse módulo não tem ramo 'classico'. Era
// um renderizador inteiro de canvas vivo apenas pelos próprios testes, com um
// defeito latente de layout (as linhas de grupo muscular começavam em y=1700 e
// avançavam 40 px, invadindo a régua em y=1780 e o rodapé em y=1840). Acrescentar
// o botão de volta renderizaria o editorial com outro nome.
export type ModeloCard = 'foto' | 'minimalista' | 'adesivo'
export interface DadosCard { volume: number; exercicios: number; series: number; recordes: number; grupos: string[]; repeticoesCorporais?: number; cardio?: CardioSessao }
export interface OpcoesCard { modelo?: ModeloCard; cor?: 'clara' | 'escura'; layout?: LayoutAdesivo; campos?: string[] }
export function textoTreino(treino: Treino, dados: DadosCard) {
  if (dados.cardio) return [formatarNomeFicha(treino.titulo ?? 'Cardio'), ...metricasAdesivo(treino, dados).map(m => `${m.rotulo}: ${m.valor}`), 'Vida em Dia'].join('\n')
  return [`${formatarNomeFicha(treino.titulo ?? 'Treino livre')} · ${new Date(`${treino.data}T12:00:00`).toLocaleDateString('pt-BR')}`,
    `${duracaoSessao(treino)} · ${dados.exercicios} ${dados.exercicios === 1 ? 'exercício' : 'exercícios'} · ${dados.series} séries`,
    ...(dados.volume > 0 ? [`Volume: ${dados.volume.toLocaleString('pt-BR')} kg`] : []),
    ...(dados.repeticoesCorporais ? [`Repetições: ${dados.repeticoesCorporais.toLocaleString('pt-BR')} reps`] : []),
    ...(dados.recordes ? [`${dados.recordes} ${dados.recordes === 1 ? 'novo recorde' : 'novos recordes'}`] : []),
    ...(dados.grupos.length ? [dados.grupos.join(' · ')] : []), 'Vida em Dia'].join('\n')
}
