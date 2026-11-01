import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
// Um limite de erro só serve se estiver no caminho das telas carregadas por
// import(): é o chunk ausente depois de uma atualização que produz a tela branca.
describe('App', () => {
  const fonte = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8')
  it('envolve a área das telas no limite de erro', () => {
    expect(fonte).toContain('<div className="conteudo-pagina"><LimiteErro')
    expect(fonte).toContain('</LimiteErro></div>')
  })
  it('refaz o limite ao trocar de aba, para que a tela com falha não trave a navegação', () => {
    expect(fonte).toMatch(/<LimiteErro key=\{menu \? 'configuracoes' : aba\}>/)
  })
})
