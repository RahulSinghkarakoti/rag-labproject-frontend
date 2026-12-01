import { MarkerType, type Node, type Edge } from "@xyflow/react";
import type { RunDetails, RunStep } from "@/lib/thread-api";
import type {
  DataArtifactNodeData,
  StepProcessNodeData,
  SelectedNodeTarget,
  ChunksContainerNodeData,
  ChunkMiniBoxItem,
} from "./types";

export type FlowchartLayoutMode = "rows" | "horizontal";

export interface GraphThemeTokens {
  border?: string;
  accent?: string;
  card?: string;
  foreground?: string;
}

const STEP_TITLES: Record<string, string> = {
  memory: "Conversation Memory",
  routing: "AI Query Routing",
  query_transformation: "Query Transformation",
  transformation: "Query Transformation",
  retrieval: "Knowledge Retrieval",
  reranking: "Candidate Reranking",
  fusion: "Candidate Fusion",
  context: "Context Assembly",
  generation: "LLM Generation",
};

export interface PipelineBranchStructure {
  memoryStep?: RunStep;
  isBranching: boolean;
  preBranchSteps: RunStep[];
  branchLanes: Map<number, RunStep[]>; // 1-indexed branch index -> steps in branch
  postBranchSteps: RunStep[];
  totalBranches: number;
}

export function detectPipelineStructure(steps: RunStep[]): PipelineBranchStructure {
  const memoryStep = steps.find((s) => s.step_type === "memory");
  const executionSteps = steps.filter((s) => s.step_type !== "memory");

  // 1. Check explicit subquery tagging
  const explicitSubquerySteps = executionSteps.filter(
    (s) => s.input?.subquery_index && s.input?.total_subqueries && s.input.total_subqueries > 1
  );

  if (explicitSubquerySteps.length > 0) {
    const totalBranches = explicitSubquerySteps[0].input.total_subqueries as number;
    const firstSubqueryIdx = executionSteps.findIndex(
      (s) => s.input?.subquery_index && s.input?.total_subqueries && s.input.total_subqueries > 1
    );
    let lastSubqueryIdx = -1;
    for (let i = executionSteps.length - 1; i >= 0; i--) {
      if (
        executionSteps[i].input?.subquery_index &&
        executionSteps[i].input?.total_subqueries &&
        executionSteps[i].input.total_subqueries > 1
      ) {
        lastSubqueryIdx = i;
        break;
      }
    }

    const preBranchSteps: RunStep[] = [];
    const branchLanes = new Map<number, RunStep[]>();
    const postBranchSteps: RunStep[] = [];

    for (let i = 1; i <= totalBranches; i++) {
      branchLanes.set(i, []);
    }

    executionSteps.forEach((step, idx) => {
      if (idx < firstSubqueryIdx) {
        preBranchSteps.push(step);
      } else if (idx <= lastSubqueryIdx) {
        const bIdx = step.input?.subquery_index || 1;
        const lane = branchLanes.get(bIdx) || [];
        lane.push(step);
        branchLanes.set(bIdx, lane);
      } else {
        postBranchSteps.push(step);
      }
    });

    return {
      memoryStep,
      isBranching: true,
      preBranchSteps,
      branchLanes,
      postBranchSteps,
      totalBranches,
    };
  }

  // 2. Check implicit multi-retrieval structure (for existing or past runs)
  const retrievalIndices = executionSteps
    .map((s, idx) => (s.step_type === "retrieval" ? idx : -1))
    .filter((idx) => idx !== -1);

  if (retrievalIndices.length > 1) {
    const totalBranches = retrievalIndices.length;
    const firstRetrievalIdx = retrievalIndices[0];

    const preBranchSteps = executionSteps.slice(0, firstRetrievalIdx);

    // Look for post-branch collector step (fusion, context, or generation)
    const postBranchStartIdx = executionSteps.findIndex(
      (s, idx) =>
        idx > firstRetrievalIdx &&
        (s.step_type === "fusion" || s.step_type === "context" || s.step_type === "generation")
    );

    const endBranchIdx =
      postBranchStartIdx !== -1 ? postBranchStartIdx : executionSteps.length;
    const postBranchSteps =
      postBranchStartIdx !== -1 ? executionSteps.slice(postBranchStartIdx) : [];

    const branchLanes = new Map<number, RunStep[]>();
    for (let i = 1; i <= totalBranches; i++) {
      branchLanes.set(i, []);
    }

    let currentLane = 0;
    for (let i = firstRetrievalIdx; i < endBranchIdx; i++) {
      const step = executionSteps[i];
      if (step.step_type === "retrieval") {
        currentLane += 1;
      }
      const laneIdx = Math.max(1, Math.min(totalBranches, currentLane));
      const lane = branchLanes.get(laneIdx) || [];
      lane.push(step);
      branchLanes.set(laneIdx, lane);
    }

    return {
      memoryStep,
      isBranching: true,
      preBranchSteps,
      branchLanes,
      postBranchSteps,
      totalBranches,
    };
  }

  // 3. Single linear pipeline (no branching)
  return {
    memoryStep,
    isBranching: false,
    preBranchSteps: executionSteps,
    branchLanes: new Map(),
    postBranchSteps: [],
    totalBranches: 1,
  };
}

