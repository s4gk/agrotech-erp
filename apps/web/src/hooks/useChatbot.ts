import { useMutation, useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

/** Estado del bot (banderas derivadas del entorno; nunca expone secretos). */
export interface ChatbotStatus {
  aiEnabled: boolean;
  twilioConfigured: boolean;
  signatureValidation: boolean;
  whatsappFrom: string | null;
  model: string;
  sttModel: string;
  toolCount: number;
  webhookUrl: string | null;
}

export function useChatbotStatus() {
  return useQuery({
    queryKey: ['chatbot-status'],
    queryFn: () =>
      apiClient
        .get<{ data: ChatbotStatus }>('/whatsapp-agent/admin/status')
        .then((r) => r.data.data),
  });
}

/** Resultado de un envío de prueba: status del outbox (SENT | STUB | FAILED). */
export interface ChatbotTestResult {
  status: string;
  to: string;
  error: string | null;
}

export function useSendChatbotTest() {
  return useMutation({
    mutationFn: (body: { to: string; body?: string }) =>
      apiClient
        .post<{ data: ChatbotTestResult }>('/whatsapp-agent/admin/test', body)
        .then((r) => r.data.data),
  });
}
