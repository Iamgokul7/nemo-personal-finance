import { fetch } from 'expo/fetch';

import { createAssistantProvider } from './providerSelector';
import { createRemoteGeminiProvider, getApiBaseUrl, getRemoteEndpoint } from './remoteGemini';

export { readFinancialContext } from './context';
export { checkAssistantResponse } from './responseGuard';
export { maxQuestionLength, maxReplyLength, type ChatMessage } from './types';

const allowDevHttp = typeof __DEV__ !== 'undefined' && __DEV__;
const configuredUrl = process.env.EXPO_PUBLIC_NEMO_API_URL || process.env.EXPO_PUBLIC_NEMO_ASSISTANT_URL;
export const nemoApiBaseUrl = getApiBaseUrl(configuredUrl, allowDevHttp);
const intentEndpoint = getRemoteEndpoint(configuredUrl, allowDevHttp) ?? (nemoApiBaseUrl ? `${nemoApiBaseUrl}/v1/assistant/intent` : undefined);
const chatEndpoint = nemoApiBaseUrl ? `${nemoApiBaseUrl}/v1/assistant/chat` : undefined;

export const remoteAssistantAvailable = Boolean(intentEndpoint);
// Keep redirect handling native to Expo even if the host overrides global fetch.
export const assistantProvider = createAssistantProvider(
  intentEndpoint ? createRemoteGeminiProvider(intentEndpoint, fetch, 4000, chatEndpoint, 9500) : undefined,
);
