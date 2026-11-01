import { useEffect, useRef, type ReactNode } from 'react'
export function Painel({ titulo, fechar, children, centralizado = false, acao, fechamentoLivre = true }: { titulo: string; fechar: () => void; children: ReactNode; centralizado?: boolean; acao?: ReactNode; fechamentoLivre?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const arrasto = useRef<{ id: number; inicio: number; distancia: number; tempo: number } | null>(null)
  const quadro = useRef<number | null>(null)
  const restaurar = () => {
    if (quadro.current !== null) cancelAnimationFrame(quadro.current)
    quadro.current = null
    if (ref.current) ref.current.style.transform = ''
    arrasto.current = null
  }
  useEffect(() => {
    const dialogo = ref.current, anterior = document.activeElement as HTMLElement | null
    // Quem o conteúdo quis focar. Não serve ler [autofocus]: o React não emite
    // esse atributo, ele chama focus() no commit — e no commit o <dialog> ainda
    // está fechado, portanto display:none, e o focus() não tem efeito algum.
    // Por isso o pedido é explícito, por data-foco-inicial. Verificado no Chrome
    // headless: com autoFocus o campo ficava sem foco e o diálogo o recebia.
    const pedido = dialogo?.querySelector<HTMLElement>('[data-foco-inicial]')
    dialogo?.showModal()
    // Sem pedido explícito, o foco vai para o próprio painel, para que o título
    // seja lido antes do conteúdo.
    if (pedido?.isConnected) pedido.focus({ preventScroll: true }); else dialogo?.focus({ preventScroll: true })
    const estilo = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = estilo
      // O painel fecha por desmontagem. As etapas de remoção do <dialog> apenas o
      // tiram do top layer: só as de close devolvem o foco. Sem o close() e o
      // focus() daqui, o foco caía no <body> e quem usa teclado precisava tabular
      // desde o início da página para voltar ao botão que abriu o painel.
      dialogo?.close()
      if (anterior?.isConnected) anterior.focus({ preventScroll: true })
    }
  }, [])
  // O Esc chega ao <dialog> como pedido de fechamento nativo, e o
  // preventDefault() do evento cancel só é honrado pelo Chrome enquanto houver
  // ativação do usuário: sem ela o diálogo fecha por baixo do React, que segue
  // montado, e o painel vira uma tela em branco sem saída. Tratar o Esc já no
  // keydown impede o pedido de nascer. Conferido em Chrome headless: com a
  // confirmação de descarte aberta, o Esc seguinte fechava o editor por baixo
  // dela e "Voltar" devolvia um painel invisível.
  // O onCancel fica como rede para os outros pedidos de fechamento, como o
  // gesto de voltar do Android.
  const pedirFechamento = () => { if (fechamentoLivre) fechar() }
  return <dialog ref={ref} tabIndex={-1} className={`painel-modal${centralizado ? ' painel-centralizado' : ''}`} aria-label={titulo}
    onKeyDown={e => { if (e.key !== 'Escape' || e.defaultPrevented) return; e.preventDefault(); e.stopPropagation(); pedirFechamento() }}
    onCancel={e => { e.preventDefault(); pedirFechamento() }}>
    <div className={`topo-painel${!centralizado && fechamentoLivre ? ' topo-arrastavel' : ''}`}
      onPointerDown={e => {
        if (centralizado || !fechamentoLivre || !e.isPrimary || e.button !== 0) return
        const alvo = e.target as Element
        if (alvo.closest('button,a,input,select,textarea,[role=button]')) return
        // O gesto assume o controle mesmo se a animação de entrada ainda não terminou.
        ref.current?.getAnimations().forEach(animacao => {
          if ('animationName' in animacao && animacao.animationName === 'subir-painel') animacao.cancel()
        })
        e.preventDefault()
        arrasto.current = { id: e.pointerId, inicio: e.clientY, distancia: 0, tempo: performance.now() }
        e.currentTarget.setPointerCapture(e.pointerId)
      }} onPointerMove={e => {
        const gesto = arrasto.current
        if (!gesto || gesto.id !== e.pointerId) return
        gesto.distancia = Math.max(0, e.clientY - gesto.inicio)
        if (quadro.current === null) quadro.current = requestAnimationFrame(() => {
          quadro.current = null
          if (ref.current && arrasto.current) ref.current.style.transform = `translateY(${arrasto.current.distancia}px)`
        })
      }} onPointerUp={e => {
        if (arrasto.current?.id !== e.pointerId) return
        const distancia = Math.max(arrasto.current.distancia, e.clientY - arrasto.current.inicio)
        const velocidade = distancia / Math.max(1, performance.now() - arrasto.current.tempo)
        const deveFechar = distancia >= 96 || (distancia >= 56 && velocidade > 0.5)
        restaurar()
        if (deveFechar) fechar()
      }} onPointerCancel={restaurar} onLostPointerCapture={restaurar}>
    {!centralizado && fechamentoLivre && <div className="alca-painel" aria-hidden="true"><span /></div>}
    <header><h2>{titulo}</h2>{acao}{fechamentoLivre && <button type="button" className="botao-icone" onClick={fechar} aria-label="Fechar painel">✕</button>}</header></div>
    <div className="conteudo-modal">{children}</div>
  </dialog>
}