export function getStepOutputItems(step: RunStep): unknown[] | null {
  const output = step.output;
  if (!output) return null;

  const stepType = step.step_type.toLowerCase();

  // Memory step output represents conversation context as a whole (turns + summary).
  // It should not be exploded into multiple scattered artifact nodes.
  if (stepType.includes("memory")) {
    return null;
  }

  // Direct array
  if (Array.isArray(output)) {
    return output;
  }

  // Object wrapping an array for known stages (excluding generation)
  if (!stepType.includes("generation") && typeof output === "object" && output !== null) {
    const obj = output as Record<string, unknown>;
    if (Array.isArray(obj.transformed_queries)) return obj.transformed_queries;
    if (Array.isArray(obj.retrieved_documents)) return obj.retrieved_documents;
    if (Array.isArray(obj.reranked_documents)) return obj.reranked_documents;
    if (Array.isArray(obj.fused_documents)) return obj.fused_documents;
    if (Array.isArray(obj.documents)) return obj.documents;
    if (Array.isArray(obj.queries)) return obj.queries;
    if (Array.isArray(obj.items)) return obj.items;
    if (Array.isArray(obj.results)) return obj.results;
  }

  return null;
}

export function buildChunkMiniBoxes(
  rawItems: unknown[],
  stepType: string
): ChunkMiniBoxItem[] {
  const type = stepType.toLowerCase();
  const isRerank = type.includes("rerank");

  return rawItems.map((item, idx) => {
    if (typeof item === "object" && item !== null) {
      const doc = item as Record<string, any>;
      const rawScore =
        doc.rerank_score ?? doc.score ?? doc.relevance_score ?? doc.metadata?.score;
      const score = typeof rawScore === "number" ? rawScore : undefined;
      const docName =
        doc.name ||
        doc.title ||
        doc.metadata?.document_name ||
        (doc.id ? `Doc ${String(doc.id).slice(0, 8)}` : `Chunk #${idx + 1}`);
      const snippet = doc.snippet || doc.content || doc.text || doc.page_content || "";
      const previewText =
        typeof snippet === "string"
          ? snippet.length > 90
            ? snippet.slice(0, 90) + "..."
            : snippet
          : "";

      return {
        index: idx,
        label: isRerank ? `Rank #${idx + 1}` : `Chunk #${idx + 1}`,
        docName,
        score,
        rank: isRerank ? idx + 1 : undefined,
        previewText,
        fullData: item,
      };
    }

    return {
      index: idx,
      label: `Item #${idx + 1}`,
      docName: `Chunk #${idx + 1}`,
      previewText: String(item),
      fullData: item,
    };
  });
}

