"use client";

import {
  AssistantRuntimeProvider,
  AuiConfig,
  ExportedMessageRepository,
  Tools,
  type ChatModelAdapter,
  type ThreadMessageLike,
  useLocalRuntime,
} from "@assistant-ui/react";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { threadApi, type ThreadMessage } from "@/lib/thread-api";
import { useThreadStore } from "@/lib/thread-store";
import { useThreadConfigStore } from "@/lib/config-store";
import { ThreadMessageLoader } from "@/components/ui/ascii-loader";
import toolkit from "./toolkit";

type MyRuntimeProviderProps = {
  children: ReactNode;
  threadId: string | null;
};

function toThreadMessage(message: ThreadMessage): ThreadMessageLike {
  const content = message.content ?? "";
  const isInterrupted =
    message.status === "cancelled" ||
    (message.metadata && (message.metadata as Record<string, unknown>).interrupted_by_user === true) ||
    content.includes("[User interrupted this response]") ||
    content.includes("[Generation stopped by user]");

  if (message.role === "assistant") {
    return {
      id: message.id,
      role: "assistant",
      content,
      metadata: {
        custom: {
          output_message_id: message.id,
          run_id: message.metadata?.run_id,
          interrupted_by_user: isInterrupted,
          context_window: (message.metadata as Record<string, unknown> | undefined)?.context_window,
          duration_ms: (message.metadata as Record<string, unknown> | undefined)?.duration_ms,
        },
      },
    };
  }

  if (message.role === "human") {
    return { id: message.id, role: "user", content };
  }

  return {
    id: message.id,
    role: message.role === "tool" ? "assistant" : "system",
    content,
  };
}

function toBranchableHistory(messages: ThreadMessage[]) {
  let previousAssistantId: string | null = null;
  const items = messages.map((message) => {
    let parentId: string | null;
    if (message.parent_message_id !== undefined && message.parent_message_id !== null) {
      parentId = message.parent_message_id;
    } else if (message.role === "human" && (message.sequence === 1 || !previousAssistantId)) {
      parentId = null;
    } else {
      parentId = previousAssistantId;
    }
    if (message.role === "assistant" || message.role === "tool") {
      previousAssistantId = message.id;
    }
    return { message: toThreadMessage(message), parentId };
  });

  return ExportedMessageRepository.fromBranchableArray(items, {
    headId: messages.at(-1)?.id ?? null,
  });
}

