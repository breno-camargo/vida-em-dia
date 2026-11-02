import type { SerieTreino } from '../dados/modelos'
export function cargaTotal(peso: number, modo: 'total' | 'por_lado' | 'peso_corporal' = 'total', barra = 0) {
  if (modo === 'peso_corporal') return 0
  return modo === 'por_lado' ? peso * 2 + barra : peso
}
export function volumeSeries(series: SerieTreino[]) {
  return series.filter(s => s.concluida_em && !s.apagado_em && s.tipo !== 'aquecimento').reduce((total, serie) => total + serie.peso_total * serie.repeticoes + (serie.tipo === 'dropset' ? (serie.reducoes ?? []).reduce((soma, r) => soma + cargaTotal(r.peso_digitado, serie.modo_carga, serie.peso_barra) * r.repeticoes, 0) : 0), 0)
}
export function segundosRestantes(fim: string, agora = Date.now()) { return Math.ceil((Date.parse(fim) - agora) / 1000) }
export function caloriasMusculacao(peso: number, minutos: number) { return Math.round(5 * peso * minutos / 60) }
// Teto de duração da musculação. Um treino aberto de um dia para o outro é
// esquecimento, não esforço: sem teto, um treino reaberto 24 h depois gravava
// 8400 kcal, e acima de ~20 h (menos ainda para quem é mais pesado) as calorias
// passavam do limite aceito na finalização — não havia como finalizar o treino
// sem perdê-lo. Quatro horas é folgado até para sessão longa de força.
export const MINUTOS_MUSCULACAO_MAXIMO = 240
// Minutos cobráveis como musculação. O relógio de parede do treino inclui os
// minutos do cardio feito dentro dele, e esses minutos já são cobrados pela
// própria sessão de cardio, com o MET da modalidade. Contá-los também a 5,0 MET
// de musculação faturava os mesmos minutos duas vezes: 20 min de esteira num
// treino de 60 min inflavam o gasto do dia em 36 %.
export function minutosMusculacao(minutosDoTreino: number, minutosDeCardio = 0) {
  return Math.min(MINUTOS_MUSCULACAO_MAXIMO, Math.max(0, minutosDoTreino - Math.max(0, minutosDeCardio)))
}
// 0 quando nada foi concluído: não houve esforço, e é o mesmo critério do volume.
// undefined quando houve esforço mas falta o peso cadastrado: gravar 0 aí fazia a
// sessão inteira desaparecer da conta do dia, indistinguível de medir zero.
export function caloriasDoTreino(peso: number | undefined, minutosDoTreino: number, minutosDeCardio: number, series: SerieTreino[]) {
  if (!series.some(s => s.concluida_em && !s.apagado_em && s.tipo !== 'aquecimento')) return 0
  if (!peso) return undefined
  return caloriasMusculacao(peso, minutosMusculacao(minutosDoTreino, minutosDeCardio))
}
// O seletor de carga só oferece frações de 0,25 kg, então 75 % de 32,5 kg
// (24,375 kg) é uma carga que ninguém monta na academia e que o próprio app não
// consegue reeditar. Arredondar para baixo mantém a redução sempre mais leve que
// a série e sempre montável; o piso de um passo evita zerar a carga de quem
// treina com pouco peso, e o teto na carga da série cobre o caso em que nem um
// passo cabe abaixo dela.
const PASSO_CARGA = 0.25
export function pesoReducao(peso: number, proporcao = 0.75) {
  if (!(peso > 0)) return 0
  return Math.min(peso, Math.max(1, Math.floor(peso * proporcao / PASSO_CARGA)) * PASSO_CARGA)
}
// Não valida o passo de 0,25 kg de propósito. O seletor de carga só oferece esse
// passo, então carga fora dele só entra por importação legada, backup antigo ou
// sync de outra versão — e recusá-la aqui tornaria essas séries impossíveis de
// EDITAR, inclusive para corrigir a própria carga: validarSerie é chamada antes de
// concluir e de gravar. O usuário ficaria preso a um registro que o app se recusa
// a aceitar e não explica. Quem precisar arredondar tem pesoReducao e o seletor;
// recusar retroativamente exigiria migração, que é decisão de produto, não de
// validação de formulário.
export function validarSerie(serie: SerieTreino) {
  const valida = (peso: number, reps: number) => Number.isFinite(peso) && peso >= 0 && peso <= 2000 && Number.isInteger(reps) && reps >= 1 && reps <= 1000
  if (!valida(serie.peso_digitado, serie.repeticoes) || !Number.isFinite(serie.peso_barra ?? 0) || (serie.peso_barra ?? 0) < 0 || (serie.peso_barra ?? 0) > 100) throw new Error('Confira a carga, a barra e as repetições da série.')
  if (serie.rpe !== undefined && (!Number.isFinite(serie.rpe) || serie.rpe < 1 || serie.rpe > 10)) throw new Error('Use um RPE entre 1 e 10, ou deixe vazio.')
  if (serie.tipo === 'dropset' && (serie.reducoes ?? []).some(r => !valida(r.peso_digitado, r.repeticoes))) throw new Error('Confira as cargas e repetições do drop set.')
}

