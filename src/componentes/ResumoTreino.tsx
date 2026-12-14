import { formatarNomeFicha } from '../dados/fichas'
import { fimPelaUltimaSerie, treinoDeOutroDia } from '../utilitarios/fimTreino'
import { ResumoCardioDia } from './ResumoCardioDia'
import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { tabela } from '../dados/banco'
import type { SerieTreino, Treino } from '../dados/modelos'
import { volumeSeries, caloriasDoTreino } from '../utilitarios/treino'

export function ResumoTreino({ treino, series, anterior, pesoInicial, finalizar, voltar, fechar }: {
  treino: Treino; series: SerieTreino[]; anterior?: { volume: number }
  pesoInicial?: number; finalizar: (peso: number | undefined, kcal: number | undefined) => Promise<void>; voltar: () => void; fechar: () => void
}) {
  const [agora, definirAgora] = useState(Date.now)
  useEffect(() => { if (treino.fim) return; const timer = setInterval(() => definirAgora(Date.now()), 1000); return () => clearInterval(timer) }, [treino.fim])
  let fimRecuperado: string | undefined
  if (!treino.fim && treinoDeOutroDia(treino, agora)) {
    try { fimRecuperado = fimPelaUltimaSerie(treino, series, agora) } catch { /* Sem série válida: finalizar explica o impedimento. */ }
  }
  const minutosReais = Math.max(0, ((treino.fim ? Date.parse(treino.fim) : fimRecuperado ? Date.parse(fimRecuperado) : agora) - Date.parse(treino.inicio)) / 60000)
  const minutos = Math.round(minutosReais)
  const peso = treino.fim ? treino.peso_corporal ?? 0 : pesoInicial ?? 0
  const [erro, definirErro] = useState('')
  const [ocupado, definirOcupado] = useState(false)

  // Os minutos de cardio feito dentro do treino: eles já entram no dia pela
  // própria sessão, com o MET da modalidade, e não podem ser cobrados de novo
  // como musculação.
  const minutosCardio = useLiveQuery(async () => (await tabela('cardio_sessoes').where('treino_id').equals(treino.id).filter(s => !s.apagado_em).toArray()).reduce((total, s) => total + s.duracao_minutos, 0), [treino.id]) ?? 0
  const volume = volumeSeries(series)
  const kcal = caloriasDoTreino(peso || undefined, minutosReais, minutosCardio, series)
  const exibido = treino.fim ? treino.calorias : kcal
  const concluidas = series.filter(s => s.concluida_em && !s.apagado_em)
  // Mesmo recorte do volume e do histórico: o aquecimento entrava nesta
  // contagem e não no volume, então o mesmo treino lia 12 séries aqui e 9 na
  // aba Evolução. Ele não desaparece — aparece somado à parte.
  const contadas = concluidas.filter(s => s.tipo !== 'aquecimento')
  const aquecimentos = concluidas.length - contadas.length
  const exerciciosFeitos = new Set(concluidas.map(s => s.exercicio_id)).size
  return <section className="formulario resumo-treino"><div className="resumo-titulo"><span className="etiqueta">SEU TREINO</span><h2>{treino.fim ? 'Treino concluído' : 'Pronto para finalizar?'}</h2><p>{formatarNomeFicha(treino.titulo ?? 'Treino livre')}</p></div>
    <div className="metricas-resumo"><div><span>Duração</span><strong>{minutosReais > 0 && minutosReais < 1 ? <small>Menos de 1 min</small> : <>{minutos}<small> min</small></>}</strong></div><div><span>Volume total</span><strong>{volume.toLocaleString('pt-BR')}<small> kg</small></strong></div><div><span>Exercícios de força</span><strong>{exerciciosFeitos}</strong></div><div><span>Séries concluídas</span><strong>{contadas.length}{aquecimentos > 0 && <small> +{aquecimentos} aquec.</small>}</strong></div></div>
    {fimRecuperado && <p className="nota-resumo">Treino de outro dia: o término será o horário da última série concluída ({new Date(fimRecuperado).toLocaleString('pt-BR')}). O período depois dela não entra na duração.</p>}
    <p className="nota-resumo">O volume e a contagem de séries consideram as séries concluídas, sem aquecimentos.</p>
    {anterior && <p className="comparacao-resumo">Última sessão: {volume - anterior.volume >= 0 ? '+' : ''}{(volume - anterior.volume).toLocaleString('pt-BR')} kg de volume.</p>}
    <div className="calorias-resumo"><span>Calorias da musculação</span><strong>{exibido === undefined ? '—' : `${exibido.toLocaleString('pt-BR')} kcal`}</strong><small>{exibido === undefined ? 'Cadastre seu peso na aba Medidas para estimar as calorias.' : minutosCardio > 0 ? 'Estimativa pelo peso cadastrado e pela duração, sem os minutos de cardio: eles já contam na própria sessão.' : 'Estimativa automática pelo peso cadastrado e duração.'}</small></div>
    <ResumoCardioDia data={treino.data} />
    {erro && <p role="alert" className="erro">{erro}</p>}
    {!treino.fim ? <div className="acoes-resumo-fixas"><button className="botao-principal largura-total" disabled={ocupado} onClick={async () => {
      definirOcupado(true); definirErro('')
      // Grava exatamente o valor exibido. Antes, a estimativa era recalculada
      // aqui com outro recorte de minutos, então o que ia para o banco não era
      // o número que o usuário tinha acabado de conferir.
      try { if (!Number.isFinite(peso) || peso < 0 || peso > 500 || (kcal !== undefined && (!Number.isFinite(kcal) || kcal < 0 || kcal > 10000))) throw new Error('Confira peso e calorias.'); await finalizar(peso || undefined, kcal); window.dispatchEvent(new Event('vida-em-dia:treino-finalizado')) }
      catch (error) { definirErro(error instanceof Error ? error.message : 'Não foi possível finalizar o treino.') }
      finally { definirOcupado(false) }
    }}>Finalizar e salvar</button><button className="botao-secundario" disabled={ocupado} onClick={voltar}>Voltar ao treino</button></div> : <button className="botao-principal largura-total" onClick={fechar}>Voltar às fichas</button>}
  </section>
}
