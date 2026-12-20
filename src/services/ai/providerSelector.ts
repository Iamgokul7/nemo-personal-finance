import { interpretQuestion, renderLocalAnswer } from './localAssistant';
import type { RemoteGeminiProvider } from './remoteGemini';
import type { AssistantOptions, AssistantProvider, AssistantReply, FinancialContext } from './types';

// Only common finance vocabulary leaves the device when using intent-only mode.
const publicWords = new Set(('a an and are about after all amount amounts am are available balance budget budgets category categories ' +
  'change compare completed current do does each expenses expense financial finances finished for goal goals have how i in income ' +
  'is last left list monthly money most my next of on or overdue per plan planned progress recent recorded remaining save saved ' +
  'saving savings should show spent spending spent summary target targets the this to total totals transactions upcoming what when ' +
  'where which with work would largest biggest highest over overspending much me out outflow outflows breakdown distribution fixed variable ' +
  'required need needs needed rate month months status done achieved reached by now started').split(/\s+/));

function publicQuestion(question: string) {
  const tokens = question.toLowerCase().replace(/[?.,!]/g, ' ').trim().split(/\s+/).filter(Boolean);
  return tokens.length && tokens.every(token => publicWords.has(token)) ? tokens.join(' ') : undefined;
}

export function createAssistantProvider(remote?: RemoteGeminiProvider): AssistantProvider {
  async function respond(question: string, context: FinancialContext | null, options?: AssistantOptions): Promise<AssistantReply> {
    const interpretation = interpretQuestion(question, context, options?.previousQuestion);
    const warning = context && context.transactions === null
      ? '\nRecorded transactions could not be read. Totals shown use your onboarding amounts only.' : '';
    const content = renderLocalAnswer(context, interpretation) + warning;
    if (!options?.remoteOptIn) return { content, mode: 'offline' };
    if (!remote || !context || options.signal?.aborted || interpretation.intent === 'sensitive' || interpretation.intent === 'change') {
      return { content, mode: 'fallback' };
    }

    // Prefer full grounded multi-turn Gemini conversation when configured on the Render backend.
    if (remote.chat) {
      try {
        const reply = await remote.chat(question, context, options.history, options.signal);
        if (reply) {
          return { content: reply + warning, mode: 'online' };
        }
      } catch {
        // Fall through cleanly to local zero-hallucination engine.
      }
    }

    const safe = publicQuestion(question);
    if (!safe) return { content, mode: 'fallback' };
    try {
      const intent = await remote.classify(safe, options.signal);
      if (intent && intent !== 'help' && (interpretation.intent === 'help' || intent === interpretation.intent)) {
        return { content: renderLocalAnswer(context, { ...interpretation, intent }) + warning, mode: 'online' };
      }
    } catch {
      // Local calculations remain available when the server cannot respond.
    }
    return { content, mode: 'fallback' };
  }
  return {
    respond,
    async answer(question, context, options) { return (await respond(question, context, options)).content; },
  };
}
