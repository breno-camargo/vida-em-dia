import { enquadrarDetalhes, recolherDetalhesSuavemente, recolherSecaoSuavemente } from '../utilitarios/enquadrarDetalhes'
import { useConfirmacao } from '../hooks/useConfirmacao'
import { useEstadoTemporario } from '../hooks/useEstadoTemporario'
import { exerciciosDisponiveis } from '../dados/duplicatasExercicios'
import { CardioNoTreino } from '../componentes/CardioNoTreino'
import { EditorCardio } from '../componentes/EditorCardio'
import { novoCardio } from '../dados/cardio'
import { ListaExercicios } from '../componentes/ListaExercicios'
import { AguaHoje } from '../componentes/AguaHoje'
import { ConfigurarAgua } from '../componentes/ConfigurarAgua'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { banco, tabela } from '../dados/banco'
import { criarRegistro, repositorio } from '../dados/repositorio'
import { completarCardioDaFicha, cancelarTreino, descartarTreinoLivreVazio, adicionarExercicio, concluirSerie, ultimasSeries, maiorCarga, aplicarValoresProximas } from '../dados/treinos'
import { formatarNomeFicha, salvarFicha } from '../dados/fichas'
import { planejamentoDoTreino } from '../dados/planejamentoTreino'
import type { Exercicio, SerieTreino } from '../dados/modelos'
import { cargaTotal, validarSerie, volumeSeries } from '../utilitarios/treino'
import { Descanso } from '../componentes/Descanso'
import { Serie } from '../componentes/Serie'
import { ResumoTreino } from '../componentes/ResumoTreino'
import { AjudaExercicio } from '../componentes/AjudaExercicio'
import { EditorExercicio } from '../componentes/EditorExercicio'
import { useTelaLigada } from '../hooks/useTelaLigada'
import { MiniaturaExercicio } from '../componentes/MiniaturaExercicio'
import { ChevronDown, Plus, ClipboardPlus, MessageSquare, ArrowLeft, Smartphone, Check, Trophy, X, Pencil, BookOpen } from 'lucide-react'
import { SelecionarDescanso } from '../componentes/SelecionarDescanso'
import { salvarDescansoExercicio } from '../dados/descanso'
import { Painel } from '../componentes/Painel'
import { recordesDoTreino } from '../dados/historico'
import { useReservaAcoes } from '../hooks/useReservaAcoes'

