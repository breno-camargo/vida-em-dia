import { useRegisterSW } from 'virtual:pwa-register/react'
import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, WifiOff } from 'lucide-react'
import { treinoAtivo } from '../dados/treinos'
const chaveAvisoOffline = 'vida-em-dia:aviso-offline-visto'
export function AvisosPwa() {
  const [entendido, definirEntendido] = useState(() => {
    try { return localStorage.getItem(chaveAvisoOffline) === 'sim' } catch { return false }
  })
  const [adiado, definirAdiado] = useState(false)
  const emTreino = !!useLiveQuery(treinoAtivo)
  const intervalo = useRef<number | null>(null)
  // O intervalo nascia sem limpeza e o componente era montado em dois ramos do App,
  // então entrar e sair da conta acumulava um temporizador e ouvintes a cada vez.
  useEffect(() => () => { if (intervalo.current !== null) clearInterval(intervalo.current) }, [])
  const { needRefresh: [atualizar, definirAtualizar], offlineReady: [offline, definirOffline], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, registro) {
      if (!registro || intervalo.current !== null) return
      intervalo.current = window.setInterval(() => { if (navigator.onLine) void registro.update().catch(() => undefined) }, 60 * 60 * 1000)
    },
  })
  return <>{atualizar && !adiado && <div className="aviso-pwa" role="status">
    {/* Atualizar recarrega a página: o treino volta para a aba Hoje, a trava de tela
        cai e o som do descanso só volta no próximo toque. Com treino em andamento,
        avisar e deixar a escolha com quem está treinando. */}
    <p>{emTreino ? 'Nova versão disponível. Atualizar agora recarrega o app e interrompe o treino em andamento.' : 'Nova versão disponível.'}</p>
    <button onClick={() => void updateServiceWorker(true)}>{emTreino ? 'Atualizar e recarregar' : 'Tocar para atualizar'}</button>
    {/* Sem este botão o aviso ficava permanente: era a única saída aceitar. */}
    <button className="dispensar-aviso-pwa" onClick={() => { definirAdiado(true); definirAtualizar(false) }}>{emTreino ? 'Ao terminar o treino' : 'Depois'}</button></div>}
    {offline && !atualizar && !entendido && <div className="aviso-pwa aviso-offline" role="status"><span className="icone-aviso-offline"><WifiOff size={20} /></span><p>App pronto para usar offline.</p>
      <button onClick={() => {
        definirOffline(false); definirEntendido(true)
        try { localStorage.setItem(chaveAvisoOffline, 'sim') } catch { /* Mantém fechado nesta abertura. */ }
      }}><Check size={16} aria-hidden="true" />Entendi</button></div>}</>
}