export function buildPipelineGraph(
  runDetails: RunDetails,
  selectedTarget: SelectedNodeTarget | null,
  layoutModeOrTokens?: FlowchartLayoutMode | GraphThemeTokens,
  maybeTokens?: GraphThemeTokens
): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [];
  const edges: Edge[] = [];

  const themeTokens: GraphThemeTokens | undefined =
    typeof layoutModeOrTokens === "object" ? layoutModeOrTokens : maybeTokens;

  const strokeNormal = themeTokens?.border || "var(--border)";
  const strokeActive = themeTokens?.accent || "var(--accent)";
  const cardBg = themeTokens?.card || "var(--card)";

  const steps = runDetails.steps || [];
  if (steps.length === 0) return { nodes, edges };

  // Explicit dimensions for React Flow node boundary calculations
  // Single flat conveyor line constants
  const INPUT_WIDTH = 195;
  const STEP_WIDTH = 260;
  const OUTPUT_WIDTH = 195;
  const ESTIMATED_HEIGHT = 120;
  const ITEM_GAP_Y = 14;

  const HORIZ_INTERNAL_GAP = 32;
  const HORIZ_STAGE_GAP = 68;

  // Track output node IDs for each step to connect lineage to downstream stages
  const stepOutputNodeIds: Record<string, string[]> = {};

  // Helper to render all nodes & internal edges for a single step at (startX, centerY)
  function renderStep(
    step: RunStep,
    startX: number,
    centerY: number
  ): { stepWidth: number; endX: number } {
    let title = STEP_TITLES[step.step_type] || step.step_type.replace(/_/g, " ");
    if (step.input?.subquery_index && step.input?.total_subqueries) {
      const shortType =
        step.step_type === "retrieval"
          ? "Retrieval"
          : step.step_type === "reranking"
          ? "Rerank"
          : title;
      title = `${shortType} [${step.input.subquery_index}/${step.input.total_subqueries}]`;
    }
    const isStepSelected =
      selectedTarget?.type === "step" && selectedTarget.stepId === step.id;
    const isInputSelected =
      selectedTarget?.type === "input" && selectedTarget.stepId === step.id;
    const isOutputSelected =
      selectedTarget?.type === "output" && selectedTarget.stepId === step.id;

    // Calculate duration
    let duration: string | null = null;
    if (step.started_at && step.completed_at) {
      const diff = new Date(step.completed_at).getTime() - new Date(step.started_at).getTime();
      if (!isNaN(diff) && diff >= 0) {
        duration = `${(diff / 1000).toFixed(2)}s`;
      }
    }

    // Config summary pills
    const configSummary: { key: string; value: string | number | boolean }[] = [];
    if (step.config && typeof step.config === "object") {
      for (const [k, v] of Object.entries(step.config)) {
        if (v !== null && v !== undefined && typeof v !== "object") {
          configSummary.push({ key: k, value: String(v) });
        }
      }
    }

    // Determine output items
    const rawOutputItems = getStepOutputItems(step);
    const isArrayOutput = rawOutputItems !== null && rawOutputItems.length > 0;
    const isChunkStep =
      step.step_type.includes("retrieval") ||
      step.step_type.includes("rerank") ||
      step.step_type.includes("fusion");

    // Standard non-chunk array capping (e.g. for multiple transformed query strings)
    const MAX_GRAPH_ITEMS = 3;
    let outputItems: unknown[] | null = null;
    if (isArrayOutput && rawOutputItems && !isChunkStep) {
      if (rawOutputItems.length <= MAX_GRAPH_ITEMS) {
        outputItems = rawOutputItems;
      } else {
        outputItems = [
          ...rawOutputItems.slice(0, 2),
          {
            __is_overflow: true,
            total: rawOutputItems.length,
            remaining: rawOutputItems.length - 2,
          },
        ];
      }
    }

    const CHUNKS_WIDTH = 270;
    const CHUNKS_HEIGHT = 220;

    const outputCount =
      isChunkStep && isArrayOutput
        ? 1
        : outputItems !== null
        ? outputItems.length
        : 1;

    // Calculate heights and positions
    const totalOutputHeight =
      isChunkStep && isArrayOutput
        ? CHUNKS_HEIGHT
        : outputCount * ESTIMATED_HEIGHT + (outputCount - 1) * ITEM_GAP_Y;

    const inputPos = { x: startX, y: centerY };
    const stepPos = { x: startX + INPUT_WIDTH + HORIZ_INTERNAL_GAP, y: centerY };
    const outputX = stepPos.x + STEP_WIDTH + HORIZ_INTERNAL_GAP;
    const outputPositions: { x: number; y: number }[] = [];

    if (isChunkStep && isArrayOutput) {
      outputPositions.push({
        x: outputX,
        y: centerY - (CHUNKS_HEIGHT - ESTIMATED_HEIGHT) / 2,
      });
    } else if (!isArrayOutput) {
      outputPositions.push({ x: outputX, y: centerY });
    } else {
      const startY = centerY + (ESTIMATED_HEIGHT - totalOutputHeight) / 2;
      for (let j = 0; j < outputCount; j++) {
        outputPositions.push({
          x: outputX,
          y: startY + j * (ESTIMATED_HEIGHT + ITEM_GAP_Y),
        });
      }
    }

    // 1. INPUT NODE
    const inputNodeId = `in-${step.id}`;
    const inputSummary = extractInputSummary(step);

    nodes.push({
      id: inputNodeId,
      type: "ragDataNode",
      position: inputPos,
      width: INPUT_WIDTH,
      height: ESTIMATED_HEIGHT,
      initialWidth: INPUT_WIDTH,
      initialHeight: ESTIMATED_HEIGHT,
      data: {
        stepId: step.id,
        stepSequence: step.sequence,
        stepType: step.step_type,
        variant: "input",
        label: `${title} Input`,
        subLabel: inputSummary.subLabel,
        badgeCount: inputSummary.badgeCount,
        previewText: inputSummary.previewText,
        fullData: step.input,
        isSelected: isInputSelected,
      } as DataArtifactNodeData,
    });

    // 2. STEP / PROCESS NODE
    const stepNodeId = `step-${step.id}`;

    nodes.push({
      id: stepNodeId,
      type: "ragStepNode",
      position: stepPos,
      width: STEP_WIDTH,
      height: ESTIMATED_HEIGHT,
      initialWidth: STEP_WIDTH,
      initialHeight: ESTIMATED_HEIGHT,
      data: {
        step,
        title,
        status: step.status,
        duration,
        configSummary,
        isSelected: isStepSelected,
      } as StepProcessNodeData,
    });

    // EDGE 1: Input Node -> Step Process Node
    edges.push({
      id: `edge-${inputNodeId}-to-${stepNodeId}`,
      source: inputNodeId,
      target: stepNodeId,
      sourceHandle: "right",
      targetHandle: "left",
      type: "smoothstep",
      animated: isInputSelected || isStepSelected,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: isInputSelected || isStepSelected ? strokeActive : strokeNormal,
      },
      style: {
        stroke: isInputSelected || isStepSelected ? strokeActive : strokeNormal,
        strokeWidth: isInputSelected || isStepSelected ? 2.5 : 1.75,
      },
    });

    // 3. OUTPUT NODE(S)
    const currentStepOutputIds: string[] = [];

    if (isChunkStep && isArrayOutput && rawOutputItems) {
      // Single scrollable parent container for all retrieved/reranked/fused chunks
      const outputNodeId = `out-${step.id}`;
      currentStepOutputIds.push(outputNodeId);

      const isRerank = step.step_type.includes("rerank");
      const isFusion = step.step_type.includes("fusion");
      const subLabel = isFusion
        ? `${rawOutputItems.length} fused candidates`
        : isRerank
        ? `${rawOutputItems.length} reranked candidates`
        : `${rawOutputItems.length} retrieved passages`;

      nodes.push({
        id: outputNodeId,
        type: "ragChunksNode",
        position: outputPositions[0],
        width: CHUNKS_WIDTH,
        height: CHUNKS_HEIGHT,
        initialWidth: CHUNKS_WIDTH,
        initialHeight: CHUNKS_HEIGHT,
        data: {
          stepId: step.id,
          stepSequence: step.sequence,
          stepType: step.step_type,
          variant: "output",
          title,
          subLabel,
          totalCount: rawOutputItems.length,
          items: buildChunkMiniBoxes(rawOutputItems, step.step_type),
          selectedItemIndex:
            selectedTarget?.type === "output" && selectedTarget.stepId === step.id
              ? selectedTarget.itemIndex
              : undefined,
          isSelected: isOutputSelected,
        } as ChunksContainerNodeData,
      });

      // EDGE 2: Step Process Node -> Chunks Container Node
      edges.push({
        id: `edge-${stepNodeId}-to-${outputNodeId}`,
        source: stepNodeId,
        target: outputNodeId,
        sourceHandle: "right",
        targetHandle: "left",
        type: "smoothstep",
        animated: isStepSelected || isOutputSelected,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: isStepSelected || isOutputSelected ? strokeActive : strokeNormal,
        },
        style: {
          stroke: isStepSelected || isOutputSelected ? strokeActive : strokeNormal,
          strokeWidth: isStepSelected || isOutputSelected ? 2.5 : 1.75,
        },
      });

      stepOutputNodeIds[step.id] = currentStepOutputIds;
      const endX = outputX + CHUNKS_WIDTH;
      return { stepWidth: endX - startX, endX };
    } else if (!isArrayOutput) {
      // Single output node
      const outputNodeId = `out-${step.id}`;
      currentStepOutputIds.push(outputNodeId);
      const outputSummary = extractOutputSummary(step);

      nodes.push({
        id: outputNodeId,
        type: "ragDataNode",
        position: outputPositions[0],
        width: OUTPUT_WIDTH,
        height: ESTIMATED_HEIGHT,
        initialWidth: OUTPUT_WIDTH,
        initialHeight: ESTIMATED_HEIGHT,
        data: {
          stepId: step.id,
          stepSequence: step.sequence,
          stepType: step.step_type,
          variant: "output",
          label: `${title} Output`,
          subLabel: outputSummary.subLabel,
          badgeCount: outputSummary.badgeCount,
          previewText: outputSummary.previewText,
          fullData: step.output,
          isSelected: isOutputSelected,
        } as DataArtifactNodeData,
      });

      // EDGE 2: Step Process Node -> Output Node
      edges.push({
        id: `edge-${stepNodeId}-to-${outputNodeId}`,
        source: stepNodeId,
        target: outputNodeId,
        sourceHandle: "right",
        targetHandle: "left",
        type: "smoothstep",
        animated: isStepSelected || isOutputSelected,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: isStepSelected || isOutputSelected ? strokeActive : strokeNormal,
        },
        style: {
          stroke: isStepSelected || isOutputSelected ? strokeActive : strokeNormal,
          strokeWidth: isStepSelected || isOutputSelected ? 2.5 : 1.75,
        },
      });
    } else {
      // Multiple output nodes (one for each array item, e.g. queries)
      outputItems!.forEach((item, itemIdx) => {
        const outputNodeId = `out-${step.id}-${itemIdx}`;
        currentStepOutputIds.push(outputNodeId);

        const itemSummary = extractOutputItemSummary(
          item,
          itemIdx,
          outputItems!.length,
          step.step_type
        );

        const isThisItemSelected =
          isOutputSelected &&
          (selectedTarget?.itemIndex === undefined || selectedTarget.itemIndex === itemIdx);

        nodes.push({
          id: outputNodeId,
          type: "ragDataNode",
          position: outputPositions[itemIdx],
          width: OUTPUT_WIDTH,
          height: ESTIMATED_HEIGHT,
          initialWidth: OUTPUT_WIDTH,
          initialHeight: ESTIMATED_HEIGHT,
          data: {
            stepId: step.id,
            stepSequence: step.sequence,
            stepType: step.step_type,
            variant: "output",
            label: itemSummary.label,
            subLabel: itemSummary.subLabel,
            previewText: itemSummary.previewText,
            itemIndex: itemIdx,
            totalItems: outputItems!.length,
            fullData: item,
            isSelected: isThisItemSelected,
          } as DataArtifactNodeData,
        });

        // EDGE 2: Step Process Node -> Item Output Node
        const isEdgeActive = isStepSelected || isThisItemSelected;
        edges.push({
          id: `edge-${stepNodeId}-to-${outputNodeId}`,
          source: stepNodeId,
          target: outputNodeId,
          sourceHandle: "right",
          targetHandle: "left",
          type: "smoothstep",
          animated: isEdgeActive,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: isEdgeActive ? strokeActive : strokeNormal,
          },
          style: {
            stroke: isEdgeActive ? strokeActive : strokeNormal,
            strokeWidth: isEdgeActive ? 2.5 : 1.75,
          },
        });
      });
    }

    stepOutputNodeIds[step.id] = currentStepOutputIds;
    const endX = outputX + OUTPUT_WIDTH;
    return { stepWidth: endX - startX, endX };
  }

  // Connect source step's output(s) to target step's input node
  function connectStepToStep(
    sourceStep: RunStep,
    targetStep: RunStep,
    edgeLabel?: string
  ) {
    const sourceOutputIds = stepOutputNodeIds[sourceStep.id] || [];
    const targetInputId = `in-${targetStep.id}`;
    if (sourceOutputIds.length === 0) return;

    const middleIdx = Math.floor(sourceOutputIds.length / 2);
    sourceOutputIds.forEach((outNodeId, outIdx) => {
      const isMiddle = outIdx === middleIdx;
      edges.push({
        id: `edge-lineage-${outNodeId}-to-${targetStep.id}`,
        source: outNodeId,
        target: targetInputId,
        sourceHandle: "right",
        targetHandle: "left",
        type: "smoothstep",
        animated: true,
        label: isMiddle ? edgeLabel : undefined,
        labelStyle: isMiddle
          ? { fill: strokeActive, fontSize: 9, fontFamily: "monospace", fontWeight: 700 }
          : undefined,
        labelBgStyle: isMiddle ? { fill: cardBg, fillOpacity: 0.95 } : undefined,
        labelBgPadding: isMiddle ? ([4, 2] as [number, number]) : undefined,
        style: {
          stroke: strokeActive,
          strokeWidth: 2,
          strokeDasharray: "4 4",
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeActive,
        },
      });
    });
  }

  // Use robust branch and memory structure detection
  const structure = detectPipelineStructure(steps);
  const { isBranching, preBranchSteps, branchLanes, postBranchSteps, totalBranches, memoryStep } =
    structure;

  let maxRenderedY = 160 + ESTIMATED_HEIGHT;
  const pipelineStartX = 40;
  let pipelineEndX = 40;

  if (!isBranching) {
    // -------------------------------------------------------------
    // CLASSIC LINEAR CONVEYOR LAYOUT (Single-query execution steps)
    // -------------------------------------------------------------
    let horizCurrentX = pipelineStartX;
    const HORIZ_CENTER_Y = 160;

    preBranchSteps.forEach((step, idx) => {
      const { endX } = renderStep(step, horizCurrentX, HORIZ_CENTER_Y);
      horizCurrentX = endX + HORIZ_STAGE_GAP;

      // Connect step N -> step N+1
      if (idx < preBranchSteps.length - 1) {
        const nextStep = preBranchSteps[idx + 1];
        connectStepToStep(step, nextStep, "NEXT STAGE");
      }
    });

    pipelineEndX = horizCurrentX;
    maxRenderedY = HORIZ_CENTER_Y + ESTIMATED_HEIGHT;
  } else {
    // -------------------------------------------------------------
    // PARALLEL MULTI-LANE DAG LAYOUT (Subquery & Multi-query pipelines)
    // -------------------------------------------------------------
    const LANE_GAP_Y = 270;
    const HORIZ_CENTER_Y = Math.max(220, ((totalBranches - 1) / 2) * LANE_GAP_Y + 140);

    let currentX = pipelineStartX;

    // 1. Render Pre-Branch Stages (e.g. Query Transformation)
    preBranchSteps.forEach((step, idx) => {
      const { endX } = renderStep(step, currentX, HORIZ_CENTER_Y);
      currentX = endX + HORIZ_STAGE_GAP;

      if (idx < preBranchSteps.length - 1) {
        connectStepToStep(step, preBranchSteps[idx + 1], "NEXT STAGE");
      }
    });

    // 2. Render Parallel Subquery Branch Lanes
    const branchStartX = currentX;
    let maxBranchEndX = branchStartX;

    for (let b = 1; b <= totalBranches; b++) {
      const laneY = HORIZ_CENTER_Y + (b - 1 - (totalBranches - 1) / 2) * LANE_GAP_Y;
      let laneX = branchStartX;
      const laneSteps = branchLanes.get(b) || [];

      laneSteps.forEach((step, sIdx) => {
        const { endX } = renderStep(step, laneX, laneY);
        laneX = endX + HORIZ_STAGE_GAP;

        // Intra-branch connection (e.g. Retrieval -> Rerank within Branch b)
        if (sIdx < laneSteps.length - 1) {
          connectStepToStep(step, laneSteps[sIdx + 1], `Q${b} DOCS`);
        }
      });

      if (laneX > maxBranchEndX) {
        maxBranchEndX = laneX;
      }
      if (laneY + 220 > maxRenderedY) {
        maxRenderedY = laneY + 220;
      }
    }

    // 3. Render Post-Branch Stages (e.g. Candidate Fusion, Generation)
    currentX = maxBranchEndX;
    postBranchSteps.forEach((step, idx) => {
      const { endX } = renderStep(step, currentX, HORIZ_CENTER_Y);
      currentX = endX + HORIZ_STAGE_GAP;

      // Connect Post-Branch steps sequentially (e.g. Fusion -> Generation)
      if (idx < postBranchSteps.length - 1) {
        const nextStep = postBranchSteps[idx + 1];
        const edgeLabel = step.step_type === "fusion" ? "FUSED CONTEXT" : "NEXT STAGE";
        connectStepToStep(step, nextStep, edgeLabel);
      }
    });

    pipelineEndX = currentX;

    // 4. DAG Lineage: Connect Query Transformation -> First step of each branch
    const transformStep =
      [...preBranchSteps].reverse().find((s) => s.step_type.includes("transform") || s.step_type.includes("query")) ||
      preBranchSteps[preBranchSteps.length - 1];

    if (transformStep) {
      const transformOutIds = stepOutputNodeIds[transformStep.id] || [];

      for (let b = 1; b <= totalBranches; b++) {
        const laneSteps = branchLanes.get(b) || [];
        if (laneSteps.length === 0) continue;
        const firstBranchStep = laneSteps[0];
        const targetInputId = `in-${firstBranchStep.id}`;

        const sourceNodeId =
          transformOutIds.length >= b
            ? transformOutIds[b - 1]
            : transformOutIds[0] || `step-${transformStep.id}`;

        edges.push({
          id: `edge-branch-fork-${sourceNodeId}-to-${firstBranchStep.id}`,
          source: sourceNodeId,
          target: targetInputId,
          sourceHandle: "right",
          targetHandle: "left",
          type: "smoothstep",
          animated: true,
          label: `Branch ${b} (Q${b})`,
          labelStyle: { fill: strokeActive, fontSize: 9, fontFamily: "monospace", fontWeight: 700 },
          labelBgStyle: { fill: cardBg, fillOpacity: 0.95 },
          labelBgPadding: [4, 2] as [number, number],
          style: {
            stroke: strokeActive,
            strokeWidth: 2,
            strokeDasharray: "4 4",
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: strokeActive,
          },
        });
      }
    }

    // 5. DAG Lineage: Connect Terminal step of each branch -> Fusion input
    const fusionStep =
      postBranchSteps.find((s) => s.step_type === "fusion") || postBranchSteps[0];

    if (fusionStep) {
      const targetInputId = `in-${fusionStep.id}`;

      for (let b = 1; b <= totalBranches; b++) {
        const laneSteps = branchLanes.get(b) || [];
        if (laneSteps.length === 0) continue;
        const terminalStep = laneSteps[laneSteps.length - 1];
        const terminalOutIds = stepOutputNodeIds[terminalStep.id] || [];
        if (terminalOutIds.length === 0) continue;

        const middleIdx = Math.floor(terminalOutIds.length / 2);
        const sourceNodeId = terminalOutIds[middleIdx];

        edges.push({
          id: `edge-branch-merge-${sourceNodeId}-to-${fusionStep.id}`,
          source: sourceNodeId,
          target: targetInputId,
          sourceHandle: "right",
          targetHandle: "left",
          type: "smoothstep",
          animated: true,
          label: `Q${b} Candidates`,
          labelStyle: { fill: strokeActive, fontSize: 9, fontFamily: "monospace", fontWeight: 700 },
          labelBgStyle: { fill: cardBg, fillOpacity: 0.95 },
          labelBgPadding: [4, 2] as [number, number],
          style: {
            stroke: strokeActive,
            strokeWidth: 2,
            strokeDasharray: "4 4",
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: strokeActive,
          },
        });
      }
    }
  }

  // -------------------------------------------------------------
  // DECOUPLED CONVERSATION MEMORY: Placed at bottom center with dual connections
  // -------------------------------------------------------------
  if (memoryStep) {
    const memY = maxRenderedY + 120;
    const memX = Math.max(40, (pipelineStartX + pipelineEndX) / 2 - 340);
    renderStep(memoryStep, memX, memY);

    const memoryOutIds = stepOutputNodeIds[memoryStep.id] || [];
    const memorySourceId = memoryOutIds[0] || `step-${memoryStep.id}`;

    // Connection 1: Memory -> Query Transformation (Conversation History for pronoun resolution)
    const transformStep = steps.find(
      (s) => s.step_type.includes("transform") || s.step_type.includes("query")
    );
    if (transformStep) {
      edges.push({
        id: `edge-memory-to-transform`,
        source: memorySourceId,
        target: `step-${transformStep.id}`,
        sourceHandle: "top",
        targetHandle: "bottom",
        type: "smoothstep",
        animated: true,
        label: "Conversation History (Pronoun Resolution)",
        labelStyle: { fill: strokeActive, fontSize: 9, fontFamily: "monospace", fontWeight: 700 },
        labelBgStyle: { fill: cardBg, fillOpacity: 0.95 },
        labelBgPadding: [4, 2] as [number, number],
        style: {
          stroke: strokeActive,
          strokeWidth: 2,
          strokeDasharray: "4 4",
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeActive,
        },
      });
    }

    // Connection 2: Memory -> LLM Generation (Dialogue context in prompt window)
    const generationStep = steps.find((s) => s.step_type === "generation");
    if (generationStep) {
      edges.push({
        id: `edge-memory-to-generation`,
        source: memorySourceId,
        target: `step-${generationStep.id}`,
        sourceHandle: "top",
        targetHandle: "bottom",
        type: "smoothstep",
        animated: true,
        label: "Chat Context (Prompt Window)",
        labelStyle: { fill: strokeActive, fontSize: 9, fontFamily: "monospace", fontWeight: 700 },
        labelBgStyle: { fill: cardBg, fillOpacity: 0.95 },
        labelBgPadding: [4, 2] as [number, number],
        style: {
          stroke: strokeActive,
          strokeWidth: 2,
          strokeDasharray: "4 4",
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeActive,
        },
      });
    }
  }

  return { nodes, edges };
}

