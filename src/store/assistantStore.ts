import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { z } from 'zod';

import { assistantProvider, maxQuestionLength, maxReplyLength, readFinancialContext, remoteAssistantAvailable, type ChatMessage } from '@/services/ai';
import type { AssistantProvider } from '@/services/ai/types';
import { useCloudSyncStore } from '@/services/sync/cloudSync';
import { currentProfileScope } from './profileScope';
import { useLocalSession } from './localSessionStore';

const historyLimit = 40;
const maxConversations = 20;
const legacyKey = 'nemo.assistant.v1';
const v2KeyFor = (scope: string) => 'nemo.assistant.v2.' + scope;
const v3KeyFor = (scope: string) => 'nemo.assistant.v3.' + scope;

const messageSchema = z.object({
  id: z.string().min(1),
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(maxReplyLength),
  createdAt: z.iso.datetime(),
  mode: z.enum(['offline', 'online', 'fallback']).optional(),
}).refine(({ role, content }) => role !== 'user' || content.length <= maxQuestionLength);

const v2HistorySchema = z.object({
  version: z.literal(1),
  messages: z.array(messageSchema).max(historyLimit).refine(messages => (
    messages.length % 2 === 0 && new Set(messages.map(m => m.id)).size === messages.length &&
    messages.every((m, i) => m.role === (i % 2 === 0 ? 'user' : 'assistant'))
  )),
});

export type ConversationThread = {
  readonly id: string;
  readonly title: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly messages: readonly ChatMessage[];
};

const threadSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(80),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  messages: z.array(messageSchema).max(historyLimit),
});

const v3StoreSchema = z.object({
  version: z.literal(2),
  activeId: z.string().min(1),
  conversations: z.array(threadSchema).max(maxConversations),
});

type PersistedV3 = z.infer<typeof v3StoreSchema>;

function makeTitle(text: string): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  return clean.length > 36 ? clean.slice(0, 35).trimEnd() + '…' : clean || 'New conversation';
}

function makeThread(id: string, messages: readonly ChatMessage[] = [], title = 'New conversation'): ConversationThread {
  const now = new Date().toISOString();
  return {
    id,
    title: messages.length ? makeTitle(messages[0].content) : title,
    createdAt: messages[0]?.createdAt ?? now,
    updatedAt: messages.at(-1)?.createdAt ?? now,
    messages,
  };
}

function parseV2(raw: string): readonly ChatMessage[] | undefined {
  try {
    return v2HistorySchema.safeParse(JSON.parse(raw)).data?.messages;
  } catch {
    return undefined;
  }
}

function parseV3(raw: string): PersistedV3 | undefined {
  try {
    return v3StoreSchema.safeParse(JSON.parse(raw)).data;
  } catch {
    return undefined;
  }
}

