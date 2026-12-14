import { temaDoAparelho } from '../utilitarios/tema'
import { banco, tabela } from './banco'
import { criarRegistro } from './repositorio'

export async function iniciarBanco() {
  if (!banco.isOpen()) await banco.open()
  await banco.transaction('rw', tabela('configuracoes'), async () => {
    const atual = await tabela('configuracoes').where('chave').equals('principal').first()
    if (atual) {
      // O app nunca remove o perfil. Uma linha marcada como removida só pode vir
      // de arquivo corrompido ou de outro aparelho; reativá-la é a única saída,
      // porque o índice único &chave impede criar uma segunda.
      if (atual.apagado_em) await tabela('configuracoes').update(atual.id, { apagado_em: null, atualizado_em: new Date().toISOString() })
      return
    }
    await tabela('configuracoes').add({
      ...criarRegistro(), chave: 'principal', tema: temaDoAparelho(), unidade: 'kg',
      meta_passos_util: 8000, meta_passos_fds_feriado: 4000,
      meta_calorias_gastas_util: 0, meta_calorias_gastas_fds_feriado: 0,
      meta_kcal_util: 0, meta_kcal_fds_feriado: 0, meta_agua_ml: 2000,
      meta_treinos_semana: 3, fator_calorias_cardio: 100, modo_calorias_gastas: 'soma',
      prompt_ia_modelo: '', dia_lembrete_medidas: 6, dias_lembrete_backup: 14, sync_automatico: false,
    })
  })
}
