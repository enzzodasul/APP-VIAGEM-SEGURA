export type DriverPanelTab = 'MAPA' | 'ENTREGA' | 'CHAT'

export interface DriverPanelState {
    activeTab: DriverPanelTab
    deliveryId: string | null
    hasUnreadChat: boolean
}

/**
 * Estrutura base dos 3 paineis horizontais do aplicativo Viagem Rastreada Entregador:
 * 1. MAPA — Posicao GPS real, destino e status da sessao
 * 2. ENTREGA — Detalhes, coleta, destino e acoes operacionais (com veiculo parado)
 * 3. CHAT — Estrutura preparada; requer integracao de backend para mensagens persistidas
 */
export const DRIVER_PANEL_TABS: readonly { id: DriverPanelTab; label: string }[] = [
    { id: 'MAPA', label: 'Mapa' },
    { id: 'ENTREGA', label: 'Entrega' },
    { id: 'CHAT', label: 'Chat' }
]

export function nextDriverPanel(current: DriverPanelTab): DriverPanelTab {
    if (current === 'MAPA') return 'ENTREGA'
    if (current === 'ENTREGA') return 'CHAT'
    return 'CHAT'
}

export function prevDriverPanel(current: DriverPanelTab): DriverPanelTab {
    if (current === 'CHAT') return 'ENTREGA'
    if (current === 'ENTREGA') return 'MAPA'
    return 'MAPA'
}
