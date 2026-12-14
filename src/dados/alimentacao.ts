import type { AlimentoFavorito, ConsumoDiarioMeta, Nutrientes, RefeicaoDia } from './modelos'
import { banco, tabela } from './banco'
import { repositorio } from './repositorio'
import { dataMedida } from './medidas'
import { alimentosComuns } from './alimentosComuns'

// Consolidação somente para apresentação; nunca regrava os snapshots originais.
export function agruparAlimentosRefeicao(registros: RefeicaoDia[]): RefeicaoDia[] {
  const grupos = new Map<string, RefeicaoDia[]>()
  for (const r of registros) {
    const alimento = r.alimento_id ? `id:${r.alimento_id}` : `nome:${(r.alimento_nome ?? r.descricao).trim().toLocaleLowerCase('pt-BR')}`
    const chave = JSON.stringify([r.data, r.refeicao, alimento])
    grupos.set(chave, [...(grupos.get(chave) ?? []), r])
  }
  return [...grupos.values()].map(lista => {
    const total = { ...lista[0] }
    for (const campo of ['kcal', 'quantidade_g', 'proteina_g', 'carbo_g', 'gordura_g', 'fibra_g', 'sodio_mg', 'acucares_g'] as const) {
      if (lista.every(r => r[campo] !== undefined)) total[campo] = lista.reduce((s, r) => s + r[campo]!, 0)
      else delete total[campo]
    }
    return total
  })
}

// Um nutriente só soma quando todas as linhas o têm: tratar ausente como zero
// publicaria como medido um total que ninguém informou.
export function somaNutriente(registros: RefeicaoDia[], campo: keyof Nutrientes) {
  if (!registros.length || registros.some(r => r[campo] === undefined)) return undefined
  return registros.reduce((total, r) => total + r[campo]!, 0)
}

// Campo opcional de nutriente: vazio é "não informei", não zero. null = veio
// preenchido e inválido, para o formulário avisar em vez de gravar NaN.
export function lerNutrienteOpcional(texto: string, maximo: number): number | undefined | null {
  if (!texto.trim()) return undefined
  const valor = lerGramas(texto)
  return !Number.isFinite(valor) || valor < 0 || valor > maximo ? null : valor
}
// O caso perigoso é o nutriente PARCIAL: linha com valor e linha sem na mesma
// soma. somaNutriente devolve undefined e a coluna vira "—", mas as outras
// colunas continuam com cara de total fechado e nada avisa que havia nutriente
// informado fora da conta. Quando nenhuma linha informa, o "—" já é a resposta
// inteira e a nota seria ruído. Mesma ideia da nota de total parcial do Cardio.
export function totalParcial(registros: RefeicaoDia[], campos: readonly (readonly [keyof Nutrientes, string, string])[]) {
  return campos.some(([campo]) => registros.some(r => r[campo] !== undefined) && registros.some(r => r[campo] === undefined))
}

// Sem origem_meta não há como saber se a meta do dia foi digitada ou estimada;
// chamar de "Meta" o que pode ter sido estimativa seria afirmar o que não se sabe.
export function rotuloReferencia(origem?: ConsumoDiarioMeta['origem_meta']) {
  if (origem === 'manual') return { titulo: 'Meta', atingida: 'Meta atingida', acima: ' kcal acima da meta' }
  if (origem === 'manutencao') return { titulo: 'Referência estimada de manutenção', atingida: 'Referência atingida', acima: ' kcal acima da referência' }
  return { titulo: 'Referência registrada', atingida: 'Referência atingida', acima: ' kcal acima da referência' }
}

// Alimentos mais usados primeiro; sem uso, ordem alfabética estável.
export function ordemAlimentos(a: { nome: string; vezes_usado?: number }, b: { nome: string; vezes_usado?: number }) {
  return (b.vezes_usado ?? 0) - (a.vezes_usado ?? 0) || a.nome.localeCompare(b.nome, 'pt-BR')
}

export async function alterarVisibilidadeAlimentosComuns(id?: string) {
  if (id && !alimentosComuns.some(a => a.id === id)) throw new Error('Alimento não encontrado.')
  const repo = repositorio('configuracoes')
  return banco.transaction('rw', tabela('configuracoes'), async () => {
    const config = (await repo.listar()).find(c => c.chave === 'principal')
    if (!config) throw new Error('Configuração não encontrada.')
    await repo.salvar({ ...config, alimentos_comuns_ocultos: id ? [...new Set([...(config.alimentos_comuns_ocultos ?? []), id])] : [] })
  })
}

export async function excluirAlimentoPessoal(id: string) {
  const alimentos = repositorio('alimentos_favoritos'), refeicoes = repositorio('refeicoes_dia')
  return banco.transaction('rw', tabela('alimentos_favoritos'), tabela('refeicoes_dia'), async () => {
    const alimento = await alimentos.obter(id)
    if (!alimento || alimento.apagado_em || alimento.eliminado_em) throw new Error('Alimento não encontrado.')
    // Desvincula o cadastro sem alterar os snapshots, inclusive os removidos.
    // Assim, exportar backup sem o alimento excluído preserva suas refeições.
    const vinculadas = await tabela('refeicoes_dia').where('alimento_id').equals(id).filter(r => r.user_id === alimento.user_id && !r.eliminado_em).toArray()
    for (const registro of vinculadas) {
      delete registro.alimento_id
      await refeicoes.salvar(registro)
    }
    await alimentos.apagar(id)
  })
}