type AssistantStore = {
  scope?: string;
  activeId?: string;
  conversations: readonly ConversationThread[];
  messages: readonly ChatMessage[];
  pendingMessage?: ChatMessage;
  isLoading: boolean;
  hydrated: boolean;
  error?: string;
  corrupt: boolean;
  remoteOptIn: boolean;
  setRemoteOptIn: (enabled: boolean) => void;
  hydrate: () => Promise<void>;
  sendMessage: (text: string) => Promise<boolean>;
  retryLastMessage: () => Promise<boolean>;
  discardPending: () => void;
  cancelRequest: () => void;
  resetScope: () => void;
  newConversation: () => void;
  selectConversation: (id: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<boolean>;
  clearConversation: () => Promise<boolean>;
  clearAllConversations: () => Promise<boolean>;
};

export function createAssistantStore(
  provider: AssistantProvider = assistantProvider,
  readContext = readFinancialContext,
  defaultRemoteOptIn = false,
) {
  return create<AssistantStore>((set, get) => {
    let generation = 0;
    let sequence = 0;
    let loading: Promise<void> | undefined;
    let controller: AbortController | undefined;
    let writes: Promise<unknown> = Promise.resolve();

    function nextThreadId() {
      return `conv:${Date.now().toString(36)}:${sequence++}`;
    }

    function cancelRequest() {
      if (!controller) return;
      ++generation;
      controller?.abort();
      controller = undefined;
      set({ isLoading: false, pendingMessage: undefined });
    }

    function resetScope() {
      cancelRequest();
      ++generation;
      loading = undefined;
      set({
        scope: undefined,
        activeId: undefined,
        conversations: [],
        messages: [],
        hydrated: false,
        isLoading: false,
        pendingMessage: undefined,
        error: undefined,
        corrupt: false,
        remoteOptIn: false,
      });
    }

    function persistV3(scope: string, activeId: string, conversations: readonly ConversationThread[]) {
      const payload: PersistedV3 = {
        version: 2,
        activeId,
        conversations: conversations.slice(0, maxConversations).map((t) => ({
          ...t,
          messages: [...t.messages].slice(-historyLimit),
        })),
      };
      const write = writes.then(() => AsyncStorage.setItem(v3KeyFor(scope), JSON.stringify(payload)));
      writes = write.catch(() => {});
      void write.then(() => {
        const uid = useLocalSession.getState().identity?.uid;
        if (uid) useCloudSyncStore.getState().schedulePush(uid);
      }).catch(() => {});
      return write;
    }

    const active = (scope: string, version: number) =>
      get().scope === scope && currentProfileScope() === scope && generation === version;

    async function respond(userMessage: ChatMessage) {
      const scope = get().scope;
      if (!scope || scope !== currentProfileScope()) return false;
      const version = ++generation;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      set({ pendingMessage: userMessage, isLoading: true, error: undefined });
      try {
        const context = await readContext();
        if (!active(scope, version)) return false;
        const currentMessages = get().messages;
        const previousQuestion = [...currentMessages].reverse().find(m => m.role === 'user')?.content;
        const history = currentMessages.slice(-6).map(({ role, content }) => ({ role, content }));
        const options = { remoteOptIn: get().remoteOptIn, signal: request.signal, previousQuestion, history };
        const result = provider.respond
          ? await provider.respond(userMessage.content, context, options)
          : { content: await provider.answer(userMessage.content, context, options), mode: 'offline' as const };
        if (!active(scope, version)) return false;
        const content = result.content.trim();
        if (!content || content.length > maxReplyLength) throw new Error('Invalid response');
        const reply: ChatMessage = {
          id: userMessage.id + ':reply',
          role: 'assistant',
          content,
          createdAt: new Date().toISOString(),
          mode: result.mode,
        };
        const updatedMessages = [...currentMessages, userMessage, reply].slice(-historyLimit);
        const currentId = get().activeId ?? nextThreadId();
        const existing = get().conversations.find(c => c.id === currentId);
        const updatedThread: ConversationThread = existing
          ? {
            ...existing,
            title: existing.messages.length ? existing.title : makeTitle(userMessage.content),
            updatedAt: reply.createdAt,
            messages: updatedMessages,
          }
          : makeThread(currentId, updatedMessages, makeTitle(userMessage.content));
        const conversations = [
          updatedThread,
          ...get().conversations.filter(c => c.id !== currentId),
        ].slice(0, maxConversations);
        await persistV3(scope, updatedThread.id, conversations);
        if (!active(scope, version)) return false;
        set({
          activeId: updatedThread.id,
          conversations,
          messages: updatedMessages,
          pendingMessage: undefined,
        });
        return true;
      } catch {
        if (active(scope, version)) set({ error: 'Nemo could not read or save this reply. Please retry.' });
        return false;
      } finally {
        if (active(scope, version)) {
          controller = undefined;
          set({ isLoading: false });
        }
      }
    }

    return {
      conversations: [],
      messages: [],
      isLoading: false,
      hydrated: false,
      corrupt: false,
      remoteOptIn: defaultRemoteOptIn,
      cancelRequest,
      resetScope,
      setRemoteOptIn: enabled => { if (!get().isLoading) set({ remoteOptIn: enabled }); },

      hydrate: () => {
        const scope = currentProfileScope();
        if (!scope) { resetScope(); return Promise.resolve(); }
        if (get().scope === scope && get().hydrated) return Promise.resolve();
        if (get().scope === scope && loading) return loading;
        resetScope();
        const version = generation;
        set({ scope });
        loading = (async () => {
          try {
            await writes;
            const rawV3 = await AsyncStorage.getItem(v3KeyFor(scope));
            if (rawV3 !== null) {
              const parsed = parseV3(rawV3);
              if (!active(scope, version)) return;
              if (!parsed) {
                set({ hydrated: true, corrupt: true, error: 'Saved chat history could not be read. Clear it to start again.' });
                return;
              }
              const activeThread = parsed.conversations.find(c => c.id === parsed.activeId) ?? parsed.conversations[0];
              set({
                activeId: activeThread?.id ?? nextThreadId(),
                conversations: parsed.conversations,
                messages: activeThread?.messages ?? [],
                hydrated: true,
                corrupt: false,
                error: undefined,
              });
              return;
            }

            // One-time safe migration from v2 (or legacy v1) single-thread storage.
            let legacyRaw = await AsyncStorage.getItem(v2KeyFor(scope));
            if (legacyRaw === null) {
              const legacy = await AsyncStorage.getItem(legacyKey);
              const owner = scope.slice(0, scope.lastIndexOf('.'));
              const ownerKey = 'nemo.assistant.legacy-owner.v1';
              const claimed = await AsyncStorage.getItem(ownerKey);
              if (legacy && (!claimed || claimed === owner) && active(scope, version)) {
                await AsyncStorage.setItem(ownerKey, owner);
                legacyRaw = legacy;
              }
            }
            if (!active(scope, version)) return;
            const migratedMessages = legacyRaw === null ? [] : parseV2(legacyRaw);
            if (!migratedMessages) {
              set({ hydrated: true, corrupt: true, error: 'Saved chat could not be read. Clear it to start again.' });
              return;
            }
            const id = nextThreadId();
            const conversations = migratedMessages.length ? [makeThread(id, migratedMessages)] : [];
            if (conversations.length) await persistV3(scope, id, conversations);
            set({
              activeId: id,
              conversations,
              messages: migratedMessages,
              hydrated: true,
              corrupt: false,
              error: undefined,
            });
          } catch {
            if (active(scope, version)) set({ error: 'Nemo could not open your conversation. Please retry.' });
          } finally {
            if (version === generation) loading = undefined;
          }
        })();
        return loading;
      },

      sendMessage: async text => {
        const content = text.trim();
        const { hydrated, isLoading, pendingMessage, messages, corrupt, scope } = get();
        if (!hydrated || corrupt || scope !== currentProfileScope() || isLoading || pendingMessage || !content || content.length > maxQuestionLength) {
          return false;
        }
        const now = new Date();
        let id: string;
        do { id = 'message:' + now.getTime() + ':' + sequence++; } while (messages.some(m => m.id === id));
        return respond({ id, role: 'user', content, createdAt: now.toISOString() });
      },

      retryLastMessage: async () => {
        const { hydrated, pendingMessage, isLoading } = get();
        return hydrated && pendingMessage && !isLoading ? respond(pendingMessage) : false;
      },

      discardPending: () => { if (!get().isLoading) set({ pendingMessage: undefined, error: undefined }); },

      newConversation: () => {
        if (get().isLoading) return;
        const id = nextThreadId();
        set({ activeId: id, messages: [], pendingMessage: undefined, error: undefined, corrupt: false });
      },

      selectConversation: async id => {
        const { scope, conversations, isLoading } = get();
        if (!scope || isLoading) return;
        const target = conversations.find(c => c.id === id);
        if (!target) return;
        set({ activeId: target.id, messages: target.messages, pendingMessage: undefined, error: undefined, corrupt: false });
        try {
          await persistV3(scope, target.id, conversations);
        } catch {
          // Non-fatal: active selection still updates in memory.
        }
      },

      deleteConversation: async id => {
        const { scope, hydrated, isLoading, conversations, activeId } = get();
        if (!scope || scope !== currentProfileScope() || !hydrated || isLoading) return false;
        const remaining = conversations.filter(c => c.id !== id);
        const nextActive = activeId === id ? (remaining[0]?.id ?? nextThreadId()) : (activeId ?? nextThreadId());
        const nextMessages = remaining.find(c => c.id === nextActive)?.messages ?? [];
        try {
          await persistV3(scope, nextActive, remaining);
          set({
            conversations: remaining,
            activeId: nextActive,
            messages: nextMessages,
            pendingMessage: undefined,
            corrupt: false,
            error: undefined,
          });
          return true;
        } catch {
          set({ error: 'Could not delete conversation. Please try again.' });
          return false;
        }
      },

      clearAllConversations: async () => {
        const activeScope = get().scope ?? currentProfileScope();
        if (!activeScope || get().isLoading) return false;
        const version = ++generation;
        set({ isLoading: true, error: undefined });
        try {
          const nextId = nextThreadId();
          await persistV3(activeScope, nextId, []);
          await AsyncStorage.removeItem(v2KeyFor(activeScope)).catch(() => {});
          if (generation !== version) return false;
          set({
            scope: activeScope,
            activeId: nextId,
            conversations: [],
            messages: [],
            pendingMessage: undefined,
            corrupt: false,
            hydrated: true,
          });
          return true;
        } catch {
          if (generation === version) set({ error: 'Could not clear conversation history. Please retry.' });
          return false;
        } finally {
          if (generation === version) set({ isLoading: false });
        }
      },

      clearConversation: async () => {
        const { scope, hydrated, isLoading, activeId, conversations } = get();
        if (!scope || scope !== currentProfileScope() || !hydrated || isLoading) return false;
        const version = ++generation;
        set({ isLoading: true, error: undefined });
        try {
          const remaining = activeId ? conversations.filter(c => c.id !== activeId) : [];
          const nextId = nextThreadId();
          await persistV3(scope, nextId, remaining);
          if (!active(scope, version)) return false;
          set({
            activeId: nextId,
            conversations: remaining,
            messages: [],
            pendingMessage: undefined,
            corrupt: false,
          });
          return true;
        } catch {
          if (active(scope, version)) set({ error: 'Nemo could not clear your conversation. Please retry.' });
          return false;
        } finally {
          if (active(scope, version)) set({ isLoading: false });
        }
      },
    };
  });
}

export const useAssistantStore = createAssistantStore(assistantProvider, readFinancialContext, remoteAssistantAvailable);
useLocalSession.subscribe((state, previous) => {
  if (state.signedIn !== previous.signedIn || state.identity?.uid !== previous.identity?.uid) {
    useAssistantStore.getState().resetScope();
  }
});
