"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Database, Layers, RefreshCw, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useKnowledgeBaseStore } from "@/lib/store";
import {
  type KnowledgeBase,
  SUPPORTED_EMBEDDING_MODELS,
} from "@/lib/types/knowledge-base";

interface EditKnowledgeBaseDialogProps {
  projectId: string;
  knowledgeBase: KnowledgeBase | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditKnowledgeBaseDialog({
  projectId,
  knowledgeBase,
  open,
  onOpenChange,
}: EditKnowledgeBaseDialogProps) {
  const [activeTab, setActiveTab] = useState<"general" | "chunking">("general");
  const updateKnowledgeBase = useKnowledgeBaseStore((state) => state.updateKnowledgeBase);
  const isSaving = useKnowledgeBaseStore((state) => state.status === "saving");

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [strategy, setStrategy] = useState<"recursive" | "markdown" | "semantic" | "character">("recursive");
  const [chunkSize, setChunkSize] = useState(1000);
  const [chunkOverlap, setChunkOverlap] = useState(200);
  const [embeddingModel, setEmbeddingModel] = useState("all-MiniLM-L6-v2");
  const [reindexDocuments, setReindexDocuments] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (knowledgeBase && open) {
      setName(knowledgeBase.name || "");
      setDescription(knowledgeBase.description || "");
      setStrategy(knowledgeBase.chunking_config?.strategy || "recursive");
      setChunkSize(knowledgeBase.chunking_config?.chunk_size || 1000);
      setChunkOverlap(knowledgeBase.chunking_config?.chunk_overlap || 200);
      const isKnownModel = SUPPORTED_EMBEDDING_MODELS.some(
        (m) => m.id === knowledgeBase.embedding_config?.model
      );
      setEmbeddingModel(
        isKnownModel
          ? (knowledgeBase.embedding_config?.model as string)
          : "all-MiniLM-L6-v2"
      );
      setReindexDocuments(false);
      setError(null);
    }
  }, [knowledgeBase, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!knowledgeBase) return;

    if (!name.trim()) {
      setError("Knowledge Base name is required");
      return;
    }
    if (chunkOverlap >= chunkSize) {
      setError("Chunk overlap must be less than chunk size");
      return;
    }

    setError(null);
    try {
      await updateKnowledgeBase(projectId, knowledgeBase.id, {
        name: name.trim(),
        description: description.trim() || null,
        chunking_config: {
          strategy,
          chunk_size: Number(chunkSize),
          chunk_overlap: Number(chunkOverlap),
        },
        embedding_config: {
          model: embeddingModel,
        },
        reindex_documents: reindexDocuments,
      });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update knowledge base");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl sm:max-w-xl">
        <form onSubmit={handleSubmit}>
          <DialogHeader className="pb-0">
            <div className="flex items-center gap-2">
              <div className="flex size-7 items-center justify-center cyber-chamfer-sm bg-accent text-accent-foreground shrink-0">
                <Database className="size-3.5" />
              </div>
              <div>
                <DialogTitle>&gt; EDIT_KNOWLEDGE_BASE</DialogTitle>
                <DialogDescription>
                  Modify configuration or trigger document re-chunking and re-embedding.
                </DialogDescription>
              </div>
            </div>

            <div className="mt-3 flex border-b border-border text-xs font-bold uppercase">
              <button
                type="button"
                onClick={() => setActiveTab("general")}
                className={`flex items-center gap-1.5 border-b-2 px-3 py-1.5 transition-none cursor-pointer ${
                  activeTab === "general"
                    ? "border-accent text-accent"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <Database className="size-3.5" /> [1] GENERAL
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("chunking")}
                className={`flex items-center gap-1.5 border-b-2 px-3 py-1.5 transition-none cursor-pointer ${
                  activeTab === "chunking"
                    ? "border-accent text-accent"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <Layers className="size-3.5" /> [2] PARSING &amp; CHUNKING
              </button>
            </div>
          </DialogHeader>

          <DialogBody className="space-y-4 pt-3">
            {error && (
              <div className="flex items-center gap-2 p-2 bg-destructive/10 border border-destructive text-destructive text-xs cyber-chamfer-sm">
                <AlertCircle className="size-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {activeTab === "general" && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    KB_IDENTIFIER
                  </label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. TECHNICAL_DOCS_V2"
                    className="cyber-chamfer-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    DESCRIPTION
                  </label>
                  <Textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                    placeholder="Brief description of this knowledge base..."
                    className="cyber-chamfer-sm text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    EMBEDDING_MODEL
                  </label>
                  <select
                    value={embeddingModel}
                    onChange={(e) => setEmbeddingModel(e.target.value)}
                    className="w-full h-9 bg-input/50 border border-border text-foreground px-3 py-1 text-xs cyber-chamfer-sm font-mono"
                  >
                    {SUPPORTED_EMBEDDING_MODELS.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {activeTab === "chunking" && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    SPLITTING_STRATEGY
                  </label>
                  <select
                    value={strategy}
                    onChange={(e) => setStrategy(e.target.value as any)}
                    className="w-full h-9 bg-input/50 border border-border text-foreground px-3 py-1 text-xs cyber-chamfer-sm font-mono"
                  >
                    <option value="recursive">RECURSIVE (Recommended for general text)</option>
                    <option value="markdown">MARKDOWN (Preserves headers &amp; code blocks)</option>
                    <option value="semantic">SEMANTIC (Sentence embedding clustering)</option>
                    <option value="character">CHARACTER (Fixed length splitting)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      CHUNK_SIZE (TOKENS)
                    </label>
                    <Input
                      type="number"
                      min={100}
                      max={4000}
                      value={chunkSize}
                      onChange={(e) => setChunkSize(Number(e.target.value))}
                      className="cyber-chamfer-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      CHUNK_OVERLAP (TOKENS)
                    </label>
                    <Input
                      type="number"
                      min={0}
                      max={1000}
                      value={chunkOverlap}
                      onChange={(e) => setChunkOverlap(Number(e.target.value))}
                      className="cyber-chamfer-sm"
                    />
                  </div>
                </div>

                <div className="border border-accent/40 bg-accent/5 p-3 cyber-chamfer-sm space-y-2 mt-2">
                  <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={reindexDocuments}
                      onChange={(e) => setReindexDocuments(e.target.checked)}
                      className="mt-0.5 accent-accent"
                    />
                    <div>
                      <span className="font-bold text-accent uppercase flex items-center gap-1">
                        <RefreshCw className="size-3" /> Re-index existing documents
                      </span>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Applies new chunking and embedding rules to all {knowledgeBase?.document_count || 0} existing documents in the background.
                      </p>
                    </div>
                  </label>
                </div>
              </div>
            )}
          </DialogBody>

          <DialogFooter className="border-t border-border pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="text-xs uppercase"
            >
              CANCEL
            </Button>
            <Button
              type="submit"
              disabled={isSaving}
              className="text-xs font-bold uppercase tracking-wider"
            >
              {isSaving ? "SAVING..." : "UPDATE_KB"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
