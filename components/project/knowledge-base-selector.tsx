"use client";

import { useState } from "react";
import {
  ChevronDown,
  Database,
  Info,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDocumentStore, useKnowledgeBaseStore, type KnowledgeBase } from "@/lib/store";
import { CreateKnowledgeBaseDialog } from "./create-knowledge-base-dialog";
import { EditKnowledgeBaseDialog } from "./edit-knowledge-base-dialog";
import { KbDetailsDialog } from "./kb-details-dialog";

interface KnowledgeBaseSelectorProps {
  projectId: string;
}

export function KnowledgeBaseSelector({ projectId }: KnowledgeBaseSelectorProps) {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isInspectOpen, setIsInspectOpen] = useState(false);
  const [inspectKb, setInspectKb] = useState<KnowledgeBase | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editKb, setEditKb] = useState<KnowledgeBase | null>(null);
  const [kbToDelete, setKbToDelete] = useState<KnowledgeBase | null>(null);

  const knowledgeBases = useKnowledgeBaseStore((state) => state.knowledgeBases);
  const selectedKbId = useKnowledgeBaseStore((state) => state.selectedKnowledgeBaseId);
  const selectKnowledgeBase = useKnowledgeBaseStore((state) => state.selectKnowledgeBase);
  const deleteKnowledgeBase = useKnowledgeBaseStore((state) => state.deleteKnowledgeBase);
  const documents = useDocumentStore((state) => state.documents);

  const activeKb = knowledgeBases.find((kb) => kb.id === selectedKbId);

  const handleConfirmDelete = async () => {
    if (!kbToDelete) return;
    try {
      await deleteKnowledgeBase(projectId, kbToDelete.id);
      setKbToDelete(null);
    } catch (err) {
      console.error("Failed to delete knowledge base:", err);
    }
  };

  return (
    <>
      <div className="flex items-center justify-between gap-2 font-mono">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center justify-between cyber-chamfer-sm border border-[#2a2a3a] bg-[#12121a] px-2.5 py-1.5 text-left text-xs transition-none hover:border-accent"
            >
              <div className="flex min-w-0 items-center gap-2">
                <div className="flex size-5 shrink-0 items-center justify-center cyber-chamfer-sm bg-accent text-[#0a0a0f]">
                  <Database className="size-3" />
                </div>
                <div className="min-w-0 truncate">
                  <p className="truncate font-bold uppercase text-foreground">
                    {activeKb ? activeKb.name : "SELECT_KB"}
                  </p>
                  {activeKb && (
                    <p className="text-[9px] uppercase text-muted-foreground truncate">
                      {activeKb.chunking_config?.strategy || "recursive"} · {activeKb.document_count || 0} DOCS
                    </p>
                  )}
                </div>
              </div>
              <ChevronDown className="size-3.5 shrink-0 text-accent ml-1" />
            </button>
          </DropdownMenuTrigger>

          <DropdownMenuContent align="start" className="w-64 font-mono">
            <DropdownMenuLabel className="text-[10px] font-bold text-accent uppercase tracking-widest">
              KNOWLEDGE_BASES [{knowledgeBases.length}]
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-[#2a2a3a]" />

            {knowledgeBases.length === 0 ? (
              <div className="p-3 text-center text-xs text-muted-foreground uppercase">
                NO_KB_CONFIGURED
              </div>
            ) : (
              knowledgeBases.map((kb) => (
                <DropdownMenuItem
                  key={kb.id}
                  onClick={() => selectKnowledgeBase(kb.id)}
                  className="flex items-center justify-between cursor-pointer py-2 font-mono"
                >
                  <div className="min-w-0 flex-1 mr-2">
                    <p className={`truncate text-xs font-bold uppercase ${kb.id === selectedKbId ? "text-accent" : "text-foreground"}`}>
                      {kb.name}
                    </p>
                    <p className="text-[9px] text-muted-foreground truncate uppercase">
                      {kb.chunking_config?.strategy ?? "recursive"} ({kb.document_count ?? 0} DOCS)
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Inspect ${kb.name}`}
                      className="p-1 text-muted-foreground hover:text-accent transition-none"
                      onClick={(e) => {
                        e.stopPropagation();
                        setInspectKb(kb);
                        setIsInspectOpen(true);
                      }}
                      title="Inspect Knowledge Base specifications"
                    >
                      <Info className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit ${kb.name}`}
                      className="p-1 text-muted-foreground hover:text-accent transition-none"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditKb(kb);
                        setIsEditOpen(true);
                      }}
                      title="Edit Knowledge Base configuration"
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${kb.name}`}
                      className="p-1 text-muted-foreground hover:text-destructive transition-none"
                      onClick={(e) => {
                        e.stopPropagation();
                        setKbToDelete(kb);
                      }}
                      title="Delete Knowledge Base"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </DropdownMenuItem>
              ))
            )}

            <DropdownMenuSeparator className="bg-[#2a2a3a]" />
            <DropdownMenuItem
              onClick={() => setIsCreateOpen(true)}
              className="cursor-pointer text-xs font-bold text-accent uppercase flex items-center gap-1.5"
            >
              <Plus className="size-3.5" /> NEW_KNOWLEDGE_BASE
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {activeKb && (
          <Button
            size="icon-xs"
            variant="outline"
            title="Inspect Selected Knowledge Base Configuration"
            onClick={() => {
              setInspectKb(activeKb);
              setIsInspectOpen(true);
            }}
            className="shrink-0 h-8 w-8 hover:border-accent hover:text-accent"
          >
            <Info className="size-3.5" />
          </Button>
        )}

        <Button
          size="icon-xs"
          variant="outline"
          title="Create New Knowledge Base"
          onClick={() => setIsCreateOpen(true)}
          className="shrink-0 h-8 w-8"
        >
          <Plus className="size-3.5" />
        </Button>
      </div>

      <KbDetailsDialog
        kb={inspectKb ?? activeKb ?? null}
        open={isInspectOpen}
        onOpenChange={(open) => {
          setIsInspectOpen(open);
          if (!open) setInspectKb(null);
        }}
        documents={inspectKb && activeKb && inspectKb.id === activeKb.id ? documents : undefined}
      />

      <CreateKnowledgeBaseDialog
        projectId={projectId}
        open={isCreateOpen}
        onOpenChange={setIsCreateOpen}
      />

      <EditKnowledgeBaseDialog
        projectId={projectId}
        knowledgeBase={editKb}
        open={isEditOpen}
        onOpenChange={(open) => {
          setIsEditOpen(open);
          if (!open) setEditKb(null);
        }}
      />

      <Dialog open={Boolean(kbToDelete)} onOpenChange={(open) => !open && setKbToDelete(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-destructive flex items-center gap-2">
              <Trash2 className="size-4" /> &gt; DELETE_KNOWLEDGE_BASE
            </DialogTitle>
            <DialogDescription className="text-xs pt-1">
              Are you sure you want to permanently delete knowledge base{" "}
              <span className="font-bold text-foreground">"{kbToDelete?.name}"</span>?
              All documents, parsed chunks, and vector embeddings in this index will be permanently removed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setKbToDelete(null)}
              className="text-xs uppercase"
            >
              CANCEL
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleConfirmDelete}
              className="text-xs font-bold uppercase tracking-wider"
            >
              CONFIRM_DELETE
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