function extractInputSummary(step: RunStep): {
  subLabel?: string;
  badgeCount?: number;
  previewText?: string;
} {
  const input = step.input;
  if (!input) return { previewText: "No input data" };

  const type = step.step_type.toLowerCase();

  if (type.includes("memory")) {
    const threadId = input?.thread_id ? String(input.thread_id).slice(0, 8) : null;
    const turns = input?.memory_turns ?? input?.limit;
    return {
      subLabel: turns ? `${turns} max turns requested` : "Context history query",
      previewText: threadId ? `Thread ${threadId} • Load recent dialogue window` : "Load recent dialogue window & summary",
    };
  }

  if (type.includes("transformation") || type.includes("query")) {
    const q =
      typeof input === "string"
        ? input
        : input.query || input.original_query || JSON.stringify(input);
    return {
      subLabel: "Raw query",
      previewText: typeof q === "string" ? q : JSON.stringify(q),
    };
  }

  if (type.includes("retrieval")) {
    const subIdx =
      input.subquery_index && input.total_subqueries
        ? ` [${input.subquery_index}/${input.total_subqueries}]`
        : "";
    const queries = Array.isArray(input.queries) ? input.queries : [input.query || ""];
    return {
      badgeCount: queries.length,
      subLabel: subIdx ? `Subquery${subIdx}` : `${queries.length} search queries`,
      previewText: queries.filter(Boolean).join(" | "),
    };
  }

  if (type.includes("reranking")) {
    const subIdx =
      input.subquery_index && input.total_subqueries
        ? ` [${input.subquery_index}/${input.total_subqueries}]`
        : "";
    const docCount = input.document_count ?? (Array.isArray(input.documents) ? input.documents.length : 0);
    return {
      badgeCount: docCount,
      subLabel: subIdx ? `Subquery${subIdx} (${docCount} docs)` : `${docCount} candidate docs`,
      previewText: input.query
        ? `Scoring against subquery: "${input.query}"`
        : `Evaluating ${docCount} candidates against search query`,
    };
  }

  if (type.includes("fusion")) {
    const subCount = input.subquery_count ?? (Array.isArray(input.queries) ? input.queries.length : null);
    const mode = input.mode ? ` (${input.mode})` : "";
    return {
      badgeCount: subCount ?? undefined,
      subLabel: subCount ? `Fusing candidates across ${subCount} subqueries${mode}` : "Candidate pool fusion",
      previewText: Array.isArray(input.queries) ? input.queries.join(" • ") : "Fusing candidate pools",
    };
  }

  if (type.includes("generation")) {
    const q = input.query || input.prompt || "";
    const ctxLen = input.context_length ? ` (~${Math.round(input.context_length / 4)} tokens)` : "";
    return {
      subLabel: `Context + Prompt${ctxLen}`,
      previewText: typeof q === "string" ? q : "Prompt context assembled",
    };
  }

  return {
    previewText: typeof input === "object" ? `${Object.keys(input).length} fields` : String(input),
  };
}