export async function salvarRefeicaoCompleta(registros: RefeicaoDia[], anteriores?: RefeicaoDia[]) {
  if (!registros.length && !anteriores?.length) throw new Error('Adicione pelo menos um alimento.')
  const primeiro = registros[0] ?? anteriores![0]
  if (!primeiro.refeicao.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(primeiro.data) || dataMedida(new Date(`${primeiro.data}T12:00:00`)) !== primeiro.data || primeiro.data > dataMedida()) throw new Error('Confira a data e a refeição.')
  for (const item of registros) {
    if (item.data !== primeiro.data || item.refeicao !== primeiro.refeicao || !item.descricao.trim() || item.apagado_em || (!item.quantidade_g && !anteriores?.some(r => r.id === item.id && r.quantidade_g === undefined && r.kcal === item.kcal))) throw new Error('Confira os alimentos da refeição.')
    calcularPorcao(item, item.quantidade_g ?? 1, item.quantidade_g ?? 1)
  }
  const repo = repositorio('refeicoes_dia')
  const alimentos = repositorio('alimentos_favoritos')
  return banco.transaction('rw', tabela('refeicoes_dia'), tabela('alimentos_favoritos'), async () => {
    if (anteriores) {
      if (!anteriores.length) throw new Error('Reabra a refeição.')
      const origem = anteriores[0]
      const atuais = (await repo.listar()).filter(r => r.data === origem.data && r.refeicao === origem.refeicao)
      if (atuais.length !== anteriores.length || anteriores.some(r => !atuais.some(a => a.id === r.id && JSON.stringify(a) === JSON.stringify(r)))) throw new Error('A refeição mudou. Reabra a edição.')
      for (const antigo of anteriores) if (!registros.some(r => r.id === antigo.id)) await repo.apagar(antigo.id)
    }
    for (const registro of registros) {
      if (await repo.obter(registro.id) && !anteriores?.some(r => r.id === registro.id)) throw new Error('Este registro já foi salvo.')
      const snapshot = { ...registro }
      if (snapshot.alimento_id) {
        const alimento = await alimentos.obter(snapshot.alimento_id)
        if (!alimento || alimento.apagado_em || alimento.eliminado_em) delete snapshot.alimento_id
      }
      await repo.salvar(snapshot)
    }
    // Um uso por linha gravada agora: na edição, as linhas que já existiam não
    // contam de novo, senão reabrir e salvar a mesma refeição infla a ordenação.
    const jaContadas = new Set((anteriores ?? []).map(r => r.id))
    for (const registro of registros) {
      if (!registro.alimento_id || jaContadas.has(registro.id)) continue
      const alimento = await alimentos.obter(registro.alimento_id)
      if (!alimento || alimento.apagado_em || alimento.eliminado_em) continue
      await alimentos.salvar({ ...alimento, vezes_usado: (alimento.vezes_usado ?? 0) + 1 })
    }
  })
}

export function nomeAlimento(alimento: { nome: string; marca?: string }) {
  return alimento.marca ? `${alimento.nome} · ${alimento.marca}` : alimento.nome
}

export async function salvarAlimentoPessoal(alimento: AlimentoFavorito, anterior?: AlimentoFavorito) {
  const repo = repositorio('alimentos_favoritos')
  return banco.transaction('rw', tabela('alimentos_favoritos'), async () => {
    const atual = await repo.obter(alimento.id)
    if (anterior && (!atual || atual.apagado_em || atual.eliminado_em || JSON.stringify(atual) !== JSON.stringify(anterior))) throw new Error('O alimento mudou. Reabra a edição para continuar.')
    if (!anterior && atual) throw new Error('Este alimento já existe. Reabra a edição.')
    await repo.salvar(alimento)
  })
}

export function lerGramas(texto: string) {
  if (!/^\d+(?:[.,]\d{1,3})?$/.test(texto.trim())) return NaN
  return Number(texto.trim().replace(',', '.'))
}

// Mantém precisão nos dados; arredondamento visual pertence à apresentação.
export function calcularPorcao(nutrientes: Nutrientes, base: number, quantidade: number): Nutrientes {
  if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(quantidade) || quantidade <= 0 || quantidade > 20000) throw new Error('Porção inválida.')
  const resultado: Nutrientes = { kcal: 0 }
  for (const campo of ['kcal', 'proteina_g', 'carbo_g', 'gordura_g', 'fibra_g', 'sodio_mg', 'acucares_g'] as const) {
    const valor = nutrientes[campo]
    if (valor === undefined) continue
    if (!Number.isFinite(valor) || valor < 0) throw new Error('Nutriente inválido.')
    const convertido = Math.round(valor * quantidade / base * 1e6) / 1e6
    // O fator de precisão estoura antes do produto: sem conferir a saída, uma
    // porção de referência minúscula gravaria Infinity como se fosse medida.
    if (!Number.isFinite(convertido)) throw new Error(`Não foi possível calcular ${campo}: confira a porção de referência do alimento e o valor do rótulo.`)
    resultado[campo] = convertido
  }
  return resultado
}
