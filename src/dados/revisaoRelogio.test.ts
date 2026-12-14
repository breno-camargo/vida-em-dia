import 'fake-indexeddb/auto'
import { beforeEach, test, expect } from 'vitest'
import { abrirIdentidade, banco, tabela } from './banco'
import { iniciarBanco } from './configuracoes'
import { criarRegistro } from './repositorio'
import { purgarRemovidos } from './eliminacao'

beforeEach(async () => {
  await abrirIdentidade('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
  await banco.delete(); await banco.open(); await iniciarBanco()
})

test('primeira abertura sem referencia adia eliminacao mesmo com relogio adiantado', async () => {
  const agora = Date.now()
  await tabela('fichas').put({ ...criarRegistro(), id: 'recente', nome: 'Ainda restauravel', ordem: 1, apagado_em: new Date(agora - 5 * 86400000).toISOString() })
  await purgarRemovidos(agora + 3650 * 86400000)
  expect((await tabela('fichas').get('recente'))?.nome).toBe('Ainda restauravel')
  expect((await banco.table('controle').get('relogio_retencao'))?.valor).toBe(agora + 3650 * 86400000)
})

test('primeira abertura adia o vencido; abertura posterior normal permite limpeza', async () => {
  const agora = Date.now()
  await tabela('fichas').put({ ...criarRegistro(), id: 'vencido', nome: 'Removido antigo', ordem: 1, apagado_em: new Date(agora - 31 * 86400000).toISOString() })
  await purgarRemovidos(agora)
  expect((await tabela('fichas').get('vencido'))?.nome).toBe('Removido antigo')
  await purgarRemovidos(agora + 1000)
  expect((await tabela('fichas').get('vencido'))?.eliminado_em).toBeTruthy()
})