function extractOutputSummary(step: RunStep): {
  subLabel?: string;
  badgeCount?: number;
  previewText?: string;
} {
  const output = step.output;
  if (!output) return { previewText: "No output data recorded" };

  const type = step.step_type.toLowerCase();

  if (type.includes("memory")) {
    let turnCount = 0;
    let isSummarized = false;
    let summaryText: string | null = null;

    if (Array.isArray(output)) {
      // Legacy tuple array: [recent_turns, summary, is_summarized]
      const turns = Array.isArray(output[0]) ? output[0] : [];
      turnCount = turns.length;
      summaryText = typeof output[1] === "string" ? output[1] : null;
      isSummarized = Boolean(output[2]);
    } else if (typeof output === "object" && output !== null) {
      const obj = output as Record<string, any>;
      turnCount =
        typeof obj.turn_count === "number"
          ? obj.turn_count
          : Array.isArray(obj.recent_turns)
          ? obj.recent_turns.length
          : 0;
      summaryText = typeof obj.summary === "string" ? obj.summary : null;
      isSummarized = Boolean(obj.is_summarized);
    }

    const subLabel = isSummarized
      ? `${turnCount} turns in window • Compacted`
      : `${turnCount} prior turns loaded`;
    const previewText = summaryText
      ? `Summary: ${summaryText.slice(0, 100)}${summaryText.length > 100 ? "..." : ""}`
      : turnCount > 0
      ? `${turnCount} conversational turns in context window`
      : "No prior dialogue in thread";

    return {
      badgeCount: turnCount,
      subLabel,
      previewText,
    };
  }

  if (type.includes("transformation") || type.includes("query")) {
    let count = 0;
    let list: string[] = [];
    if (Array.isArray(output)) list = output;
    else if (Array.isArray(output.transformed_queries)) list = output.transformed_queries;
    else if (Array.isArray(output.queries)) list = output.queries;
    count = list.length;

    return {
      badgeCount: count,
      subLabel: `${count} transformed queries`,
      previewText: list.join(" • ") || "Transformed queries",
    };
  }

  if (type.includes("retrieval")) {
    let docs: any[] = [];
    if (Array.isArray(output)) docs = output;
    else if (Array.isArray(output.retrieved_documents)) docs = output.retrieved_documents;
    else if (Array.isArray(output.documents)) docs = output.documents;

    return {
      badgeCount: docs.length,
      subLabel: `${docs.length} chunks retrieved`,
      previewText: docs.length > 0 ? (docs[0].name || docs[0].title || "Retrieved vector chunks") : "No chunks",
    };
  }

  if (type.includes("reranking")) {
    let docs: any[] = [];
    if (Array.isArray(output)) docs = output;
    else if (Array.isArray(output.reranked_documents)) docs = output.reranked_documents;
    else if (Array.isArray(output.documents)) docs = output.documents;

    return {
      badgeCount: docs.length,
      subLabel: `${docs.length} reranked candidates`,
      previewText: `Top ${docs.length} relevant chunks selected`,
    };
  }

  if (type.includes("fusion")) {
    let docs: any[] = [];
    if (Array.isArray(output)) docs = output;
    else if (Array.isArray(output.fused_documents)) docs = output.fused_documents;
    else if (Array.isArray(output.documents)) docs = output.documents;

    const method = output?.fusion_method ? ` (${output.fusion_method.replace(/_/g, " ")})` : "";
    return {
      badgeCount: docs.length,
      subLabel: `${docs.length} fused candidates${method}`,
      previewText: `Combined top ${docs.length} chunks without starvation`,
    };
  }

  if (type.includes("generation")) {
    const text = typeof output === "string" ? output : output.response || output.answer || "";
    return {
      subLabel: `${text.length} chars generated`,
      previewText: text ? text.slice(0, 120) + (text.length > 120 ? "..." : "") : "Generated text",
    };
  }

  return {
    previewText: typeof output === "object" ? `${Object.keys(output).length} keys output` : String(output),
  };
}

