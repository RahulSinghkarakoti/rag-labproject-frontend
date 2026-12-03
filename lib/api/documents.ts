import { api } from "./client";
import type { DocumentItem, DocumentChunk } from "@/lib/types/document";

export type UploadDocumentsResponse = {
  project_id: string;
  knowledge_base_id: string;
  documents: DocumentItem[];
  total: number;
};

export const documentApi = {
  list: (projectId: string, kbId: string) =>
    api.get<DocumentItem[]>(
      `/projects/${projectId}/knowledge-bases/${kbId}/documents`,
    ),
  get: (projectId: string, kbId: string, docId: string) =>
    api.get<DocumentItem>(
      `/projects/${projectId}/knowledge-bases/${kbId}/documents/${docId}`,
    ),
  chunks: (projectId: string, kbId: string, docId: string, limit = 100, offset = 0) =>
    api.get<DocumentChunk[]>(
      `/projects/${projectId}/knowledge-bases/${kbId}/documents/${docId}/chunks?limit=${limit}&offset=${offset}`,
    ),
  reprocess: (projectId: string, kbId: string, docId: string) =>
    api.post<DocumentItem>(
      `/projects/${projectId}/knowledge-bases/${kbId}/documents/${docId}/reprocess`,
      {},
    ),
  upload: (projectId: string, kbId: string, files: File[]) => {
    const formData = new FormData();
    for (const file of files) {
      formData.append("files", file);
    }
    return api.upload<UploadDocumentsResponse>(
      `/projects/${projectId}/knowledge-bases/${kbId}/upload-files`,
      formData,
    );
  },
  delete: (projectId: string, kbId: string, docId: string) =>
    api.delete<void>(
      `/projects/${projectId}/knowledge-bases/${kbId}/documents/${docId}`,
    ),
};
