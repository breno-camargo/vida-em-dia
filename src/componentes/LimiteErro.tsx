import { Component, type ErrorInfo, type ReactNode } from 'react'
// Sem um limite de erro, qualquer falha de render sobe até a raiz e o React
// desmonta a árvore inteira: a pessoa vê uma tela branca, sem texto e sem caminho
// de volta. O caso real é o import() de uma tela cujo chunk deixou de existir
// depois de uma atualização do app — a navegação continua fora do limite, então
// as outras abas seguem utilizáveis.
export class LimiteErro extends Component<{ children: ReactNode }, { falhou: boolean }> {
  state = { falhou: false }
  static getDerivedStateFromError() { return { falhou: true } }
  componentDidCatch(erro: unknown, info: ErrorInfo) {
    if (import.meta.env.DEV) console.error('Falha ao montar a tela:', erro instanceof Error ? erro.stack : erro, info.componentStack)
  }
  render() {
    if (!this.state.falhou) return this.props.children
    return <div className="painel" role="alert">
      <p className="erro">Não foi possível abrir esta tela.</p>
      <p className="nota-resumo">Seus registros deste aparelho estão salvos. Isto costuma acontecer quando o app é atualizado com ele aberto. Você pode usar as outras abas enquanto isso.</p>
      <button type="button" className="botao-principal largura-total" onClick={() => location.reload()}>Recarregar o app</button>
    </div>
  }
}
