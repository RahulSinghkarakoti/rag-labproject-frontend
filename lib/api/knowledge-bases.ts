import { api } from "./client";
import type {
  KnowledgeBase,
  CreateKnowledgeBaseInput,
  UpdateKnowledgeBaseInput,
  KnowledgeBaseStats,
} from "@/lib/types/knowledge-base";

export const knowledgeBaseApi = {
  list: (projectId: string) =>
    api.get<KnowledgeBase[]>(`/projects/${projectId}/knowledge-bases`),
  get: (projectId: string, kbId: string) =>
    api.get<KnowledgeBase>(`/projects/${projectId}/knowledge-bases/${kbId}`),
  create: (projectId: string, input: CreateKnowledgeBaseInput) =>
    api.post<KnowledgeBase, CreateKnowledgeBaseInput>(
      `/projects/${projectId}/knowledge-bases`,
      input,
    ),
  update: (projectId: string, kbId: string, input: UpdateKnowledgeBaseInput) =>
    api.patch<KnowledgeBase, UpdateKnowledgeBaseInput>(
      `/projects/${projectId}/knowledge-bases/${kbId}`,
      input,
    ),
  delete: (projectId: string, kbId: string) =>
    api.delete<void>(`/projects/${projectId}/knowledge-bases/${kbId}`),
  stats: (projectId: string, kbId: string) =>
    api.get<KnowledgeBaseStats>(`/projects/${projectId}/knowledge-bases/${kbId}/stats`),
  reindex: (projectId: string, kbId: string) =>
    api.post<{ total_documents: number; queued_count: number }>(
      `/projects/${projectId}/knowledge-bases/${kbId}/reindex`,
      {},
    ),
};
