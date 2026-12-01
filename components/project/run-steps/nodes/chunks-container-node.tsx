"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Database,
  Filter,
  GitMerge,
  FileText,
  Award,
  Layers,
  ArrowUpRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChunksContainerNodeData } from "../types";

export const ChunksContainerNode = memo(function ChunksContainerNode({
  data,
  selected,
}: NodeProps & { data: ChunksContainerNodeData }) {
  const isSelected = selected || data.isSelected;
  const isRerank = data.stepType.includes("rerank");
  const isFusion = data.stepType.includes("fusion");

  const Icon = isFusion ? GitMerge : isRerank ? Filter : Database;

  return (
    <div
      className={cn(
        "w-[270px] h-[220px] p-2.5 bg-card/90 backdrop-blur-xs border-2 cyber-chamfer-sm transition-all duration-150 font-mono text-xs flex flex-col select-none shadow-md",
        isSelected
          ? "border-accent ring-2 ring-accent/60 shadow-lg shadow-accent/10"
          : "border-border/90 hover:border-accent/60 hover:bg-card/95"
      )}
    >
      <Handle
        id="left"
        type="target"
        position={Position.Left}
        className="!w-2.5 !h-2.5 !border-2 !border-background !rounded-none !bg-accent"
      />
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        className="!w-2 !h-2 !border-2 !border-background !rounded-none !bg-accent"
      />

      {/* Header Bar */}
      <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-border/70 shrink-0">
        <div className="flex items-center gap-1.5 overflow-hidden">
          <span
            className={cn(
              "px-1.5 py-0.5 font-black text-[9px] tracking-wider uppercase flex items-center gap-1 border",
              isRerank
                ? "bg-purple-500/10 text-purple-400 border-purple-500/30"
                : isFusion
                ? "bg-cyan-500/10 text-cyan-400 border-cyan-500/30"
                : "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
            )}
          >
            <Icon className="h-2.5 w-2.5" />
            {isRerank ? "RERANKED" : isFusion ? "FUSED" : "RETRIEVED"}
          </span>
          <span className="font-bold text-foreground truncate text-[10.5px]">
            {data.title}
          </span>
        </div>

        <span className="px-1.5 py-0.5 text-[8.5px] font-bold bg-secondary text-accent border border-border shrink-0">
          {data.totalCount} {data.totalCount === 1 ? "chunk" : "chunks"}
        </span>
      </div>

      {/* Sublabel / Meta info */}
      {data.subLabel && (
        <div className="text-[8.5px] text-muted-foreground font-mono mb-1 truncate shrink-0">
          {data.subLabel}
        </div>
      )}

      {/* Scrollable Mini-Boxes List */}
      <div className="nowheel nopan overflow-y-auto flex-1 space-y-1 pr-0.5 cyber-scrollbar">
        {data.items.length === 0 ? (
          <div className="p-3 text-[9px] text-muted-foreground text-center italic border border-dashed border-border/40">
            No chunks retrieved
          </div>
        ) : (
          data.items.map((item) => {
            const isItemActive = data.selectedItemIndex === item.index;
            const rank = item.rank ?? item.index + 1;

            return (
              <div
                key={item.index}
                data-chunk-index={item.index}
                className={cn(
                  "p-1.5 bg-background/80 border transition-all duration-100 cursor-pointer text-[9.5px]",
                  isItemActive
                    ? "border-accent ring-1 ring-accent bg-accent/10"
                    : "border-border/50 hover:border-accent/50 hover:bg-secondary/40"
                )}
                title={`Click to inspect chunk #${item.index + 1}`}
              >
                {/* Chunk Top Row */}
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <div className="flex items-center gap-1 overflow-hidden">
                    {/* Rank / Index Badge */}
                    <span
                      className={cn(
                        "px-1 py-0.2 font-black text-[8px] border shrink-0",
                        isRerank && rank === 1
                          ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                          : isRerank && rank === 2
                          ? "bg-slate-400/20 text-slate-300 border-slate-400/40"
                          : isRerank && rank === 3
                          ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                          : "bg-secondary text-muted-foreground border-border"
                      )}
                    >
                      #{rank}
                    </span>

                    {/* Doc Source Badge */}
                    <span className="text-[9px] font-semibold text-foreground truncate max-w-[130px] flex items-center gap-0.5">
                      <FileText className="h-2.5 w-2.5 text-accent/80 shrink-0" />
                      <span className="truncate">{item.docName}</span>
                    </span>
                  </div>

                  {/* Score badge if available */}
                  {item.score !== undefined && (
                    <span className="text-[8px] font-mono font-bold text-accent px-1 bg-accent/10 border border-accent/20 shrink-0">
                      {item.score.toFixed(3)}
                    </span>
                  )}
                </div>

                {/* Snippet Preview */}
                {item.previewText && (
                  <p className="text-[8.5px] text-muted-foreground font-mono line-clamp-1 leading-tight">
                    {item.previewText}
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>

      <Handle
        id="right"
        type="source"
        position={Position.Right}
        className="!w-2.5 !h-2.5 !border-2 !border-background !rounded-none !bg-accent"
      />
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className="!w-2 !h-2 !border-2 !border-background !rounded-none !bg-accent"
      />
    </div>
  );
});