function RuntimeLoading({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  return (
    <div className="flex h-full w-full items-center justify-center p-6 text-sm font-mono text-foreground bg-[#0a0a0f]">
      {error ? (
        <div className="space-y-3 text-center">
          <p className="text-destructive text-xs uppercase font-bold">&gt; UNABLE_TO_LOAD_CONVERSATION_HISTORY</p>
          <button
            type="button"
            className="cyber-chamfer-sm border border-accent bg-[#12121a] px-3 py-1 text-xs font-bold uppercase text-accent hover:bg-accent hover:text-[#0a0a0f]"
            onClick={onRetry}
          >
            [ RETRY_FETCH ]
          </button>
        </div>
      ) : (
        <ThreadMessageLoader label="FETCHING_CONVERSATION_HISTORY" />
      )}
    </div>
  );
}

function extractMessageContent(msg: unknown): string {
  if (!msg || typeof msg !== "object") return "";
  const message = msg as { content?: unknown };
  if (typeof message.content === "string") return message.content;
  if (Array.isArray(message.content)) {
    return message.content
      .map((part) => {
        if (!part) return "";
        if (typeof part === "string") return part;
        if (typeof part === "object" && "text" in part && typeof part.text === "string") {
          return part.text;
        }
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

function extractFollowupSuggestions(text: string): string[] {
  if (!text) return [];
  const markerRegex = /(?:^|\r?\n)(?:#{1,4}\s*|\*\*|__)?(?:Suggested Follow-?ups?|Follow-?up Questions)(?:[:\*\*__\s]*)\r?\n([\s\S]*)$/i;
  const match = markerRegex.exec(text);
  if (!match) return [];
  const followupsBlock = match[1];
  const lines = followupsBlock.split(/\r?\n/);
  const suggestions: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    const itemMatch = trimmed.match(/^(?:\d+[\.\)]|[-*•])\s+(.+)$/);
    if (itemMatch) {
      let cleaned = itemMatch[1].trim();
      cleaned = cleaned.replace(/^[\*"'\s]+|[\*"'\s]+$/g, "").trim();
      if (cleaned.length > 5 && cleaned.length < 250) {
        suggestions.push(cleaned);
      }
    }
  }
  return suggestions;
}

export function MyRuntimeProvider({
  children,
  threadId,
}: MyRuntimeProviderProps) {
  const threadMessages = useThreadStore((state) => (threadId ? state.messages[threadId] : undefined));
  const messagesStatus = useThreadStore((state) => state.messagesStatus);
  const error = useThreadStore((state) => state.messagesError);
  const fetchMessages = useThreadStore((state) => state.fetchMessages);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!threadId) {
      return;
    }

    void fetchMessages(threadId).catch(() => undefined);
  }, [retry, threadId]);

  if (threadId && !threadMessages) {
    return <RuntimeLoading error={error} onRetry={() => setRetry((value) => value + 1)} />;
  }

  const messages = (threadMessages ?? [])
    .slice()
    .sort((a, b) => {
      if (a.sequence !== b.sequence) return a.sequence - b.sequence;
      const aTime = typeof a.metadata?.created_at === "string" ? new Date(a.metadata.created_at).getTime() : 0;
      const bTime = typeof b.metadata?.created_at === "string" ? new Date(b.metadata.created_at).getTime() : 0;
      return aTime - bTime;
    });
  return <RuntimeInner threadId={threadId} messages={messages}>{children}</RuntimeInner>;
}

function RuntimeInner({
  children,
  threadId,
  messages,
}: MyRuntimeProviderProps & { messages: ThreadMessage[] }) {
  const sendMessage = useThreadStore((state) => state.sendMessage);
  const editMessage = useThreadStore((state) => state.editMessage);
  const retryMessage = useThreadStore((state) => state.retryMessage);
  const clearPendingMessageAction = useThreadStore((state) => state.clearPendingMessageAction);

  const chatModel = useMemo<ChatModelAdapter>(() => ({
    async *run({ messages: threadMessages, abortSignal }) {
      const lastUserMessage = [...threadMessages].reverse().find((message) => message.role === "user");
      const clientUserMessageId = lastUserMessage?.id;
      const content = typeof lastUserMessage?.content === "string"
        ? lastUserMessage.content
        : lastUserMessage?.content
          ?.filter((part) => part.type === "text")
          .map((part) => part.text)
          .join("\n") ?? "";
      if (!threadId) throw new Error("No thread selected");
      const pendingAction = useThreadStore.getState().pendingMessageAction;
      clearPendingMessageAction();
      let response: Response;
      if (abortSignal?.aborted) return;

      try {
        if (pendingAction?.type === "edit") {
          const resolvedMessageId = useThreadStore.getState().resolveBackendMessageId(pendingAction.messageId, threadId);
          response = await editMessage(threadId, resolvedMessageId, content, abortSignal);
        } else if (pendingAction?.type === "retry") {
          const resolvedMessageId = useThreadStore.getState().resolveBackendMessageId(pendingAction.messageId, threadId);
          response = await retryMessage(threadId, resolvedMessageId, abortSignal);
        } else {
          response = await sendMessage(threadId, content, abortSignal);
        }
      } catch (err: any) {
        if (err?.name === "AbortError" || abortSignal?.aborted) {
          return;
        }
        throw err;
      }

      if (abortSignal?.aborted) return;
      if (!response.body) throw new Error("Message response has no body");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamedContent = "";
      let completed = false;
      let runId: unknown;
      let userMessageId: unknown;
      let contextWindow: unknown = null;

      const consumeFrame = (frame: string) => {
        const lines = frame.split(/\r?\n/).filter((line) => !line.startsWith(":"));
        const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
        const data = lines
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        if (!data || data === "[DONE]") return { event, payload: null };
        try {
          return { event, payload: JSON.parse(data) as Record<string, unknown> };
        } catch {
          return { event, payload: null };
        }
      };

      const onAbort = () => {
        try {
          reader.cancel().catch(() => undefined);
          if (runId) {
            useThreadStore.getState().cancelLiveRun(String(runId));
            void threadApi.cancelRun(String(runId)).catch(() => undefined);
          }
        } catch {
          // ignore
        }
      };

      if (abortSignal) {
        if (abortSignal.aborted) {
          onAbort();
          return;
        }
        abortSignal.addEventListener("abort", onAbort, { once: true });
      }

      try {
        while (true) {
          if (abortSignal?.aborted) break;

          const { done, value } = await reader.read();

          if (abortSignal?.aborted) break;

          buffer += decoder.decode(value, { stream: !done });
          const frames = buffer.split(/\r?\n\r?\n/);
          buffer = frames.pop() ?? "";
          if (done && buffer.trim()) {
            frames.push(buffer);
            buffer = "";
          }

          for (const frame of frames) {
            const { event, payload } = consumeFrame(frame);
            if (!payload) continue;
            if (completed) continue;
            if (event === "started") {
              runId = payload.run_id;
              userMessageId = payload.message_id;
              if (clientUserMessageId && typeof userMessageId === "string") {
                useThreadStore.getState().registerMessageIdMapping(clientUserMessageId, userMessageId);
              }
              if (runId) {
                useThreadStore.getState().initLiveRun(
                  String(runId),
                  threadId,
                  typeof userMessageId === "string" ? userMessageId : null,
                  clientUserMessageId
                );
              }
              yield {
                content: [{ type: "text", text: "" }],
                metadata: {
                  custom: { run_id: runId, user_message_id: userMessageId },
                },
              };
              continue;
            }
            if (event === "config_updated" || payload.type === "config_updated") {
              const updatedConfig = (payload.config as any) ?? null;
              const pipelineVersion =
                typeof payload.pipeline_version === "number" ? payload.pipeline_version : null;
              if (threadId && updatedConfig) {
                useThreadConfigStore.getState().setConfig(threadId, updatedConfig);
              }
              if (threadId && pipelineVersion) {
                useThreadStore.getState().latestPipelineVersions[threadId] = pipelineVersion;
              }
              continue;
            }
            if (
              event === "step_start" ||
              event === "step_complete" ||
              event === "step_failed" ||
              event === "step_cancelled" ||
              payload.type === "step_start" ||
              payload.type === "step_complete" ||
              payload.type === "step_failed" ||
              payload.type === "step_cancelled"
            ) {
              const step = payload.step as any;
              if (step && runId) {
                useThreadStore.getState().updateLiveRunStep(String(runId), step);
              }
              continue;
            }
            if (event === "error" || payload.type === "error") {
              if (runId) {
                useThreadStore.getState().failLiveRun(String(runId), payload.error);
              }
              const error = payload.error;
              throw new Error(
                typeof error === "object" && error !== null && "message" in error
                  ? String(error.message)
                  : String(error ?? "Message request failed"),
              );
            }
            if (event === "context_status" || payload.type === "context_status") {
              contextWindow = payload;
              continue;
            }
            if (event === "token" || payload.type === "token") {
              streamedContent += String(payload.content ?? "");
              yield {
                content: [{ type: "text", text: streamedContent }],
                metadata: {
                  custom: { run_id: runId, user_message_id: userMessageId, context_window: contextWindow },
                },
              };
            }
            if (event === "complete" || payload.type === "complete") {
              completed = true;
              if (payload.context_window) {
                contextWindow = payload.context_window;
              }
              if (runId) {
                useThreadStore.getState().completeLiveRun(
                  String(runId),
                  typeof payload.output_message_id === "string" ? payload.output_message_id : null,
                  typeof payload.response === "string" ? payload.response : streamedContent
                );
              }
              const finalContent = String(payload.response ?? streamedContent);
              streamedContent = finalContent;
              const durationMs = typeof payload.duration_ms === "number" ? payload.duration_ms : undefined;
              yield {
                content: [{ type: "text", text: finalContent }],
                metadata: {
                  custom: {
                    output_message_id: payload.output_message_id,
                    run_id: payload.run_id ?? runId,
                    user_message_id: userMessageId,
                    context_window: contextWindow,
                    duration_ms: durationMs,
                  },
                },
              };
            }
            if (event === "cancelled" || payload.type === "cancelled") {
              completed = true;
              if (runId) {
                useThreadStore.getState().cancelLiveRun(
                  String(runId),
                  typeof payload.output_message_id === "string" ? payload.output_message_id : null
                );
              }
              const finalContent = String(payload.response ?? streamedContent);
              streamedContent = finalContent;
              const durationMs = typeof payload.duration_ms === "number" ? payload.duration_ms : undefined;
              yield {
                content: [{ type: "text", text: finalContent }],
                metadata: {
                  custom: {
                    output_message_id: payload.output_message_id,
                    run_id: payload.run_id ?? runId,
                    user_message_id: userMessageId,
                    interrupted_by_user: true,
                    context_window: contextWindow,
                    duration_ms: durationMs,
                  },
                },
              };
              return;
            }
          }
          if (done) break;
        }
      } catch (err: any) {
        if (err?.name === "AbortError" || abortSignal?.aborted) {
          if (runId) {
            useThreadStore.getState().cancelLiveRun(String(runId));
          }
          if (streamedContent || runId) {
            yield {
              content: [{ type: "text", text: streamedContent }],
              metadata: {
                custom: {
                  run_id: runId,
                  user_message_id: userMessageId,
                  interrupted_by_user: true,
                  context_window: contextWindow,
                },
              },
            };
          }
          return;
        }
        throw err;
      } finally {
        if (abortSignal) {
          abortSignal.removeEventListener("abort", onAbort);
        }
      }

      if (abortSignal?.aborted) {
        if (runId) {
          useThreadStore.getState().cancelLiveRun(String(runId));
        }
        if (streamedContent || runId) {
          yield {
            content: [{ type: "text", text: streamedContent }],
            metadata: {
              custom: {
                run_id: runId,
                user_message_id: userMessageId,
                interrupted_by_user: true,
                context_window: contextWindow,
              },
            },
          };
        }
        return;
      }

      if (!completed) throw new Error("Message stream ended before completion");
    },
  }), [clearPendingMessageAction, editMessage, retryMessage, sendMessage, threadId]);

  const history = useMemo(() => toBranchableHistory(messages), [messages]);
  const runtime = useLocalRuntime(chatModel, {
    adapters: {
      history: {
        load: async () => history,
        append: async () => {},
      },
      suggestion: {
        generate: async ({ messages: threadMsgs }) => {
          const lastAssistant = [...threadMsgs].reverse().find((m) => m.role === "assistant");
          if (!lastAssistant) return [];
          const text = extractMessageContent(lastAssistant);
          const followups = extractFollowupSuggestions(text);
          return followups.map((prompt) => ({
            prompt,
            title: prompt,
          }));
        },
      },
    },
  });
  const config = AuiConfig({
    tools: Tools({ toolkit }),
  });

  return (
    <AssistantRuntimeProvider config={config} runtime={runtime}>
      {children}
    </AssistantRuntimeProvider>
  );
}
