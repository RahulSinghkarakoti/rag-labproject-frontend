"use client";

import { useEffect, useState } from "react";
import { Check, MessageSquare, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useThreadStore } from "@/lib/thread-store";
import { useKnowledgeBaseStore } from "@/lib/store";
import type { Thread } from "@/lib/thread-api";

export function ThreadPanel({ projectId, canCreate = true }: { projectId: string; canCreate?: boolean }) {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [threadToDelete, setThreadToDelete] = useState<Thread | null>(null);
  const [editingThreadId, setEditingThreadId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [selectedKbIds, setSelectedKbIds] = useState<string[]>([]);
  const threads = useThreadStore((state) => state.threads);
  const selectedThreadId = useThreadStore((state) => state.selectedThreadId);
  const status = useThreadStore((state) => state.status);
  const error = useThreadStore((state) => state.error);
  const createThread = useThreadStore((state) => state.createThread);
  const renameThread = useThreadStore((state) => state.renameThread);
  const deleteThread = useThreadStore((state) => state.deleteThread);
  const selectThread = useThreadStore((state) => state.selectThread);
  const selectKnowledgeBase = useKnowledgeBaseStore((state) => state.selectKnowledgeBase);
  const knowledgeBases = useKnowledgeBaseStore((state) => state.knowledgeBases);
  const selectedKbId = useKnowledgeBaseStore((state) => state.selectedKnowledgeBaseId);

  const availableKnowledgeBases = knowledgeBases.filter((kb) => kb.document_count > 0);

  useEffect(() => {
    if (isCreateOpen) {
      setSelectedKbIds(selectedKbId && availableKnowledgeBases.some((kb) => kb.id === selectedKbId) ? [selectedKbId] : []);
    }
  }, [isCreateOpen, selectedKbId, knowledgeBases]);

  const addThread = async () => {
    try {
      if (!title.trim() || selectedKbIds.length === 0) return;
      await createThread(projectId, selectedKbIds, title.trim());
      setTitle("");
      setSelectedKbIds([]);
      setIsCreateOpen(false);
    } catch {
      // API error reflected in store
    }
  };

  const handleSaveRename = async (threadId: string) => {
    if (!editingTitle.trim()) {
      setEditingThreadId(null);
      return;
    }
    try {
      await renameThread(threadId, editingTitle.trim());
    } catch {
      // Store captures error
    } finally {
      setEditingThreadId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!threadToDelete) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteThread(threadToDelete.id);
      setThreadToDelete(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Failed to delete thread");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <aside className="flex min-h-0 shrink-0 flex-col border-r border-[#2a2a3a] bg-[#0a0a0f] font-mono">
      <div className="border-b border-[#2a2a3a] p-3 bg-[#12121a]">
        <p className="text-xs font-bold uppercase tracking-wider text-accent">&gt; THREAD_CHANNELS</p>
        <p className="mt-0.5 text-[10px] text-muted-foreground uppercase">Isolated context sessions</p>
        <Button className="mt-3 h-8 w-full text-xs font-bold uppercase tracking-wider" onClick={() => setIsCreateOpen(true)} disabled={!canCreate || status === "saving"}>
          <Plus className="size-3.5" /> NEW_THREAD
        </Button>
      </div>
      {!canCreate ? <p className="border-b border-[#2a2a3a] px-3 py-2 text-[10px] text-amber-400 uppercase">Ingest docs to at least 1 KB to initialize threads.</p> : null}
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">
        {threads.map((thread) => (
          <div
            key={thread.id}
            className={`group flex items-center gap-1 cyber-chamfer-sm border transition-none ${
              selectedThreadId === thread.id
                ? "border-accent bg-[#12121a] text-accent"
                : "border-[#2a2a3a] bg-[#0a0a0f] text-foreground hover:border-accent/50"
            }`}
          >
            {editingThreadId === thread.id ? (
              <div className="flex flex-1 items-center gap-1 p-1">
                <Input
                  autoFocus
                  value={editingTitle}
                  onChange={(e) => setEditingTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveRename(thread.id);
                    if (e.key === "Escape") setEditingThreadId(null);
                  }}
                  onBlur={() => handleSaveRename(thread.id)}
                  className="h-7 text-xs cyber-chamfer-sm bg-[#0a0a0f] font-mono"
                />
                <button
                  type="button"
                  onClick={() => handleSaveRename(thread.id)}
                  className="p-1 text-accent hover:text-accent/80"
                  title="Save title"
                >
                  <Check className="size-3.5" />
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    selectThread(thread.id);
                    const kbId = thread.metadata?.knowledge_base_ids?.[0];
                    if (kbId) selectKnowledgeBase(kbId);
                  }}
                  onDoubleClick={() => {
                    setEditingThreadId(thread.id);
                    setEditingTitle(thread.title || "");
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left text-xs font-bold uppercase"
                >
                  <MessageSquare className="size-3.5 shrink-0 text-accent" />
                  <span className="truncate">{thread.title || "NEW_THREAD"}</span>
                </button>
                <div className="flex items-center opacity-0 group-hover:opacity-100 transition-none mr-1">
                  <button
                    type="button"
                    className="p-1 text-muted-foreground hover:text-accent transition-none"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingThreadId(thread.id);
                      setEditingTitle(thread.title || "");
                    }}
                    aria-label={`Rename ${thread.title || "thread"}`}
                    title="Rename thread"
                  >
                    <Pencil className="size-3" />
                  </button>
                  <button
                    type="button"
                    className="p-1 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-none cyber-chamfer-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      setThreadToDelete(thread);
                    }}
                    aria-label={`Delete ${thread.title || "thread"}`}
                    title="Delete thread"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
        {!threads.length && status !== "loading" ? <p className="px-2 py-4 text-[10px] uppercase text-muted-foreground">&gt; NO_ACTIVE_THREADS</p> : null}
        {error ? <p className="px-2 py-2 text-[10px] text-destructive uppercase">{error}</p> : null}
      </div>
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-accent">&gt; INITIALIZE_THREAD</DialogTitle>
            <DialogDescription>Specify thread label and select target knowledge bases.</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="thread-name" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Thread Title</label>
              <Input id="thread-name" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. CORE_QUERY_SESSION" autoFocus className="h-8 text-xs" />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Select Knowledge Bases</p>
              <div className="max-h-48 space-y-2 overflow-y-auto cyber-chamfer-sm border border-border bg-background p-2.5">
                {availableKnowledgeBases.map((kb) => (
                  <label key={kb.id} className="flex cursor-pointer items-center gap-2 text-xs font-bold uppercase text-foreground">
                    <input
                      type="checkbox"
                      className="accent-accent"
                      checked={selectedKbIds.includes(kb.id)}
                      onChange={() => setSelectedKbIds((ids) => ids.includes(kb.id) ? ids.filter((id) => id !== kb.id) : [...ids, kb.id])}
                    />
                    <span className="truncate">{kb.name}</span>
                    <span className="ml-auto text-[10px] text-muted-foreground">{kb.document_count} DOCS</span>
                  </label>
                ))}
                {!availableKnowledgeBases.length ? <p className="text-[10px] text-muted-foreground uppercase">NO_AVAILABLE_KNOWLEDGE_BASES</p> : null}
              </div>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsCreateOpen(false)}>CANCEL</Button>
            <Button size="sm" onClick={() => void addThread()} disabled={!title.trim() || selectedKbIds.length === 0 || status === "saving"}>INITIALIZE</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(threadToDelete)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) {
            setThreadToDelete(null);
            setDeleteError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-destructive flex items-center gap-2">
              <Trash2 className="size-4 text-destructive" />
              &gt; CONFIRM_DELETE_THREAD
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to permanently delete this thread? All conversation messages, runs, and sessions within this thread will be purged.
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="space-y-3">
            <div className="p-2.5 cyber-chamfer-sm border border-destructive/30 bg-destructive/5 space-y-1">
              <p className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">TARGET_THREAD:</p>
              <p className="text-xs font-bold text-foreground truncate">{threadToDelete?.title || "UNTITLED_THREAD"}</p>
              <p className="text-[10px] text-muted-foreground font-mono truncate">{threadToDelete?.id}</p>
            </div>

            {deleteError ? (
              <p className="text-xs text-destructive font-mono uppercase">&gt; ERROR: {deleteError}</p>
            ) : null}
          </DialogBody>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setThreadToDelete(null);
                setDeleteError(null);
              }}
              disabled={isDeleting}
            >
              CANCEL
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => void handleConfirmDelete()}
              disabled={isDeleting}
              className="font-bold uppercase tracking-wider"
            >
              {isDeleting ? "DELETING..." : "CONFIRM_DELETE"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  );
}
