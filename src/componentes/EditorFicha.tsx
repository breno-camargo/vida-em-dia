import { recolherDetalhesSuavemente } from '../utilitarios/enquadrarDetalhes'
import { exerciciosDisponiveis } from '../dados/duplicatasExercicios'
import { SelecionarSeries } from './SelecionarSeries'
import { useCallback, useDeferredValue, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Painel } from './Painel'
import { ListaExercicios } from './ListaExercicios'
import type { Exercicio, Ficha, FichaExercicio } from '../dados/modelos'
import { criarRegistro } from '../dados/repositorio'
import { formatarNomeFicha, salvarFicha } from '../dados/fichas'
import { MiniaturaExercicio } from './MiniaturaExercicio'
import { ChevronDown } from 'lucide-react'
import { AjudaExercicio } from './AjudaExercicio'
import { EditorExercicio } from './EditorExercicio'
import { SelecionarDescanso } from './SelecionarDescanso'
import { useConfirmacao } from '../hooks/useConfirmacao'
export function EditorFicha({ ficha, iniciais, exercicios, fechar }: { ficha: Ficha; iniciais: FichaExercicio[]; exercicios: Exercicio[]; fechar: () => void }) {
  const formularioId = useId()
  const formularioRef = useRef<HTMLFormElement>(null)
  const buscaRef = useRef<HTMLInputElement>(null)
  const acoes = useRef(new Map<string, HTMLDivElement>())
  const foco = useRef<{ id: string; direcao: number } | null>(null)
  const voltarAoTopo = useRef(false)
  const [nome, definirNome] = useState(ficha.nome)
  const [itens, definirItens] = useState(iniciais)
  const [busca, definirBusca] = useState('')
  const buscaFiltrada = useDeferredValue(busca)
  const [erro, definirErro] = useState('')
  const [aviso, definirAviso] = useState('')
  const [salvando, definirSalvando] = useState(false)
  const [ajuda, definirAjuda] = useState<Exercicio | null>(null)
  const [edicao, definirEdicao] = useState<Exercicio | null>(null)
  const disponiveis = useMemo(() => exerciciosDisponiveis(exercicios, itens.map(i => i.exercicio_id)), [exercicios, itens])
  const adicionarVarios = useCallback((novos: Exercicio[]) => {
    voltarAoTopo.current = true
    definirItens(atuais => [...atuais, ...novos.filter(ex => !atuais.some(i => i.exercicio_id === ex.id)).map((ex, indice) => ({ ...criarRegistro(ficha.user_id), ficha_id: ficha.id, exercicio_id: ex.id, ordem: atuais.length + indice, series_planejadas: 3, descanso_segundos: ex.descanso_padrao_segundos }))])
  }, [ficha.id, ficha.user_id])
  useLayoutEffect(() => {
    if (!voltarAoTopo.current) return
    voltarAoTopo.current = false
    formularioRef.current?.closest('.conteudo-modal')?.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }, [itens])
  const adicionar = useCallback((ex: Exercicio) => adicionarVarios([ex]), [adicionarVarios])
  const alterar = (id: string, dados: Partial<FichaExercicio>) => definirItens(itens.map(item => item.id === id ? { ...item, ...dados } : item))
  const nomeItem = (item: FichaExercicio) => exercicios.find(ex => ex.id === item.exercicio_id)?.nome ?? 'Exercício removido'
  const mover = (indice: number, direcao: number) => {
    const novos = [...itens]; [novos[indice], novos[indice + direcao]] = [novos[indice + direcao], novos[indice]]
    foco.current = { id: itens[indice].id, direcao }
    definirAviso(`${nomeItem(itens[indice])} agora na posição ${indice + direcao + 1} de ${novos.length}.`)
    definirItens(novos)
  }
  const retirar = (indice: number) => {
    const vizinho = itens[indice + 1] ?? itens[indice - 1], restantes = itens.length - 1
    foco.current = { id: vizinho?.id ?? '', direcao: 0 }
    definirAviso(`${nomeItem(itens[indice])} retirado da ficha. ${restantes} ${restantes === 1 ? 'exercício' : 'exercícios'} na lista.`)
    definirItens(itens.filter((_, i) => i !== indice))
  }
  // Subir/Descer ficam disabled nos extremos e Retirar desmonta o item: nos dois
  // casos o navegador joga o foco no <body> e, dentro do diálogo modal, o Tab
  // seguinte recomeça do primeiro controle do painel.
  useLayoutEffect(() => {
    const pedido = foco.current
    if (!pedido) return
    foco.current = null
    const caixa = acoes.current.get(pedido.id)
    const botoes = caixa?.querySelectorAll<HTMLButtonElement>('button')
    const alvo = pedido.direcao ? botoes?.[pedido.direcao < 0 ? 0 : 1] : undefined
    const destino = alvo && !alvo.disabled ? alvo : (caixa?.closest('details')?.querySelector<HTMLElement>('summary') ?? buscaRef.current)
    destino?.focus()
  }, [itens])
  const inicio = useRef(JSON.stringify({ nome: ficha.nome, itens: iniciais }))
  const { confirmar, dialogo } = useConfirmacao()
  const solicitarFechamento = async () => {
    if (salvando) return
    if (JSON.stringify({ nome, itens }) === inicio.current || await confirmar('A ficha ainda não foi salva. Deseja sair sem salvar o nome, os exercícios e a ordem?', 'Descartar alterações')) fechar()
  }
  return <Painel titulo={ficha.nome ? 'Editar ficha' : 'Nova ficha'} fechar={() => void solicitarFechamento()} acao={<button type="submit" form={formularioId} disabled={salvando} className="botao-principal salvar-cabecalho">{salvando ? 'Salvando…' : 'Salvar'}</button>}><form ref={formularioRef} id={formularioId} className="formulario" onSubmit={async e => {
    e.preventDefault(); definirSalvando(true); definirErro('')
    try { await salvarFicha({ ...ficha, nome }, itens); fechar() }
    catch (error) { definirErro(error instanceof Error ? error.message : 'Não foi possível salvar a ficha.') }
    finally { definirSalvando(false) }
  }}>
    <label>Nome da ficha<input required autoCapitalize="sentences" value={nome} onChange={e => definirNome(e.target.value)} onBlur={() => definirNome(formatarNomeFicha(nome))} placeholder="A · Peito e tríceps" /></label>
    {itens.map((item, indice) => <details className="item-ficha exercicio-recolhivel" key={item.id}><summary onClick={recolherDetalhesSuavemente} className="cabecalho-exercicio"><MiniaturaExercicio id={item.exercicio_id} nome={exercicios.find(ex => ex.id === item.exercicio_id)?.nome} abrir={() => definirAjuda(exercicios.find(ex => ex.id === item.exercicio_id) ?? null)} /><span className="resumo-exercicio"><strong>{indice + 1}. {exercicios.find(ex => ex.id === item.exercicio_id)?.nome ?? 'Exercício removido'}</strong><small>{exercicios.find(ex => ex.id === item.exercicio_id)?.tipo === 'cardio' ? 'Cardio · duração registrada durante o treino' : `${item.series_planejadas} séries · ${item.descanso_segundos ?? 90} s de descanso`}</small></span><ChevronDown className="seta-exercicio" size={20} aria-hidden="true" /></summary><div className="conteudo-exercicio">
      {exercicios.find(ex => ex.id === item.exercicio_id)?.tipo !== 'cardio' && <><SelecionarSeries valor={item.series_planejadas} confirmar={series_planejadas => alterar(item.id, { series_planejadas })} />
      <SelecionarDescanso valor={item.descanso_segundos ?? 90} confirmar={async descanso_segundos => { alterar(item.id, { descanso_segundos }) }} /></>}
      <div className="acoes" ref={no => { if (no) acoes.current.set(item.id, no); else acoes.current.delete(item.id) }}><button type="button" disabled={indice === 0} onClick={() => mover(indice, -1)} aria-label="Mover exercício para cima">Subir</button><button type="button" disabled={indice === itens.length - 1} onClick={() => mover(indice, 1)} aria-label="Mover exercício para baixo">Descer</button><button type="button" onClick={() => retirar(indice)}>Retirar</button></div>
    </div></details>)}
    <p role="status" className="sr-only">{aviso}</p>
    <label>Buscar para adicionar<input ref={buscaRef} value={busca} onChange={e => definirBusca(e.target.value)} placeholder="Nome do exercício" /></label>
    <ListaExercicios abrirDetalhes={definirAjuda} exercicios={disponiveis} busca={buscaFiltrada} adicionarVarios={adicionarVarios} adicionar={adicionar} />
    {erro && <p className="erro" role="alert">{erro}</p>}
    <small>Durante o treino, você poderá alterar o planejamento só daquele dia.</small>
  </form>
    {dialogo}
    {ajuda && <AjudaExercicio exercicio={ajuda} online={navigator.onLine} fechar={() => definirAjuda(null)} editar={() => { definirEdicao(ajuda); definirAjuda(null) }} />}
    {edicao && <EditorExercicio exercicio={edicao} fechar={() => definirEdicao(null)} />}
  </Painel>
}
