export interface CustomerDeliverySummary {
  id: string;
  trackingCode: string;
  status: string;
  pickupAddress: string;
  dropoffAddress: string;
}

/**
 * Estrutura base de acompanhamento do cliente (Viagem Rastreada).
 * O cliente visualiza apenas entregas autorizadas pelo seu token e organizacao.
 */
export function formatDeliveryStatusLabel(status: string): string {
  switch (status) {
    case "CREATED":
      return "Criada";
    case "READY":
      return "Pronta para coleta";
    case "DISPATCHED":
      return "Despachada";
    case "IN_TRANSIT":
      return "Em transito";
    case "DELIVERED":
      return "Entregue";
    case "CANCELLED":
      return "Cancelada";
    case "DELIVERY_FAILED":
      return "Falha na entrega";
    default:
      return status;
  }
}