export function ModoTreino({ id, online, fechar, abrirResumo = false, concluido }: { id: string; online: boolean; fechar: () => void; abrirResumo?: boolean; concluido: (id: string) => void }) {
 const { confirmar, dialogo } = useConfirmacao()
  const descarte = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    clearTimeout(descarte.current)
    return () => { descarte.current = setTimeout(() => { void descartarTreinoLivreVazio(id).catch(() => undefined) }, 0) }
  }, [id])
  const [cardioAberto, definirCardioAberto] = useState(false)
  const [nomeAberto, definirNomeAberto] = useState(false)
  const [nomeTreino, definirNomeTreino] = useState('')
  const adicaoExercicio = useRef<HTMLDetailsElement>(null)
  const voltarBusca = useRef(false)
  const acompanharExercicio = useRef<{ id: string; ordem: number } | null>(null)
  const cards = useRef(new Map<string, HTMLDetailsElement>())
  const avisosRecordes = useRef(new Set<string>())
  const [avisoRecorde, definirAvisoRecorde] = useState<Record<string, { nome: string; marcas: string[] }>>({})
  // A observação precisa de estado local. Controlada direto pelo liveQuery, cada
  // tecla ligava `ocupado` de forma síncrona, o React restaurava o valor antigo no
  // DOM antes da gravação resolver, o cursor saltava para o fim e teclas se
  // perdiam. A ressincronização por atualizado_em é a mesma de Serie.tsx.
  const [observacao, definirObservacao] = useState('')
  const [versaoObservacao, definirVersaoObservacao] = useState('')
  const gravarObservacao = useRef<ReturnType<typeof setTimeout> | null>(null)
  const textoObservacao = useRef('')
  const treino = useLiveQuery(() => tabela('treinos').get(id), [id])
  if (treino && versaoObservacao !== treino.atualizado_em) {
    definirVersaoObservacao(treino.atualizado_em)
    // Não sobrescreve o que está sendo digitado agora: só adota o valor do banco
    // quando não há gravação pendente deste aparelho.
    if (gravarObservacao.current === null) definirObservacao(treino.observacao)
  }
  const itens = useLiveQuery(() => tabela('treino_exercicios').where('treino_id').equals(id).filter(e => !e.apagado_em).sortBy('ordem'), [id])
  const series = useLiveQuery(() => tabela('series_treino').where('treino_id').equals(id).filter(s => !s.apagado_em).sortBy('numero_serie'), [id])
  const exercicios = useLiveQuery(() => repositorio('exercicios').listar())
  const peso = useLiveQuery(() => tabela('medidas_corporais').filter(m => !m.apagado_em && Boolean(m.peso)).sortBy('data').then(m => m.at(-1)?.peso))
  const comparacao = useLiveQuery(async () => {
    if (!treino?.ficha_id) return undefined
    const anteriores = await tabela('treinos').where('ficha_id').equals(treino.ficha_id).filter(t => Boolean(t.fim) && !t.apagado_em && t.id !== id).sortBy('inicio')
    const ultimo = anteriores.at(-1)
    return ultimo ? { volume: volumeSeries(await tabela('series_treino').where('treino_id').equals(ultimo.id).toArray()) } : undefined
  }, [treino?.ficha_id, id])
  const [resumo, definirResumo] = useState(abrirResumo)
  const mostrarResumo = () => { definirResumo(true); window.scrollTo({ top: 0 }) }
  const [perguntarFinalizacao, definirPerguntarFinalizacao] = useState(false)
  const [ajuda, definirAjuda] = useState<Exercicio | null>(null)
  const [edicao, definirEdicao] = useState<Exercicio | null>(null)
  const [busca, definirBusca] = useState('')
  const [aguaAberta, definirAguaAberta] = useState(false)
  const [erro, definirErro] = useState('')
  useEffect(() => { let ativo = true; void completarCardioDaFicha(id).catch(() => { if (ativo) definirErro('Não foi possível carregar o cardio da ficha.') }); return () => { ativo = false } }, [id])
  const [ocupado, definirOcupado] = useState(false)
  useLayoutEffect(() => {
    if (!voltarBusca.current || ocupado || !adicaoExercicio.current?.open) return
    voltarBusca.current = false
    const campo = adicaoExercicio.current.querySelector('summary')
    const area = adicaoExercicio.current.closest('main#conteudo')
    if (campo && area) area.scrollTo({ top: area.scrollTop + campo.getBoundingClientRect().top - area.getBoundingClientRect().top - 12, behavior: 'instant' })
  }, [itens, ocupado])
  useLayoutEffect(() => {
    const movido = acompanharExercicio.current
    if (!movido || ocupado || !itens?.some(item => item.id === movido.id && item.ordem === movido.ordem)) return
    acompanharExercicio.current = null
    const card = cards.current.get(movido.id)
    const area = card?.closest<HTMLElement>('main#conteudo')
    if (!card || !area) return
    const quadro = requestAnimationFrame(() => {
      if (!card.isConnected) return
      area.scrollTo({ top: area.scrollTop + card.getBoundingClientRect().top - area.getBoundingClientRect().top - 12, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    })
    return () => cancelAnimationFrame(quadro)
  }, [itens, ocupado])
  const [removido, definirRemovido] = useEstadoTemporario<{ desfazer: () => Promise<void> } | null>(null)
  const [nomeFicha, definirNomeFicha] = useState('')
  const tela = useTelaLigada()
  const raizTreino = useRef<HTMLElement>(null)
  const acoesTreino = useRef<HTMLDivElement>(null)
  useReservaAcoes(raizTreino, acoesTreino, !!treino && !!itens && !!series && !!exercicios && !resumo && !treino.fim)
  const gruposSeries = useMemo(() => {
    const grupos = new Map<string, SerieTreino[]>()
    for (const serie of series ?? []) {
      const grupo = grupos.get(serie.exercicio_id)
      if (grupo) grupo.push(serie); else grupos.set(serie.exercicio_id, [serie])
    }
    return grupos
  }, [series])
  const exerciciosPorId = useMemo(() => new Map((exercicios ?? []).map(ex => [ex.id, ex])), [exercicios])
  // exerciciosDisponiveis ordena e desduplica o catalogo inteiro (centenas de itens).
  // Chamado direto no JSX, refazia esse trabalho a cada tecla da busca e a cada
  // série concluída. O hook fica aqui porque o retorno antecipado está abaixo.
  const disponiveis = useMemo(() => exerciciosDisponiveis(exercicios ?? [], (itens ?? []).map(i => i.exercicio_id)), [exercicios, itens])
  const executar = async (acao: () => Promise<void>) => {
    definirErro(''); definirOcupado(true)
    try { await acao() } catch (error) { definirErro(error instanceof Error ? error.message : 'Não foi possível salvar. Tente novamente.') }
    finally { definirOcupado(false) }
  }
  const salvarObservacao = async (texto = observacao) => {
    if (gravarObservacao.current !== null) { clearTimeout(gravarObservacao.current); gravarObservacao.current = null }
    const atual = await tabela('treinos').get(id)
    if (!atual || atual.observacao === texto) return
    await tabela('treinos').update(id, { observacao: texto, atualizado_em: new Date().toISOString() })
  }
  // Gravar com atraso em vez de a cada tecla: no blur e no desmonte a nota é
  // garantida, então nada se perde se o app fechar no meio do treino.
  const agendarObservacao = (texto: string) => {
    if (gravarObservacao.current !== null) clearTimeout(gravarObservacao.current)
    textoObservacao.current = texto
    gravarObservacao.current = setTimeout(() => { gravarObservacao.current = null; void salvarObservacao(texto).catch(() => definirErro('Não foi possível salvar a observação.')) }, 600)
  }
  // Sair da tela com a gravação pendente não pode perder a nota.
  useEffect(() => () => {
    if (gravarObservacao.current === null) return
    clearTimeout(gravarObservacao.current); gravarObservacao.current = null
    const texto = textoObservacao.current
    void tabela('treinos').get(id).then(atual => {
      if (atual && atual.observacao !== texto) return tabela('treinos').update(id, { observacao: texto, atualizado_em: new Date().toISOString() })
    }).catch(() => undefined)
  }, [id])
  const salvarSerie = async (dados: SerieTreino) => {
    if (dados.concluida_em) validarSerie(dados)
    await banco.transaction('rw', tabela('series_treino'), tabela('treinos'), async () => {
      const atual = await tabela('series_treino').get(dados.id)
      const sessao = await tabela('treinos').get(id)
      // O return silencioso deixava a alteração otimista de Serie.tsx na tela
      // sem nada no banco: o valor mostrado não existia. Lançar é o que
      // adicionarExercicio já faz, e Serie.tsx tem onde mostrar a mensagem.
      if (sessao?.fim) throw new Error('O treino já foi finalizado.')
      if (!atual || atual.apagado_em || (atual.concluida_em && !dados.concluida_em)) return
      await repositorio('series_treino').salvar({ ...dados, peso_total: cargaTotal(dados.peso_digitado, dados.modo_carga, dados.peso_barra) })
    })
  }
  if (!treino || !itens || !series || !exercicios) return <p role="status">Carregando treino salvo…</p>
  const proxima = itens.map(item => gruposSeries.get(item.exercicio_id)?.find(s => !s.concluida_em)).find(Boolean)
  const atualizarDescanso = async (fim: string | null) => { await tabela('treinos').update(id, { descanso_fim: fim, atualizado_em: new Date().toISOString() }) }
  if (resumo || treino.fim) return <>{dialogo}<ResumoTreino treino={treino} series={series} anterior={comparacao} pesoInicial={peso} fechar={fechar} voltar={() => definirResumo(false)} finalizar={async (peso_corporal, calorias) => {
    if (proxima && !await confirmar('Ainda existem séries pendentes. Finalizar somente com as séries concluídas?', "Finalizar treino")) return
    const fim = new Date().toISOString()
    await tabela('treinos').update(id, { fim, duracao_minutos: Math.round((Date.parse(fim) - Date.parse(treino.inicio)) / 60000), calorias, peso_corporal, descanso_fim: null, atualizado_em: fim })
    tela.parar()
    concluido(id)
    window.scrollTo({ top: 0 })
  }} /></>
  return <section ref={raizTreino} className="treino-em-andamento resumo-treino-compacto">{dialogo}
    <div className="painel andamento-treino"><div className="titulo-andamento"><h2>{formatarNomeFicha(treino.titulo ?? 'Treino livre')}</h2>{!treino.ficha_id && <button type="button" aria-label="Dar um nome ao treino livre" onClick={() => { definirNomeTreino(treino.titulo === 'Treino livre' ? '' : treino.titulo ?? ''); definirNomeAberto(true) }}><Pencil size={16} aria-hidden="true" />Nomear</button>}</div><div className="progresso-sessao"><span>Seu progresso</span><strong>{series.filter(s => s.concluida_em).length}<small> / {series.length} séries</small></strong></div><progress className="barra-sessao" aria-label="Séries concluídas" max={Math.max(1, series.length)} value={series.filter(s => s.concluida_em).length} /><button type="button" className="botao-secundario manter-tela" aria-pressed={tela.habilitada} aria-busy={tela.ocupado} onClick={tela.alternar}><Smartphone size={18} aria-hidden="true" /><span className="texto-manter-tela"><strong>{tela.habilitada ? 'Tela ligada' : 'Manter tela ligada'}</strong><small>{tela.ocupado ? 'Ativando…' : tela.habilitada ? 'Ativada · toque para desligar' : tela.estado === 'Toque para manter a tela ligada' ? 'Evita que a tela apague durante o treino' : tela.estado}</small></span><span className="interruptor-tela" aria-hidden="true"><i /></span></button>{(tela.estado.startsWith('Não foi possível') || tela.estado.includes('pausada')) && <p className="aviso-tela-ligada" role="status">{tela.estado}</p>}</div>
    {erro && <p role="alert" className="erro">{erro}</p>}
    {Object.keys(avisoRecorde).length > 0 && <div className="aviso-recorde" role="status"><Trophy className="icone-recorde" size={20} aria-hidden="true" /><div><strong>{Object.keys(avisoRecorde).length > 1 ? 'Novos recordes' : 'Novo recorde'}</strong>{Object.entries(avisoRecorde).map(([exercicioId, aviso]) => <p key={exercicioId}><b>{aviso.nome}</b><br />{aviso.marcas.join(' · ')}</p>)}</div><button aria-label="Fechar aviso de recorde" onClick={() => definirAvisoRecorde({})}><X size={16} aria-hidden="true" /></button></div>}
    {removido && <button className="botao-secundario" disabled={ocupado} onClick={() => void executar(async () => { await removido.desfazer(); definirRemovido(null) })}>Desfazer remoção</button>}
    {nomeAberto && <Painel titulo="Nome do treino livre" fechar={() => definirNomeAberto(false)}><form className="formulario" onSubmit={e => { e.preventDefault(); void executar(async () => { await tabela('treinos').update(id, { titulo: formatarNomeFicha(nomeTreino) || 'Treino livre', atualizado_em: new Date().toISOString() }); definirNomeAberto(false) }) }}><label>Nome (opcional)<input autoFocus data-foco-inicial maxLength={80} value={nomeTreino} onChange={e => definirNomeTreino(e.target.value)} placeholder="Ex.: treino de sábado" /></label><p className="nota-resumo">Este nome aparece no histórico e no card do treino.</p><button type="submit" className="botao-principal largura-total" disabled={ocupado}>Salvar nome</button></form></Painel>}
    <Descanso fim={treino.descanso_fim} alterar={fim => void executar(() => atualizarDescanso(fim))} />
    {itens.map((item, indice) => {
      if (item.tipo === 'cardio') return <CardioNoTreino key={item.id} item={item} data={treino.data} remover={() => void executar(async () => { await repositorio('treino_exercicios').apagar(item.id) })} />
      const ex = exerciciosPorId.get(item.exercicio_id)
      const grupo = gruposSeries.get(item.exercicio_id) ?? []
      const semPeso = grupo.length > 0 && grupo.every(s => s.modo_carga === 'peso_corporal')
      const feitas = grupo.filter(s => s.concluida_em).length
      const resumoReps = [...new Set(grupo.map(s => s.repeticoes))]
      const resumoCargas = [...new Set(grupo.map(s => s.peso_total))]
      return <details name={`exercicios-${id}`} onToggle={e => { if (e.target === e.currentTarget && e.currentTarget.open) for (const outro of cards.current.values()) { if (outro !== e.currentTarget) outro.open = false } const adicao = adicaoExercicio.current; if (e.target === e.currentTarget && e.currentTarget.open && adicao?.open) recolherSecaoSuavemente(adicao, () => { adicao.open = false }); enquadrarDetalhes(e) }} className={`exercicio-treino exercicio-recolhivel${grupo.length > 0 && feitas === grupo.length ? ' exercicio-finalizado' : ''}`} key={item.id} ref={elemento => { if (elemento) cards.current.set(item.id, elemento); else cards.current.delete(item.id) }}>
        <summary onClick={recolherDetalhesSuavemente} className="cabecalho-exercicio"><MiniaturaExercicio id={item.exercicio_id} nome={item.nome} abrir={ex ? () => definirAjuda(ex) : undefined} /><span className="resumo-exercicio"><strong>{item.nome}</strong><small>{grupo.length} séries · {resumoReps.length === 1 ? resumoReps[0] : 'várias'} reps · {semPeso ? 'Peso corporal' : resumoCargas.length === 1 ? `${resumoCargas[0].toLocaleString('pt-BR')} kg` : 'cargas variadas'}</small><small>{feitas}/{grupo.length} concluídas{proxima?.exercicio_id === item.exercicio_id ? ' · Próximo exercício' : ''}</small></span><ChevronDown className="seta-exercicio" size={20} aria-hidden="true" /></summary>
        <div className="conteudo-exercicio">
        {ex?.nota_fixa.trim() && <p className="nota-fixa">{ex.nota_fixa}</p>}
        <div className="ferramentas-exercicio"><SelecionarDescanso valor={item.descanso_segundos} confirmar={async descanso_segundos => { await salvarDescansoExercicio(item.id, descanso_segundos) }} />
        {ex && <button className="ajuda-no-treino" onClick={() => definirAjuda(ex)}><BookOpen size={16} aria-hidden="true" />Como fazer</button>}</div>
        <div className={`cabecalho-series${semPeso ? ' sem-peso' : ''}`} aria-hidden="true"><span>SÉRIE</span><span>REPS</span>{!semPeso && <span>KG</span>}<span>FEITO</span></div>
        {grupo.map((s, i) => <Serie key={s.id} serie={s} destaque={s.id === proxima?.id} anterior={grupo[i - 1]} salvar={salvarSerie} concluir={async dados => {
          tela.renovar(); await concluirSerie(dados)
          const recordes = await recordesDoTreino(id, item.exercicio_id)
          const novos = recordes.filter(r => !avisosRecordes.current.has(`${item.exercicio_id}-${r}`))
          if (novos.length) {
            novos.forEach(r => avisosRecordes.current.add(`${item.exercicio_id}-${r}`))
            definirAvisoRecorde(anteriores => ({ ...anteriores, [item.exercicio_id]: { nome: item.nome, marcas: recordes.map(r => r === 'reps' ? 'Mais repetições em uma série' : r === 'rm' ? 'Força estimada' : r === 'carga' ? 'Maior carga' : 'Maior volume') } }))
          }
          const pendentes = await tabela('series_treino').where('[treino_id+exercicio_id]').equals([id, item.exercicio_id]).filter(serie => !serie.apagado_em && !serie.concluida_em).count()
          const card = cards.current.get(item.id)
          if (pendentes === 0 && card) card.open = false
          const pendentesTreino = await tabela('series_treino').where('treino_id').equals(id).filter(serie => !serie.apagado_em && !serie.concluida_em).toArray()
          const cardioSalvo = await tabela('cardio_sessoes').where('treino_id').equals(id).filter(c => !c.apagado_em).toArray()
          const cardioPendente = itens.some(i => i.tipo === 'cardio' && !cardioSalvo.some(c => c.exercicio_id === i.exercicio_id))
          if (pendentesTreino.length === 0 && !cardioPendente) definirPerguntarFinalizacao(true)
          else if (pendentes === 0) {
            const ordem = [...itens.slice(indice + 1), ...itens.slice(0, indice)]
            const seguinte = ordem.find(exercicio => pendentesTreino.some(serie => serie.exercicio_id === exercicio.exercicio_id))
            const proximoCard = seguinte && cards.current.get(seguinte.id)
            if (proximoCard) {
              proximoCard.open = true
              proximoCard.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
            }
          }
        }} desfazer={async () => {
          await banco.transaction('rw', tabela('series_treino'), tabela('treinos'), async () => { await tabela('series_treino').update(s.id, { concluida_em: undefined, atualizado_em: new Date().toISOString() }); await atualizarDescanso(null) })
        }} aplicarProximas={aplicarValoresProximas} remover={async () => {
          await banco.transaction('rw', tabela('series_treino'), tabela('treinos'), async () => { await repositorio('series_treino').apagar(s.id); await atualizarDescanso(null) })
          definirRemovido({ desfazer: async () => { await repositorio('series_treino').salvar(s) } })
        }} />)}
        {grupo.length > 0 && grupo.every(s => s.concluida_em) && <p className="nota">Exercício concluído. {itens[indice + 1] ? `Próximo: ${itens[indice + 1].nome}` : 'Você pode finalizar o treino.'}</p>}
        <Desempenho exercicioId={item.exercicio_id} semPeso={semPeso} /><div className="acoes"><button disabled={ocupado} onClick={() => void executar(async () => {
          const ultima = grupo.at(-1) ?? { ...criarRegistro(treino.user_id), treino_id: id, exercicio_id: item.exercicio_id, numero_serie: 0, tipo: 'normal' as const, peso_digitado: 0, peso_total: 0, repeticoes: 10, recorde: false, modo_carga: ex?.modo_carga ?? 'total', peso_barra: 0 }
          const anteriores = await tabela('series_treino').where('[treino_id+exercicio_id]').equals([id, item.exercicio_id]).toArray()
          await tabela('series_treino').add({ ...ultima, ...criarRegistro(treino.user_id), concluida_em: undefined, recorde: false, numero_serie: Math.max(0, ...anteriores.map(s => s.numero_serie)) + 1 })
        })}>Série extra</button><button disabled={ocupado || indice === 0} onClick={() => void executar(async () => {
          const outro = itens[indice - 1]
          await banco.transaction('rw', tabela('treino_exercicios'), async () => {
            await tabela('treino_exercicios').update(item.id, { ordem: outro.ordem, atualizado_em: new Date().toISOString() })
            await tabela('treino_exercicios').update(outro.id, { ordem: item.ordem, atualizado_em: new Date().toISOString() })
          })
          acompanharExercicio.current = { id: item.id, ordem: outro.ordem }
        })}>Subir exercício</button><button disabled={ocupado} onClick={() => void executar(async () => {
          const agora = new Date().toISOString()
          await banco.transaction('rw', tabela('treino_exercicios'), tabela('series_treino'), tabela('treinos'), async () => {
            await tabela('treino_exercicios').update(item.id, { apagado_em: agora, atualizado_em: agora })
            await tabela('series_treino').bulkPut(grupo.map(s => ({ ...s, apagado_em: agora, atualizado_em: agora })))
            await atualizarDescanso(null)
          })
          definirRemovido({ desfazer: async () => { await banco.transaction('rw', tabela('treino_exercicios'), tabela('series_treino'), async () => {
            const repetido = await tabela('treino_exercicios').where('treino_id').equals(id).filter(e => !e.apagado_em && e.exercicio_id === item.exercicio_id).first()
            if (repetido) throw new Error('Retire o exercício adicionado novamente antes de desfazer a remoção.')
            await tabela('treino_exercicios').put({ ...item, atualizado_em: new Date().toISOString() }); await tabela('series_treino').bulkPut(grupo.map(s => ({ ...s, atualizado_em: new Date().toISOString() })))
          }) } })
        })}>Remover do dia</button></div>
        </div>
      </details>
    })}
    <button className="botao-secundario" onClick={() => definirCardioAberto(true)}>Registrar cardio neste treino</button>
    {cardioAberto && <EditorCardio sessao={novoCardio('esteira', id, treino.data)} fechar={() => definirCardioAberto(false)} />}
    <details ref={adicaoExercicio} onToggle={enquadrarDetalhes} className="acao-treino"><summary onClick={e => {
      const adicao = adicaoExercicio.current
      if (!adicao?.open) return
      e.preventDefault()
      recolherSecaoSuavemente(adicao, () => {
        adicao.open = false
        const seguinte = itens.find(item => gruposSeries.get(item.exercicio_id)?.some(s => !s.concluida_em))
        const card = seguinte && cards.current.get(seguinte.id)
        if (!card) return
        card.open = true
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (!card.isConnected || !card.open) return
          const area = card.closest('main#conteudo')
          if (area) area.scrollTo({ top: area.scrollTop + card.getBoundingClientRect().top - area.getBoundingClientRect().top - 12, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
        }))
      })
    }}><span className="icone-acao"><Plus size={20} /></span><span>Adicionar exercício<small>Somente neste treino</small></span><ChevronDown size={18} className="seta-acao" /></summary><div className="formulario"><label>Buscar<input type="search" value={busca} onChange={e => definirBusca(e.target.value)} /></label><ListaExercicios abrirDetalhes={definirAjuda} exercicios={disponiveis} busca={busca} ocupado={ocupado} adicionar={ex => void executar(async () => { await adicionarExercicio(treino, ex); definirBusca(''); voltarBusca.current = true })} /></div></details>
    <details onToggle={enquadrarDetalhes} className="acao-treino"><summary onClick={recolherDetalhesSuavemente}><span className="icone-acao"><MessageSquare size={20} /></span><span>Observação do treino<small>{treino.observacao.trim() ? 'Nota salva · toque para editar' : 'Opcional · toque para adicionar'}</small></span><ChevronDown size={18} className="seta-acao" /></summary><div className="formulario"><label>Como foi seu treino?<textarea placeholder="Ex.: boa disposição, última série mais difícil…" value={observacao} onChange={e => { definirObservacao(e.target.value); agendarObservacao(e.target.value) }} onBlur={() => salvarObservacao()} /></label></div></details>
    {!treino.ficha_id && <details onToggle={enquadrarDetalhes} className="acao-treino"><summary onClick={recolherDetalhesSuavemente}><span className="icone-acao"><ClipboardPlus size={20} /></span><span>Salvar como ficha<small>Reutilize este planejamento</small></span><ChevronDown size={18} className="seta-acao" /></summary><div className="formulario"><label>Nome da ficha<input placeholder="Ex.: treino de costas" value={nomeFicha} onChange={e => definirNomeFicha(e.target.value)} /></label><p className="nota-resumo">A ficha guarda de 1 a 20 séries por exercício de força. Acima de 20, o planejamento fica com 20; as séries deste treino são preservadas. Cardio permanece como cardio, sem séries de força.</p><button className="botao-secundario salvar-planejamento" disabled={ocupado} onClick={() => void executar(async () => {
      const nova = { ...criarRegistro(treino.user_id), nome: nomeFicha, ordem: Date.now() }
      await banco.transaction('rw', tabela('fichas'), tabela('ficha_exercicios'), tabela('exercicios'), tabela('treinos'), async () => {
      await salvarFicha(nova, planejamentoDoTreino(nova, itens, series))
      await tabela('treinos').update(id, { ficha_id: nova.id, atualizado_em: new Date().toISOString() })
      })
    })}><Check size={16} aria-hidden="true" />Salvar ficha</button></div></details>}
    {aguaAberta && <Painel titulo="Água no treino" fechar={() => definirAguaAberta(false)}><ConfigurarAgua /></Painel>}
    <div ref={acoesTreino} className="finalizar-acoes"><AguaHoje compacto configurar={() => definirAguaAberta(true)} /><button className="botao-principal" onClick={mostrarResumo}>Ver resumo e finalizar</button><button className="botao-secundario continuar-depois" onClick={fechar}><ArrowLeft size={18} aria-hidden="true" /><span>Continuar depois</span></button></div>
    <button type="button" className="cancelar-sessao" disabled={ocupado} onClick={async () => { if (!await confirmar('Cancelar este treino? Ele, suas séries e o cardio vinculado ficarão fora do histórico e das estatísticas.', "Cancelar treino")) return; void executar(async () => { await cancelarTreino(id); tela.parar(); fechar() }) }}>Cancelar treino</button>
    {perguntarFinalizacao && <Painel centralizado titulo="Todas as séries concluídas!" fechar={() => definirPerguntarFinalizacao(false)}><p className="subtitulo-seletor">Você concluiu todos os exercícios. Quer finalizar o treino?</p><button type="button" className="botao-principal largura-total" onClick={() => { definirPerguntarFinalizacao(false); mostrarResumo() }}>Ver resumo e finalizar</button><button type="button" className="botao-secundario" onClick={() => definirPerguntarFinalizacao(false)}>Continuar treino</button></Painel>}
    {ajuda && <AjudaExercicio exercicio={ajuda} online={online} fechar={() => definirAjuda(null)} editar={() => { definirEdicao(ajuda); definirAjuda(null) }} />}
    {edicao && <EditorExercicio exercicio={edicao} fechar={() => definirEdicao(null)} />}
  </section>
}
function Desempenho({ exercicioId, semPeso }: { exercicioId: string; semPeso: boolean }) {
  const dados = useLiveQuery(async () => {
    const ultimas = await ultimasSeries(exercicioId)
    const melhor = await maiorCarga(exercicioId)
    return { ultimas, melhor }
  }, [exercicioId])
  return <div className="ultimo-desempenho">{dados?.ultimas.length ? <><span>Último treino</span><p>{dados.ultimas.length} séries: {dados.ultimas.map(s => `${s.repeticoes} repetições${s.modo_carga === 'peso_corporal' ? '' : ` com ${s.peso_total.toLocaleString('pt-BR')} kg`}`).join(' · ')}</p>{!semPeso && <small>Maior carga já registrada: {dados.melhor.toLocaleString('pt-BR')} kg</small>}</> : <p>{semPeso ? 'Primeiro treino: registre as repetições de cada série.' : 'Primeiro treino: registre a carga e as repetições de cada série.'}</p>}</div>
}
