import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ResolvedIdentity } from '../dto/agent-intent';
import { ChatTurn, ConversationStore } from './conversation.store';
import { buildSystemPrompt } from './system-prompt';
import { ToolRegistry } from './tool-registry.service';

/**
 * El cerebro del bot: ejecuta el bucle de "agente" con function-calling de
 * OpenAI. Recibe un mensaje de texto (ya transcrito si venía como voz),
 * mantiene el historial de la conversación y deja que el modelo invoque
 * herramientas hasta producir una respuesta en lenguaje natural.
 *
 * Usamos `fetch` directo (sin el SDK de OpenAI) para no añadir dependencias,
 * en coherencia con audio-processor/intent-parser ya existentes.
 */
@Injectable()
export class ChatbotService {
  private readonly logger = new Logger(ChatbotService.name);
  private readonly apiKey?: string;
  private readonly model: string;
  /** Tope de iteraciones de tool-calling por mensaje (evita bucles). */
  private readonly maxIterations = 8;

  constructor(
    config: ConfigService,
    private readonly history: ConversationStore,
    private readonly registry: ToolRegistry,
  ) {
    this.apiKey = config.get<string>('OPENAI_API_KEY');
    this.model =
      config.get<string>('WHATSAPP_BOT_MODEL') ??
      config.get<string>('OPENAI_LLM_MODEL') ??
      'gpt-4o-mini';
  }

  /** ¿Está el bot operativo? (depende de la API key del LLM). */
  get enabled(): boolean {
    return Boolean(this.apiKey);
  }

  /**
   * Procesa un mensaje del usuario y devuelve la respuesta a enviar por WhatsApp.
   * `convKey` aísla el historial y las acciones pendientes por conversación.
   */
  async handle(identity: ResolvedIdentity, userText: string, convKey: string): Promise<string> {
    if (!this.apiKey) {
      return 'El asistente no está configurado (falta la clave del modelo). Avisa al administrador.';
    }

    const history = await this.history.getHistory(convKey);
    history.push({ role: 'user', content: userText });

    const reply = await this.runAgent(identity, history, convKey);

    await this.history.setHistory(convKey, history);
    return reply;
  }

  /** Bucle de razonamiento: pide al modelo, ejecuta tools, repite. */
  private async runAgent(
    identity: ResolvedIdentity,
    history: ChatTurn[],
    convKey: string,
  ): Promise<string> {
    const system: ChatTurn = { role: 'system', content: buildSystemPrompt(identity) };
    const tools = this.registry.openaiTools();

    for (let i = 0; i < this.maxIterations; i++) {
      const message = await this.callLlm([system, ...history], tools);
      // Guardamos el turno del asistente tal cual (puede traer tool_calls).
      history.push(message);

      const toolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
      if (toolCalls.length === 0) {
        const content = (message.content ?? '').toString().trim();
        return content || 'No tengo una respuesta para eso.';
      }

      for (const tc of toolCalls as RawToolCall[]) {
        if (tc?.type !== 'function' || !tc.function) continue;
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(tc.function.arguments || '{}');
        } catch {
          args = {};
        }
        const output = await this.registry.execute(tc.function.name, args, identity, convKey);
        history.push({ role: 'tool', tool_call_id: tc.id, content: output });
      }
    }

    return 'No pude completar la consulta (demasiados pasos). ¿Puedes reformularla más concreta?';
  }

  /** Una llamada al endpoint de chat completions. Devuelve el mensaje del asistente. */
  private async callLlm(messages: ChatTurn[], tools: unknown[]): Promise<ChatTurn> {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.2,
        max_tokens: 1024,
        messages,
        tools,
        tool_choice: 'auto',
      }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`LLM respondió HTTP ${res.status}: ${detail.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      choices?: { message?: ChatTurn }[];
    };
    const message = data.choices?.[0]?.message;
    if (!message) throw new Error('Respuesta del LLM sin mensaje');
    return message;
  }
}

/** Forma mínima de un tool_call de OpenAI que nos interesa. */
interface RawToolCall {
  id: string;
  type: string;
  function?: { name: string; arguments: string };
}
