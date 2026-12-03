"use client";

import { useEffect, useState } from "react";
import {
  FileText,
  Copy,
  Check,
  Search,
  Hash,
  BookOpen,
  Layers,
  AlertCircle,
  Loader2,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { documentApi } from "@/lib/api/documents";
import type { DocumentItem, DocumentChunk } from "@/lib/types/document";

interface DocumentChunksDrawerProps {
  projectId: string;
  kbId: string;
  document: DocumentItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DocumentChunksDrawer({
  projectId,
  kbId,
  document,
  open,
  onOpenChange,
}: DocumentChunksDrawerProps) {
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedChunkId, setCopiedChunkId] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !document) {
      setChunks([]);
      setError(null);
      setSearchQuery("");
      return;
    }

    const fetchChunks = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await documentApi.chunks(projectId, kbId, document.id, 200);
        setChunks(data || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load document chunks");
      } finally {
        setLoading(false);
      }
    };

    fetchChunks();
  }, [open, document, projectId, kbId]);

  const handleCopy = (chunkId: string, content: string) => {
    navigator.clipboard.writeText(content);
    setCopiedChunkId(chunkId);
    setTimeout(() => setCopiedChunkId(null), 2000);
  };

  const filteredChunks = chunks.filter((c) =>
    searchQuery
      ? c.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(c.chunk_index).includes(searchQuery) ||
        (c.section && c.section.toLowerCase().includes(searchQuery.toLowerCase()))
      : true
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-xl md:max-w-2xl bg-[#0a0a0f] border-l border-[#2a2a3a] text-foreground font-mono flex flex-col p-0"
      >
        <SheetHeader className="p-4 border-b border-[#2a2a3a] bg-[#12121a]">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center cyber-chamfer-sm bg-accent text-accent-foreground shrink-0">
              <Layers className="size-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-xs font-bold uppercase tracking-wider text-accent truncate">
                &gt; CHUNK_INSPECTOR // {document?.name}
              </SheetTitle>
              <SheetDescription className="text-[10px] text-muted-foreground uppercase flex items-center gap-3 mt-0.5">
                <span>CHUNKS: {chunks.length}</span>
                <span>STATUS: {document?.status}</span>
                {document?.size_bytes ? (
                  <span>SIZE: {(document.size_bytes / 1024).toFixed(1)} KB</span>
                ) : null}
              </SheetDescription>
            </div>
          </div>

          <div className="mt-3 relative">
            <Search className="size-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="SEARCH CHUNK CONTENT OR INDEX..."
              className="h-8 pl-8 text-xs bg-[#0a0a0f] border-[#2a2a3a] cyber-chamfer-sm placeholder:text-muted-foreground"
            />
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
          {loading && (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
              <Loader2 className="size-5 animate-spin text-accent" />
              <span className="text-xs uppercase tracking-wider">RETRIEVING VECTOR CHUNKS...</span>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive text-destructive text-xs cyber-chamfer-sm">
              <AlertCircle className="size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!loading && !error && filteredChunks.length === 0 && (
            <div className="text-center py-16 border border-dashed border-[#2a2a3a] p-6 text-muted-foreground">
              <FileText className="size-8 mx-auto mb-2 opacity-40" />
              <p className="text-xs uppercase font-bold tracking-wider">NO CHUNKS AVAILABLE</p>
              <p className="text-[10px] text-muted-foreground mt-1">
                {document?.status === "processing"
                  ? "Document is currently being split and embedded..."
                  : "No parsed chunks found for this document."}
              </p>
            </div>
          )}

          {!loading &&
            filteredChunks.map((chunk) => (
              <div
                key={chunk.id}
                className="border border-[#2a2a3a] bg-[#12121a] cyber-chamfer-sm overflow-hidden text-xs"
              >
                <div className="flex items-center justify-between px-3 py-1.5 bg-[#181824] border-b border-[#2a2a3a] text-[11px]">
                  <div className="flex items-center gap-2 font-bold text-accent">
                    <Hash className="size-3" />
                    <span>CHUNK #{chunk.chunk_index}</span>
                    {chunk.token_count != null && (
                      <span className="text-[10px] px-1.5 py-0.2 bg-accent/20 text-accent border border-accent/40 rounded-xs">
                        {chunk.token_count} TOKENS
                      </span>
                    )}
                    {chunk.page_number != null && (
                      <span className="text-[10px] px-1.5 py-0.2 bg-[#2a2a3a] text-muted-foreground rounded-xs flex items-center gap-1">
                        <BookOpen className="size-2.5" /> P.{chunk.page_number}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCopy(chunk.id, chunk.content)}
                    className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-accent transition-none"
                    title="Copy chunk content"
                  >
                    {copiedChunkId === chunk.id ? (
                      <>
                        <Check className="size-3 text-emerald-400" />
                        <span className="text-emerald-400">COPIED</span>
                      </>
                    ) : (
                      <>
                        <Copy className="size-3" />
                        <span>COPY</span>
                      </>
                    )}
                  </button>
                </div>

                {chunk.section && (
                  <div className="px-3 py-1 bg-[#14141e] text-[10px] text-muted-foreground border-b border-[#2a2a3a] truncate">
                    <span className="text-accent/80 font-semibold">SECTION: </span>
                    {chunk.section}
                  </div>
                )}

                <div className="p-3 text-[11px] leading-relaxed whitespace-pre-wrap break-words text-[#d0d0d8] max-h-64 overflow-y-auto selection:bg-accent selection:text-accent-foreground font-mono">
                  {chunk.content}
                </div>
              </div>
            ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
