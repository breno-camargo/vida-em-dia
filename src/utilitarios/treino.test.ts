import { expect, test } from 'vitest'
import type { SerieTreino } from '../dados/modelos'
import { caloriasDoTreino, caloriasMusculacao, minutosMusculacao, pesoReducao, validarSerie, MINUTOS_MUSCULACAO_MAXIMO } from './treino'
import { criarRegistro } from '../dados/repositorio'
const serie = (campos: Partial<SerieTreino> = {}): SerieTreino => ({ ...criarRegistro(), treino_id: 't', exercicio_id: 'e', numero_serie: 1, tipo: 'normal', peso_digitado: 100, peso_total: 100, repeticoes: 8, concluida_em: '2026-11-01T10:00:00Z', recorde: false, ...campos })
test('a musculação não cobra os minutos que o cardio do treino já cobrou', () => {
  // 60 min de relógio com 20 min de esteira dentro: a esteira já entra no dia
  // pela própria sessão, com o MET da modalidade. Cobrar os 20 min também a 5,0
  // MET de musculação faturava os mesmos minutos duas vezes.
  expect(minutosMusculacao(60, 20)).toBe(40)
  expect(caloriasDoTreino(80, 60, 20, [serie()])).toBe(caloriasMusculacao(80, 40))
  expect(caloriasDoTreino(80, 60, 20, [serie()])).toBe(267)
  // Antes: 60 min inteiros, 400 kcal — 50 % acima do esforço de musculação real.
  expect(caloriasMusculacao(80, 60)).toBe(400)
  // Cardio maior que o treino (sessão registrada à parte e vinculada depois)
  // não produz minuto negativo.
  expect(minutosMusculacao(30, 45)).toBe(0)
  expect(caloriasDoTreino(80, 30, 45, [serie()])).toBe(0)
})
test('o treino esquecido aberto não vira um gasto absurdo nem trava a finalização', () => {
  // Reaberto 24 h depois: 1440 min de relógio.
  expect(minutosMusculacao(1440, 0)).toBe(MINUTOS_MUSCULACAO_MAXIMO)
  expect(caloriasDoTreino(80, 1440, 0, [serie()])).toBe(1600)
  // Antes: 9600 kcal gravadas no dia sem nenhum aviso.
  expect(caloriasMusculacao(80, 1440)).toBe(9600)
  // No peso máximo aceito na validação, o teto mantém o valor dentro do limite
  // de 10000 que a finalização exige: acima dele, "Confira peso e calorias."
  // aparecia para sempre, e nenhum campo da tela permitia corrigi-lo.
  expect(caloriasDoTreino(500, 1440, 0, [serie()])).toBe(10000)
  expect(caloriasDoTreino(500, 1440, 0, [serie()])! > 10000).toBe(false)
})
test('sem série concluída o treino não gasta nada, e aquecimento sozinho não conta', () => {
  expect(caloriasDoTreino(80, 45, 0, [])).toBe(0)
  expect(caloriasDoTreino(80, 45, 0, [serie({ concluida_em: undefined })])).toBe(0)
  expect(caloriasDoTreino(80, 45, 0, [serie({ tipo: 'aquecimento' })])).toBe(0)
  expect(caloriasDoTreino(80, 45, 0, [serie({ apagado_em: '2026-11-01T11:00:00Z' })])).toBe(0)
  // Mesmo critério do volume: aquecimento mais uma série normal conta.
  expect(caloriasDoTreino(80, 45, 0, [serie({ tipo: 'aquecimento' }), serie({ numero_serie: 2 })])).toBe(300)
})
test('sem peso cadastrado o gasto é desconhecido, não zero', () => {
  // Gravar 0 fazia a sessão inteira desaparecer da conta do dia, indistinguível
  // de ter medido zero, e sem nenhum aviso de que o total estava incompleto.
  expect(caloriasDoTreino(undefined, 45, 0, [serie()])).toBeUndefined()
  expect(caloriasDoTreino(0, 45, 0, [serie()])).toBeUndefined()
  // Sem esforço algum, continua sendo 0 de verdade, não desconhecido.
  expect(caloriasDoTreino(undefined, 45, 0, [])).toBe(0)
})

test('carga fora do passo de 0,25 kg continua editável e reduzível', () => {
  // Importação legada e backup antigo trazem cargas como 24,3 kg. Recusá-las em
  // validarSerie prenderia o usuário num registro que ele não consegue nem
  // corrigir, porque a validação roda antes de qualquer gravação.
  expect(() => validarSerie(serie({ peso_digitado: 24.3, peso_total: 24.3 }))).not.toThrow()
  expect(() => validarSerie(serie({ peso_digitado: 0.1, peso_total: 0.1 }))).not.toThrow()
  // E a redução do drop set devolve carga montável, múltipla do passo.
  expect(pesoReducao(24.3)).toBe(18)
  expect(pesoReducao(24.3) % 0.25).toBe(0)
  // O que ela continua recusando é carga impossível, não carga fora do passo.
  expect(() => validarSerie(serie({ peso_digitado: -1 }))).toThrow('Confira a carga, a barra e as repetições da série.')
  expect(() => validarSerie(serie({ peso_digitado: 2001 }))).toThrow('Confira a carga, a barra e as repetições da série.')
})