function extractOutputItemSummary(
  item: unknown,
  index: number,
  total: number,
  stepType: string
): {
  label: string;
  subLabel?: string;
  previewText?: string;
} {
  const type = stepType.toLowerCase();

  // If overflow indicator item (capped to prevent vertical canvas blowout)
  if (typeof item === "object" && item !== null && (item as any).__is_overflow) {
    const overflow = item as any;
    return {
      label: `+${overflow.remaining} more items`,
      subLabel: `${overflow.total} total items in this step`,
      previewText: `Select this step to inspect all ${overflow.total} items in the presentation view.`,
    };
  }

  // If item is a string (e.g. transformed query string)
  if (typeof item === "string") {
    if (type.includes("transformation") || type.includes("query")) {
      return {
        label: `Query #${index + 1}`,
        subLabel: `Query ${index + 1} of ${total}`,
        previewText: item,
      };
    }
    return {
      label: `Item #${index + 1}`,
      subLabel: `${index + 1} of ${total}`,
      previewText: item,
    };
  }

  // If item is an object (e.g. chunk/doc)
  if (typeof item === "object" && item !== null) {
    const doc = item as Record<string, any>;
    const score = doc.rerank_score ?? doc.score ?? doc.relevance_score ?? doc.metadata?.score;
    const scoreStr = typeof score === "number" ? `score: ${score.toFixed(3)}` : undefined;

    if (type.includes("retrieval")) {
      const docName =
        doc.name ||
        doc.title ||
        doc.metadata?.document_name ||
        (doc.id ? `Chunk ${String(doc.id).slice(0, 8)}` : `Chunk #${index + 1}`);
      const snippet = doc.snippet || doc.content || doc.text || doc.page_content || "";
      return {
        label: docName,
        subLabel: scoreStr ? `Retrieved #${index + 1} • ${scoreStr}` : `Retrieved Chunk #${index + 1}`,
        previewText: snippet
          ? typeof snippet === "string"
            ? snippet.length > 120
              ? snippet.slice(0, 120) + "..."
              : snippet
            : JSON.stringify(snippet)
          : undefined,
      };
    }

    if (type.includes("reranking")) {
      const docName =
        doc.name ||
        doc.title ||
        doc.metadata?.document_name ||
        (doc.id ? `Chunk ${String(doc.id).slice(0, 8)}` : `Candidate #${index + 1}`);
      const snippet = doc.snippet || doc.content || doc.text || doc.page_content || "";
      return {
        label: docName,
        subLabel: scoreStr ? `Rank #${index + 1} • ${scoreStr}` : `Rank #${index + 1}`,
        previewText: snippet
          ? typeof snippet === "string"
            ? snippet.length > 120
              ? snippet.slice(0, 120) + "..."
              : snippet
            : JSON.stringify(snippet)
          : undefined,
      };
    }

    if (type.includes("fusion")) {
      const docName =
        doc.name ||
        doc.title ||
        doc.metadata?.document_name ||
        (doc.id ? `Chunk ${String(doc.id).slice(0, 8)}` : `Fused #${index + 1}`);
      const snippet = doc.snippet || doc.content || doc.text || doc.page_content || "";
      return {
        label: docName,
        subLabel: scoreStr ? `Fused #${index + 1} • ${scoreStr}` : `Fused #${index + 1}`,
        previewText: snippet
          ? typeof snippet === "string"
            ? snippet.length > 120
              ? snippet.slice(0, 120) + "..."
              : snippet
            : JSON.stringify(snippet)
          : undefined,
      };
    }

    // Generic object
    const label = doc.name || doc.title || doc.id || `Item #${index + 1}`;
    const snippet =
      doc.snippet || doc.content || doc.text || doc.summary || doc.message || JSON.stringify(doc);
    return {
      label: String(label),
      subLabel: scoreStr || `${index + 1} of ${total}`,
      previewText:
        typeof snippet === "string"
          ? snippet.length > 120
            ? snippet.slice(0, 120) + "..."
            : snippet
          : JSON.stringify(snippet),
    };
  }

  // Primitive number / boolean
  return {
    label: `Item #${index + 1}`,
    previewText: String(item),
  };
}
