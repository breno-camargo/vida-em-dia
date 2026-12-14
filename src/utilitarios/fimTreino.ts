import type { SerieTreino, Treino } from '../dados/modelos'
import { dataLocal } from './data'

export function treinoDeOutroDia(treino: Pick<Treino, 'data'>, agora = Date.now()) {
  return treino.data < dataLocal(new Date(agora))
}

export function fimPelaUltimaSerie(treino: Pick<Treino, 'inicio'>, series: SerieTreino[], agora = Date.now()) {
  const inicio = Date.parse(treino.inicio)
  const horarios = series.filter(s => !s.apagado_em && s.concluida_em).map(s => Date.parse(s.concluida_em!)).filter(t => Number.isFinite(t) && t >= inicio && t <= agora)
  if (!horarios.length) throw new Error('Nenhuma série concluída com horário válido. Continue o treino para revisar antes de finalizar.')
  return new Date(Math.max(...horarios)).toISOString()
}
