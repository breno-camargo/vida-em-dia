import { enquadrarDetalhes, alternarDetalhesExclusivos } from '../utilitarios/enquadrarDetalhes'
import { TransicaoConteudo } from '../componentes/TransicaoConteudo'
import { duracaoSessao, horarioSessao } from '../utilitarios/sessao'
import { formatarNomeFicha } from '../dados/fichas'
import { useEstadoTemporario } from '../hooks/useEstadoTemporario'
import { ClipboardList, Share2, ChevronDown } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { tabela } from '../dados/banco'
import { useHistorico, removerTreino, restaurarTreino } from '../dados/historico'
import { resumosTreinos, exerciciosComHistorico, normalizarBusca, treinosDaSemana } from '../utilitarios/evolucao'
import { inicioSemana } from '../dados/atividade'
import { dataMedida } from '../dados/medidas'
import { EvolucaoExercicio } from '../componentes/EvolucaoExercicio'
import { CardCompartilhavel } from '../componentes/CardCompartilhavel'
import { Painel } from '../componentes/Painel'
export default function Evolucao() {
  const historico = useHistorico()
  const [aba, definirAba] = useState<'historico' | 'exercicios'>('historico')
  const [busca, definirBusca] = useState('')
  const [detalhe, definirDetalhe] = useState<string>()
  const [exercicio, definirExercicio] = useState<string>()
  const [compartilhar, definirCompartilhar] = useState<string>()
  const [removido, definirRemovido] = useEstadoTemporario<string | undefined>(undefined)
  const [erro, definirErro] = useState('')
  const [ocupado, definirOcupado] = useState(false)
  const config = useLiveQuery(() => tabela('configuracoes').where('chave').equals('principal').first())
  // A montagem vive em utilitarios/evolucao.ts: dentro deste map ela chamava
  // sessoesExercicio por exercício, varrendo treinos × séries de novo a cada
  // vez, e um histórico de poucos meses já levava segundos — recomputado
  // inteiro a cada mutação do Dexie. Aqui fica só a memoização.
  const resumos = useMemo(() => historico ? resumosTreinos(historico) : [], [historico])
  // Também memoizado: o some dentro do some dentro do filter rodava a cada
  // render, inclusive enquanto o usuário digitava na aba Meus treinos.
  const disponiveis = useMemo(() => historico ? exerciciosComHistorico(historico) : [], [historico])
  if (!historico) return <p role="status">Carregando histórico…</p>
  const selecionado = resumos.find(r => r.treino.id === detalhe)
  const card = resumos.find(r => r.treino.id === compartilhar)
  const hoje = dataMedida(), metaTreinos = config?.meta_treinos_semana ?? 0
  const feitosNaSemana = treinosDaSemana(historico.treinos, inicioSemana(hoje), hoje)
  return <div className="tela-evolucao">
    <div className="abas-treino" role="group" aria-label="Visualização da evolução"><button aria-pressed={aba === 'historico'} onClick={() => definirAba('historico')}>Meus treinos</button><button aria-pressed={aba === 'exercicios'} onClick={() => definirAba('exercicios')}>Por exercício</button></div>
    {/* meta_treinos_semana era salva, validada e sincronizada no backup sem
        nenhuma tela mostrá-la: o usuário não conseguia ver nem definir. Mesmo
        molde do cardio em Cardio.tsx, inclusive só aparecer com meta > 0. */}
    {metaTreinos > 0 && <section className="painel"><h2>Esta semana</h2><p className="nota-resumo">Meta semanal: {feitosNaSemana} de {metaTreinos} {metaTreinos === 1 ? 'treino' : 'treinos'}</p><progress className="barra-sessao" aria-label="Progresso da meta de treinos da semana" max={metaTreinos} value={feitosNaSemana} /></section>}
    <div className="formulario busca-historico"><label>{aba === 'historico' ? 'Encontrar um treino' : 'Encontrar um exercício'}<input type="search" value={busca} onChange={e => definirBusca(e.target.value)} placeholder={aba === 'historico' ? 'Ex.: treino A, supino ou 06/10/2026' : 'Ex.: supino ou agachamento'} aria-describedby="dica-busca-historico" /></label><small id="dica-busca-historico">{aba === 'historico' ? 'Busque por ficha, exercício ou data (dia/mês/ano).' : 'Busque um exercício para ver suas sessões e gráficos.'}</small></div>
    {erro && <p className="erro" role="alert">{erro}</p>}
    {removido && <div className="aviso-remocao aviso-desfazer" role="status"><span>Treino removido do histórico<small>Você pode desfazer por 10 segundos.</small></span><button type="button" onClick={async () => { try { await restaurarTreino(removido); definirRemovido(undefined) } catch { definirErro('Não foi possível desfazer.') } }}>Desfazer</button></div>}
    {!resumos.length && <section className="painel historico-vazio"><h2>Seu caminho começa aqui</h2><p>Finalize um treino para ver seu histórico e evolução.</p></section>}
    <TransicaoConteudo chave={aba}>{aba === 'historico' ? resumos.filter(r => r.busca.includes(normalizarBusca(busca))).map(r => <section className="painel historico-cartao" key={r.treino.id}><small>{new Date(`${r.treino.data}T12:00:00`).toLocaleDateString('pt-BR')}<span>{horarioSessao(r.treino)}</span></small><h2>{formatarNomeFicha(r.treino.titulo ?? 'Treino livre')}</h2><p>{r.dados.exercicios} {r.dados.exercicios === 1 ? 'exercício' : 'exercícios'} · {r.dados.series} {r.dados.series === 1 ? 'série' : 'séries'}{r.aquecimentos > 0 && ` · ${r.aquecimentos} ${r.aquecimentos === 1 ? 'aquecimento' : 'aquecimentos'}`}</p><div className="acoes"><button className="botao-principal" onClick={() => definirDetalhe(r.treino.id)}><ClipboardList size={16} aria-hidden="true" />Ver treino</button><button className="botao-secundario" onClick={() => definirCompartilhar(r.treino.id)}><Share2 size={16} aria-hidden="true" />Compartilhar</button></div></section>) : disponiveis.filter(ex => normalizarBusca(ex.nome).includes(normalizarBusca(busca))).map(ex => <button className="exercicio-historico" key={ex.id} onClick={() => definirExercicio(ex.id)}><span>{ex.nome}<small>{ex.grupo_muscular}</small></span><span>→</span></button>)}
    </TransicaoConteudo>
    {exercicio && <Painel titulo={historico.exercicios.find(e => e.id === exercicio)?.nome ?? 'Evolução'} fechar={() => definirExercicio(undefined)}><EvolucaoExercicio id={exercicio} /></Painel>}
    {selecionado && <Painel titulo={formatarNomeFicha(selecionado.treino.titulo ?? 'Treino')} fechar={() => definirDetalhe(undefined)}><div className="detalhe-historico"><p className="nota-resumo">{new Date(`${selecionado.treino.data}T12:00:00`).toLocaleDateString('pt-BR')}</p><p className="nota-resumo">{duracaoSessao(selecionado.treino)} · {selecionado.dados.exercicios} {selecionado.dados.exercicios === 1 ? 'exercício' : 'exercícios'} · {selecionado.dados.series} {selecionado.dados.series === 1 ? 'série' : 'séries'}{selecionado.aquecimentos > 0 && ` · ${selecionado.aquecimentos} ${selecionado.aquecimentos === 1 ? 'aquecimento' : 'aquecimentos'}`}</p>{selecionado.dados.recordes > 0 && <p className="verde">{selecionado.dados.recordes} {selecionado.dados.recordes === 1 ? 'novo recorde' : 'novos recordes'}</p>}{selecionado.resumo.map(linha => <p className="nota-resumo" key={linha}>{linha}</p>)}{[...new Set(selecionado.series.map(s => s.exercicio_id))].map(id => <details onToggle={e => enquadrarDetalhes(e, true)} className="painel exercicio-historico-recolhivel" key={id}><summary onClick={alternarDetalhesExclusivos}><span>{historico.itens.find(i => i.treino_id === selecionado.treino.id && i.exercicio_id === id)?.nome ?? historico.exercicios.find(e => e.id === id)?.nome ?? 'Exercício'}</span><ChevronDown size={18} aria-hidden="true" /></summary><div>{selecionado.series.filter(s => s.exercicio_id === id).sort((a,b) => a.numero_serie - b.numero_serie).map(s => <p className="linha-historico-serie" key={s.id}><span>{s.numero_serie}</span><span>{s.repeticoes} repetições{s.modo_carga === 'peso_corporal' ? ' · Peso corporal' : s.peso_total > 0 ? ` com ${s.peso_total.toLocaleString('pt-BR')} kg` : ' · Sem carga externa registrada'}{s.tipo !== 'normal' && ` · ${s.tipo === 'aquecimento' ? 'Aquecimento' : s.tipo === 'falha' ? 'Até a falha' : 'Drop set'}`}{s.tipo === 'dropset' && s.reducoes?.map((r, i) => <small key={i}> · redução: {r.repeticoes} reps × {r.peso_digitado.toLocaleString('pt-BR')} kg {s.modo_carga === 'por_lado' ? 'por lado' : ''}</small>)}</span></p>)}</div></details>)}{selecionado.treino.observacao && <p className="ajuda-texto">{selecionado.treino.observacao}</p>}<button className="botao-principal largura-total" onClick={() => { definirDetalhe(undefined); definirCompartilhar(selecionado.treino.id) }}>Ver card do treino</button><button className="botao-secundario excluir-historico" disabled={ocupado} onClick={async () => { definirOcupado(true); try { await removerTreino(selecionado.treino.id); definirRemovido(selecionado.treino.id); definirDetalhe(undefined) } catch { definirErro('Não foi possível remover o treino.') } finally { definirOcupado(false) } }}>Remover do histórico</button></div></Painel>}
    {card && <CardCompartilhavel treino={card.treino} dados={card.dados} fechar={() => definirCompartilhar(undefined)} />}
  </div>
}
