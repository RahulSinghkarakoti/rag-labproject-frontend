"use client";

import { useMemo, useState, useCallback, useEffect, useRef } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  type Node,
  type Edge,
  type NodeMouseHandler,
  BackgroundVariant,
  useReactFlow,
  ReactFlowProvider,
  useNodesState,
  useEdgesState,
  useNodesInitialized,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { buildPipelineGraph, detectPipelineStructure } from "./graph-builder";
import { useThemeAccent } from "@/components/theme-accent-provider";
import { StepProcessNode } from "./nodes/step-process-node";
import { DataArtifactNode } from "./nodes/data-artifact-node";
import { ChunksContainerNode } from "./nodes/chunks-container-node";
import { StepPresentationView } from "./step-presentation-view";
import type { RunDetails, RunStep } from "@/lib/thread-api";
import type { SelectedNodeTarget, DataArtifactNodeData } from "./types";
import {
  ArrowDownRight,
  ArrowUpRight,
  Cpu,
  Layers,
  Maximize2,
  Minimize2,
  Scan,
  X,
  Sparkles,
  Database,
  Filter,
  GitFork,
  Brain,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface RunFlowchartViewProps {
  runDetails: RunDetails;
  activeStepId: string | null;
  onSelectStepId: (stepId: string) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

const nodeTypes = {
  ragStepNode: StepProcessNode,
  ragDataNode: DataArtifactNode,
  ragChunksNode: ChunksContainerNode,
};

const STEP_SHORT_NAMES: Record<string, string> = {
  memory: "Memory",
  routing: "Routing",
  query_transformation: "Transform",
  transformation: "Transform",
  retrieval: "Retrieval",
  reranking: "Rerank",
  fusion: "Fusion",
  context: "Context",
  generation: "Generate",
};

function FlowchartCanvas({
  runDetails,
  activeStepId,
  onSelectStepId,
  isFullscreen,
  onToggleFullscreen,
}: RunFlowchartViewProps) {
  const { fitView, zoomIn, zoomOut } = useReactFlow();
  const nodesInitialized = useNodesInitialized();
  const containerRef = useRef<HTMLDivElement>(null);

  const { activePreset } = useThemeAccent();
  const [selectedTarget, setSelectedTarget] = useState<SelectedNodeTarget | null>(() =>
    activeStepId ? { type: "step", stepId: activeStepId } : null
  );

  const [inspectorOpen, setInspectorOpen] = useState(false);

  // Sync external step selection
  useEffect(() => {
    if (activeStepId) {
      setSelectedTarget((prev) => {
        if (prev?.stepId === activeStepId) return prev;
        return { type: "step", stepId: activeStepId };
      });
    }
  }, [activeStepId]);

  // React Flow stateful nodes & edges with XYFlow's native state handlers
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  // Rebuild graph when details, selection, or theme changes
  useEffect(() => {
    const graph = buildPipelineGraph(runDetails, selectedTarget, {
      border: activePreset.border,
      accent: activePreset.accent,
      card: activePreset.surface,
      foreground: activePreset.text,
    });
    setNodes(graph.nodes);
    setEdges(graph.edges);
  }, [runDetails, selectedTarget, activePreset, setNodes, setEdges]);

  // Auto-fit whenever nodes initialize or fullscreen toggles
  useEffect(() => {
    if (nodesInitialized && nodes.length > 0) {
      const timer = setTimeout(() => {
        fitView({ padding: 0.15, duration: 250 });
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [nodesInitialized, isFullscreen, fitView, nodes.length]);

  // Auto-fit when inspector is toggled open/closed
  const handleToggleInspector = (open: boolean) => {
    setInspectorOpen(open);
    setTimeout(() => {
      fitView({ padding: 0.15, duration: 300 });
    }, 200);
  };

  const onNodeClick: NodeMouseHandler = useCallback(
    (event, node) => {
      const targetEl = event.target as HTMLElement | null;
      const chunkEl = targetEl?.closest("[data-chunk-index]");

      if (node.id.startsWith("in-")) {
        const nodeData = node.data as Partial<DataArtifactNodeData> | undefined;
        const stepId = (nodeData?.stepId as string) || node.id.replace("in-", "");
        setSelectedTarget({ type: "input", stepId });
        onSelectStepId(stepId);
        setInspectorOpen(true);
      } else if (node.id.startsWith("out-")) {
        const nodeData = node.data as Partial<DataArtifactNodeData> | undefined;
        const stepId =
          (nodeData?.stepId as string) || node.id.replace("out-", "").split("-")[0];
        let itemIndex = nodeData?.itemIndex;

        // If user clicked a specific mini-chunk card inside a ChunksContainerNode
        if (chunkEl) {
          const attr = chunkEl.getAttribute("data-chunk-index");
          if (attr !== null) {
            itemIndex = parseInt(attr, 10);
          }
        }

        setSelectedTarget({ type: "output", stepId, itemIndex });
        onSelectStepId(stepId);
        setInspectorOpen(true);
      } else if (node.id.startsWith("step-")) {
        const nodeData = node.data as any;
        const stepId =
          nodeData?.step?.id || node.id.replace("step-", "");
        setSelectedTarget({ type: "step", stepId });
        onSelectStepId(stepId);
        setInspectorOpen(true);
      }
    },
    [onSelectStepId]
  );

  const activeStep = runDetails.steps.find(
    (s) => s.id === (selectedTarget?.stepId || activeStepId)
  );

  const activeStepIdx = activeStep
    ? runDetails.steps.findIndex((s) => s.id === activeStep.id)
    : -1;

  const handleSelectPrev = () => {
    if (activeStepIdx > 0) {
      const prevStep = runDetails.steps[activeStepIdx - 1];
      setSelectedTarget({ type: "step", stepId: prevStep.id });
      onSelectStepId(prevStep.id);
    }
  };

  const handleSelectNext = () => {
    if (activeStepIdx >= 0 && activeStepIdx < runDetails.steps.length - 1) {
      const nextStep = runDetails.steps[activeStepIdx + 1];
      setSelectedTarget({ type: "step", stepId: nextStep.id });
      onSelectStepId(nextStep.id);
    }
  };

  // Jump to specific stage and center camera on it
  const handleJumpToStage = (step: RunStep) => {
    setSelectedTarget({ type: "step", stepId: step.id });
    onSelectStepId(step.id);
    setInspectorOpen(true);

    const stageNodes = nodes.filter(
      (n) =>
        n.id.startsWith(`in-${step.id}`) ||
        n.id.startsWith(`step-${step.id}`) ||
        n.id.startsWith(`out-${step.id}`)
    );

    fitView({
      nodes: stageNodes.length > 0 ? stageNodes : [{ id: `step-${step.id}` }],
      duration: 350,
      padding: 0.25,
    });
  };

  // Focus camera on an entire subquery branch lane
  const handleJumpToBranch = (branchSteps: RunStep[]) => {
    if (branchSteps.length === 0) return;
    const firstStep = branchSteps[0];
    setSelectedTarget({ type: "step", stepId: firstStep.id });
    onSelectStepId(firstStep.id);
    setInspectorOpen(true);

    const branchStepIds = new Set(branchSteps.map((s) => s.id));
    const branchNodes = nodes.filter((n) => {
      const stepId = (n.data as any)?.stepId || (n.data as any)?.step?.id;
      return stepId && branchStepIds.has(stepId);
    });

    fitView({
      nodes: branchNodes.length > 0 ? branchNodes : [{ id: `step-${firstStep.id}` }],
      duration: 350,
      padding: 0.25,
    });
  };

  // Group steps for clean stage toolbar navigation
  const toolbarStages = useMemo(() => {
    const steps = runDetails.steps || [];
    const structure = detectPipelineStructure(steps);
    const { memoryStep, isBranching, preBranchSteps, branchLanes, postBranchSteps } =
      structure;

    const branches = Array.from(branchLanes.entries()).map(([index, branchSteps]) => ({
      index,
      steps: branchSteps,
    }));

    return {
      memoryStep,
      isBranching,
      preSteps: preBranchSteps,
      branches,
      postSteps: postBranchSteps,
    };
  }, [runDetails.steps]);

  const handleFitAll = () => {
    fitView({ padding: 0.15, duration: 300 });
  };

  return (
    <div className="flex-1 flex flex-col md:flex-row h-full min-h-[480px] border border-border cyber-chamfer-sm overflow-hidden bg-background font-mono">
      {/* Canvas Area */}
      <div ref={containerRef} className="flex-1 relative h-full min-h-[400px] w-full overflow-hidden">
        {/* Canvas Top Toolbar */}
        <div className="absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-1.5 p-1 bg-card/95 backdrop-blur border border-border text-xs cyber-chamfer-sm shadow-md">
          {/* Fit View Button */}
          <button
            onClick={handleFitAll}
            className="px-2 py-1 bg-secondary hover:bg-muted text-foreground text-[10px] font-bold uppercase cyber-chamfer-sm flex items-center gap-1 border border-border"
            title="Fit Entire Pipeline to Viewport"
          >
            <Scan className="h-3 w-3 text-accent" />
            <span>Fit All</span>
          </button>

          {/* Fullscreen Toggle Button */}
          {onToggleFullscreen && (
            <button
              onClick={onToggleFullscreen}
              className={cn(
                "px-2 py-1 text-[10px] font-bold uppercase cyber-chamfer-sm flex items-center gap-1 border border-border transition-colors",
                isFullscreen
                  ? "bg-accent text-accent-foreground border-accent hover:brightness-110"
                  : "bg-secondary hover:bg-muted text-foreground"
              )}
              title={isFullscreen ? "Exit Fullscreen View" : "Toggle Fullscreen View"}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-3 w-3" />
                  <span>Exit</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3 w-3 text-accent" />
                  <span>Fullscreen</span>
                </>
              )}
            </button>
          )}

          <div className="h-4 w-[1px] bg-border mx-0.5 hidden sm:block" />

          {/* Quick Stage Jump Buttons */}
          <div className="hidden sm:flex items-center gap-1">
            <span className="text-[9px] text-muted-foreground uppercase px-1">Stages:</span>

            {/* Dedicated Decoupled Memory Context Stage Button */}
            {toolbarStages.memoryStep && (
              <button
                key={toolbarStages.memoryStep.id}
                onClick={() => handleJumpToStage(toolbarStages.memoryStep!)}
                className={cn(
                  "px-1.5 py-0.5 text-[9px] font-bold uppercase cyber-chamfer-sm border transition-colors flex items-center gap-1",
                  selectedTarget?.stepId === toolbarStages.memoryStep.id
                    ? "bg-accent text-accent-foreground border-accent"
                    : "bg-purple-500/10 text-purple-400 border-purple-500/30 hover:bg-purple-500/20"
                )}
                title="Focus on Memory Context (Positioned at bottom)"
              >
                <Brain className="h-2.5 w-2.5" />
                <span>#1 MEM CONTEXT</span>
              </button>
            )}

            {!toolbarStages.isBranching ? (
              toolbarStages.preSteps.map((step) => {
                const shortName = STEP_SHORT_NAMES[step.step_type] || step.step_type;
                const isSelected = selectedTarget?.stepId === step.id;
                return (
                  <button
                    key={step.id}
                    onClick={() => handleJumpToStage(step)}
                    className={cn(
                      "px-1.5 py-0.5 text-[9px] font-bold uppercase cyber-chamfer-sm border transition-colors",
                      isSelected
                        ? "bg-accent text-accent-foreground border-accent"
                        : "bg-secondary text-muted-foreground border-border hover:text-foreground hover:border-accent/40"
                    )}
                    title={`Focus on Stage #${step.sequence}: ${step.step_type}`}
                  >
                    #{step.sequence} {shortName}
                  </button>
                );
              })
            ) : (
              <>
                {/* 1. Pre-Branch Stages (Transform) */}
                {toolbarStages.preSteps.map((step) => {
                  const shortName = STEP_SHORT_NAMES[step.step_type] || step.step_type;
                  const isSelected = selectedTarget?.stepId === step.id;
                  return (
                    <button
                      key={step.id}
                      onClick={() => handleJumpToStage(step)}
                      className={cn(
                        "px-1.5 py-0.5 text-[9px] font-bold uppercase cyber-chamfer-sm border transition-colors",
                        isSelected
                          ? "bg-accent text-accent-foreground border-accent"
                          : "bg-secondary text-muted-foreground border-border hover:text-foreground hover:border-accent/40"
                      )}
                      title={`Focus on Stage #${step.sequence}: ${step.step_type}`}
                    >
                      #{step.sequence} {shortName}
                    </button>
                  );
                })}

                {/* 2. Consolidated Subquery Branches Group */}
                <div className="flex items-center gap-1 bg-secondary/80 border border-border px-1.5 py-0.5 cyber-chamfer-sm">
                  <GitFork className="h-3 w-3 text-accent" />
                  <span className="text-[9px] text-muted-foreground uppercase font-bold pr-0.5">
                    Subqueries:
                  </span>
                  {toolbarStages.branches.map(({ index, steps }) => {
                    const isBranchSelected = steps.some((s) => s.id === selectedTarget?.stepId);
                    return (
                      <button
                        key={index}
                        onClick={() => handleJumpToBranch(steps)}
                        className={cn(
                          "px-1.5 py-0.5 text-[9px] font-bold uppercase cyber-chamfer-sm border transition-colors",
                          isBranchSelected
                            ? "bg-accent text-accent-foreground border-accent"
                            : "bg-card text-foreground border-border hover:border-accent/40"
                        )}
                        title={`Focus on Subquery Branch ${index} (${steps.map((s) => s.step_type).join(" → ")})`}
                      >
                        Q{index}
                      </button>
                    );
                  })}
                </div>

                {/* 3. Post-Branch Stages (Fusion, Generation) */}
                {toolbarStages.postSteps.map((step) => {
                  const shortName = STEP_SHORT_NAMES[step.step_type] || step.step_type;
                  const isSelected = selectedTarget?.stepId === step.id;
                  return (
                    <button
                      key={step.id}
                      onClick={() => handleJumpToStage(step)}
                      className={cn(
                        "px-1.5 py-0.5 text-[9px] font-bold uppercase cyber-chamfer-sm border transition-colors",
                        isSelected
                          ? "bg-accent text-accent-foreground border-accent"
                          : "bg-secondary text-muted-foreground border-border hover:text-foreground hover:border-accent/40"
                      )}
                      title={`Focus on Stage #${step.sequence}: ${step.step_type}`}
                    >
                      #{step.sequence} {shortName}
                    </button>
                  );
                })}
              </>
            )}
          </div>
        </div>

        {/* Toggle inspector button if collapsed */}
        {!inspectorOpen && activeStep && (
          <button
            onClick={() => handleToggleInspector(true)}
            className="absolute top-2.5 right-2.5 z-10 px-3 py-1.5 bg-accent text-accent-foreground font-bold text-xs cyber-chamfer-sm flex items-center gap-1.5 shadow-lg hover:brightness-110 transition-all"
          >
            <Layers className="h-3.5 w-3.5" />
            Inspect Step Details
          </button>
        )}

        {/* React Flow Canvas */}
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes}
          onNodeClick={onNodeClick}
          fitView
          fitViewOptions={{ padding: 0.15 }}
          minZoom={0.05}
          maxZoom={2.0}
          proOptions={{ hideAttribution: true }}
          colorMode={activePreset.mode === "light" ? "light" : "dark"}
          defaultMarkerColor={activePreset.accent}
          className="bg-background"
          style={{ width: "100%", height: "100%", backgroundColor: activePreset.bg }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={24}
            size={1.5}
            color={activePreset.border}
            className="opacity-60"
          />
          <Controls
            position="bottom-left"
            className="!bg-card !border !border-border !rounded-none [&>button]:!border-border [&>button]:!bg-card [&>button]:!text-foreground [&>button:hover]:!bg-secondary [&>button:hover]:!text-accent [&>button>svg]:!fill-current"
          />
        </ReactFlow>

        {/* Legend bar at bottom right (never colliding with Controls) */}
        <div className="absolute bottom-2.5 right-2.5 z-10 hidden sm:flex items-center gap-3 p-1.5 px-2.5 bg-card/95 backdrop-blur border border-border text-[10px] cyber-chamfer-sm shadow-md">
          <span className="flex items-center gap-1 text-accent">
            <ArrowDownRight className="h-3 w-3" />
            Input Node
          </span>
          <span className="text-muted-foreground">→</span>
          <span className="flex items-center gap-1 text-foreground font-bold">
            <Cpu className="h-3 w-3 text-accent" />
            Step Node
          </span>
          <span className="text-muted-foreground">→</span>
          <span className="flex items-center gap-1 text-accent">
            <ArrowUpRight className="h-3 w-3" />
            Output Node
          </span>
        </div>
      </div>

      {/* Inspector Panel */}
      {inspectorOpen && activeStep && (
        <div className="w-full md:w-[420px] lg:w-[480px] h-[340px] md:h-full border-t md:border-t-0 md:border-l border-border bg-card flex flex-col z-20 shrink-0">
          <div className="p-3 border-b border-border bg-card flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 bg-accent inline-block" />
              <span className="font-bold text-xs uppercase tracking-wider text-accent">
                {selectedTarget?.type === "input"
                  ? "Input Inspection"
                  : selectedTarget?.type === "output"
                  ? selectedTarget.itemIndex !== undefined
                    ? `Output Item #${selectedTarget.itemIndex + 1} Inspection`
                    : "Output Inspection"
                  : "Step Execution Inspector"}
              </span>
            </div>
            <button
              onClick={() => handleToggleInspector(false)}
              className="text-muted-foreground hover:text-foreground p-1 transition-colors"
              title="Collapse Inspector"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            <StepPresentationView
              step={activeStep}
              focusSection={
                selectedTarget?.type === "input"
                  ? "input"
                  : selectedTarget?.type === "output"
                  ? "output"
                  : "all"
              }
              selectedItemIndex={
                selectedTarget?.type === "output" ? selectedTarget.itemIndex : undefined
              }
              onSelectPrevStep={handleSelectPrev}
              onSelectNextStep={handleSelectNext}
              hasPrev={activeStepIdx > 0}
              hasNext={activeStepIdx < runDetails.steps.length - 1}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function RunFlowchartView(props: RunFlowchartViewProps) {
  return (
    <ReactFlowProvider>
      <FlowchartCanvas {...props} />
    </ReactFlowProvider>
  );
}
