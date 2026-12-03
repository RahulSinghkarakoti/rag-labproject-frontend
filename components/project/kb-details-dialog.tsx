"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Binary,
  Database,
  FileText,
  Scissors,
  CheckCircle2,
  HardDrive,
  Hash,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { knowledgeBaseApi } from "@/lib/api/knowledge-bases";
import type { KnowledgeBase, KnowledgeBaseStats } from "@/lib/types/knowledge-base";
import type { DocumentItem } from "@/lib/store";

interface KbDetailsDialogProps {
  kb: KnowledgeBase | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documents?: DocumentItem[];
}

export function KbDetailsDialog({
  kb,
  open,
  onOpenChange,
  documents = [],
}: KbDetailsDialogProps) {
  const [isDescExpanded, setIsDescExpanded] = useState(false);
  const [stats, setStats] = useState<KnowledgeBaseStats | null>(null);

  useEffect(() => {
    if (open && kb?.project_id && kb?.id) {
      knowledgeBaseApi
        .stats(kb.project_id, kb.id)
        .then((res) => setStats(res))
        .catch(() => setStats(null));
    } else {
      setStats(null);
    }
  }, [open, kb]);

  if (!kb) return null;

  const chunkStrategy = kb.chunking_config?.strategy ?? "recursive";
  const chunkSize = kb.chunking_config?.chunk_size ?? 512;
  const chunkOverlap = kb.chunking_config?.chunk_overlap ?? 50;
  const embedModel = kb.embedding_config?.model ?? "BAAI/bge-large-en-v1.5";
  const docCount = documents.length || kb.document_count || 0;
  const isLongDesc = (kb.description?.length ?? 0) > 120;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <Database className="h-4 w-4 text-accent shrink-0" />
              <DialogTitle className="text-accent truncate">
                &gt; KB_SPECIFICATION: {kb.name}
              </DialogTitle>
            </div>
            <span className="px-2 py-0.5 border border-accent/40 bg-accent/10 text-accent text-[10px] uppercase font-bold shrink-0 cyber-chamfer-sm">
              {docCount} DOCS
            </span>
          </div>
          {kb.description ? (
            <div className="mt-1">
              <DialogDescription
                className={cn(
                  "line-clamp-2",
                  isDescExpanded && "line-clamp-none"
                )}
              >
                {kb.description}
              </DialogDescription>
              {isLongDesc && (
                <button
                  type="button"
                  onClick={() => setIsDescExpanded((prev) => !prev)}
                  className="text-[10px] text-accent hover:underline uppercase font-bold mt-1 inline-flex items-center gap-1 cursor-pointer"
                >
                  {isDescExpanded ? "[-] SEE LESS" : "[+] SEE MORE"}
                </button>
              )}
            </div>
          ) : (
            <DialogDescription className="mt-1">
              Knowledge base ingestion chunking and embedding configuration.
            </DialogDescription>
          )}
        </DialogHeader>

        <DialogBody className="space-y-3">
          {/* Storage & Index Metrics */}
          {stats && (
            <div className="cyber-chamfer-sm border border-accent/40 bg-accent/5 p-2.5 space-y-1.5 text-[10px]">
              <div className="flex items-center gap-1.5 font-bold text-accent uppercase">
                <HardDrive className="size-3" />
                <span>&gt; LIVE_INDEX_METRICS</span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-accent/20">
                <div>
                  <span className="text-muted-foreground uppercase">TOTAL_CHUNKS:</span>
                  <p className="font-bold text-foreground mt-0.5">{stats.total_chunks}</p>
                </div>
                <div>
                  <span className="text-muted-foreground uppercase">TOTAL_TOKENS:</span>
                  <p className="font-bold text-foreground mt-0.5">
                    {stats.total_tokens > 1000
                      ? `${(stats.total_tokens / 1000).toFixed(1)}k`
                      : stats.total_tokens}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground uppercase">RAW_STORAGE:</span>
                  <p className="font-bold text-foreground mt-0.5">
                    {(stats.storage_size_bytes / 1024).toFixed(1)} KB
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Chunking Specification */}
          <div className="cyber-chamfer-sm border border-border bg-secondary/30 p-2.5 space-y-2">
            <div className="flex items-center gap-2 text-[11px] font-bold text-accent uppercase">
              <Scissors className="h-3.5 w-3.5" />
              <span>&gt; CHUNKING_PIPELINE</span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-border/60 text-[10px]">
              <div>
                <span className="text-muted-foreground uppercase">STRATEGY:</span>
                <p className="font-bold text-foreground uppercase mt-0.5">{chunkStrategy}</p>
              </div>
              <div>
                <span className="text-muted-foreground uppercase">CHUNK_SIZE:</span>
                <p className="font-bold text-foreground mt-0.5">{chunkSize} TOKENS</p>
              </div>
              <div>
                <span className="text-muted-foreground uppercase">CHUNK_OVERLAP:</span>
                <p className="font-bold text-foreground mt-0.5">{chunkOverlap} TOKENS</p>
              </div>
            </div>
          </div>

          {/* Embedding Specification */}
          <div className="cyber-chamfer-sm border border-border bg-secondary/30 p-2.5 space-y-2">
            <div className="flex items-center gap-2 text-[11px] font-bold text-accent uppercase">
              <Binary className="h-3.5 w-3.5" />
              <span>&gt; EMBEDDING_SPECIFICATION</span>
            </div>
            <div className="pt-1.5 border-t border-border/60 text-[10px]">
              <span className="text-muted-foreground uppercase">EMBEDDING_MODEL:</span>
              <p className="font-bold text-foreground mt-0.5 break-all">{embedModel}</p>
            </div>
          </div>

          {/* Documents */}
          <div className="cyber-chamfer-sm border border-border bg-secondary/30 p-2.5 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-accent uppercase">
              <div className="flex items-center gap-2">
                <FileText className="h-3.5 w-3.5" />
                <span>&gt; DOCUMENTS ({documents.length})</span>
              </div>
            </div>
            {documents.length > 0 ? (
              <div className="max-h-36 overflow-y-auto space-y-1.5 pt-1.5 border-t border-border/60">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-2 p-1.5 bg-background border border-border/60 text-[10px]"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <FileText className="size-3 text-accent shrink-0" />
                      <span className="truncate text-foreground font-mono">{doc.name}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {doc.chunk_count ? (
                        <span className="text-[9px] text-muted-foreground">
                          {doc.embedded_count ?? doc.chunk_count}/{doc.total_chunks ?? doc.chunk_count} chunks
                        </span>
                      ) : null}
                      <span className="text-[9px] text-green-400 font-bold uppercase flex items-center gap-1">
                        <CheckCircle2 className="size-2.5" />
                        {doc.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[10px] uppercase text-muted-foreground pt-1.5 border-t border-border/60">
                NO_DOCUMENTS_UPLOADED
              </p>
            )}
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
