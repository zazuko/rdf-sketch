<template>
    <div style="height: 100%; width:100%; position: relative;">
      <div v-if="isLoading" class="loading-overlay">
        <div class="loader"></div>
        <div style="margin-top: 1rem; font-family: sans-serif;">Rendering graph layout...</div>
      </div>
    <VueFlow
    v-model:nodes="nodes"
    v-model:edges="edges"
    :min-zoom="0.00005"
    :max-zoom="10"
    :fit-view="true"
    @nodes-initialized="onNodesInitialized"
    @node-drag="onNodeDrag"
    @edge-click="zoomToEdgeSource"
    >

      <template #node-custom="customNodeProps">
      <ResourceNode v-bind="customNodeProps" />
    </template>
    <template #edge-custom="customEdgeProps">
      <FloatingEdge v-bind="customEdgeProps" />
    </template>
  </VueFlow>
</div>
</template>

<script setup lang="ts">

import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch, type PropType } from 'vue';

import type { Link } from '@/model/link.model';
import type { Resource } from '@/model/resource.model';
import type { Dataset, Term } from '@rdfjs/types';

import {
  VueFlow,
  setupVueFlow,
  MarkerType,
  type Node,
  type Edge,
  type NodeDragEvent,
  type EdgeMouseEvent,
} from '@xyflow/vue';

import { linksFromResources, resourcesFromDataset } from '../resources-utils';
import { useLayout } from '../layout/use-layout';

import ResourceNode from './graph/resource-node/ResourceNode.vue';
import FloatingEdge from './graph/floating-edge/FloatingEdge.vue';


export type CustomNodeTypes = 'custom' | 'special';
export type CustomNode = Node<{ resource: Resource }, CustomNodeTypes>;
type CustomEdgeTypes = 'custom' | 'special';
export type CustomEdge = Edge<Link, CustomEdgeTypes>;

const props = defineProps({
  dataset: {
    type: Object as PropType<Dataset>,
    required: true
  }
});

const { elkLayout } = useLayout();
const { fitView, getInternalNode, getNode } = setupVueFlow<CustomNode, CustomEdge>();

const resources = computed(() => {
  const res = resourcesFromDataset(props.dataset);
  return res;
});

const links = computed(() => {
  const lks = linksFromResources(resources.value);
  return lks;
});

const nodes = shallowRef<CustomNode[]>([]);
const edges = shallowRef<CustomEdge[]>([]);
const isLoading = ref<boolean>(false);
let hasLaidOut = false;
let layoutRunId = 0;
let layoutTimeout: ReturnType<typeof setTimeout> | null = null;
let fallbackTimeout: ReturnType<typeof setTimeout> | null = null;
let fitViewTimeout: ReturnType<typeof setTimeout> | null = null;

function clearLayoutTimers() {
  if (layoutTimeout) {
    clearTimeout(layoutTimeout);
    layoutTimeout = null;
  }
  if (fallbackTimeout) {
    clearTimeout(fallbackTimeout);
    fallbackTimeout = null;
  }
  if (fitViewTimeout) {
    clearTimeout(fitViewTimeout);
    fitViewTimeout = null;
  }
}

onBeforeUnmount(() => {
  clearLayoutTimers();
});

watch([resources, links], async ([newResources, newLinks]) => {
  layoutRunId++;
  const currentRunId = layoutRunId;
  clearLayoutTimers();

  if (newResources.length === 0) {
    hasLaidOut = true;
    nodes.value = [];
    edges.value = [];
    isLoading.value = false;
    return;
  }

  isLoading.value = true;
  hasLaidOut = false; // allow layout to run again for new data
  nodes.value = newResources.map(resource => ({
    id: resource.id,
    type: 'custom',
    position: { x: 0, y: 0 },
    data: { resource },
    style: { opacity: 0 } // Hide nodes until layout is calculated
  }));

  edges.value = newLinks.map(link => ({
    id: `${link.source}-${link.sourceProperty}-${link.target}`,
    source: link.source,
    target: link.target,
    sourceHandle: `${link.source}-${link.sourceProperty}-right`,
    animated: false,
    hidden: true, // Hide edges until layout is calculated
    data: link,
    type: 'custom',
    markerEnd: { type: MarkerType.ArrowClosed }
  }));

  await nextTick();
  if (currentRunId !== layoutRunId) return;

  // When existing node IDs are reused (e.g., changing RDF format or updating properties),
  // Vue Flow keeps their previous dimensions so @nodes-initialized does not re-fire.
  const allNodesMeasured = nodes.value.length > 0 && nodes.value.every(n => {
    const internalNode = getInternalNode(n.id);
    return (internalNode?.measured?.width ?? 0) > 0 && (internalNode?.measured?.height ?? 0) > 0;
  });

  if (allNodesMeasured) {
    onNodesInitialized();
  } else {
    // Safety fallback in case ResizeObserver does not fire for any node
    fallbackTimeout = setTimeout(() => {
      if (currentRunId === layoutRunId && !hasLaidOut) {
        onNodesInitialized();
      }
    }, 300);
  }
}, { immediate: true });

async function onNodesInitialized() {
  // Guard: after the first layout, updating nodes.value causes Vue Flow to re-fire
  // this event. We only want to run the expensive ELK layout once per data change.
  if (hasLaidOut) return;
  hasLaidOut = true;
  const currentRunId = layoutRunId;

  clearLayoutTimers();

  // Wait a moment for Vue Flow to fully apply CSS and typography rendering to DOM
  // so that internalNode.measured gets accurately populated by the internal ResizeObserver.
  layoutTimeout = setTimeout(async () => {
    if (currentRunId !== layoutRunId) return;
    try {
      // Vue Flow stores actual DOM dimensions on the InternalNode's measured property!
      // Merge these dimensions before running ELK layout.
      const nodesWithDimensions = nodes.value.map(n => {
        const internalNode = getInternalNode(n.id);
        return {
          ...n,
          dimensions: {
            width: internalNode?.measured?.width || 500,
            height: internalNode?.measured?.height || 200
          }
        };
      });

      const nodesWithLayout = await elkLayout(nodesWithDimensions, edges.value);
      if (currentRunId !== layoutRunId) return;

      if (nodesWithLayout) {
        nodes.value = nodesWithLayout.nodes.map(({ dimensions: _dimensions, ...n }: CustomNode & { dimensions?: unknown }) => ({
          ...n,
          style: { opacity: 1 } // Show nodes once layout is applied
        }));
        edges.value = (nodesWithLayout.edges as CustomEdge[]).map((e) => ({
          ...e,
          hidden: false // Show edges once layout is applied
        }));
      } else {
        nodes.value = nodes.value.map((n: CustomNode) => ({
          ...n,
          style: { opacity: 1 }
        }));
        edges.value = edges.value.map((e: CustomEdge) => ({
          ...e,
          hidden: false
        }));
      }
    } finally {
      if (currentRunId === layoutRunId) {
        isLoading.value = false;
      }
    }

    fitViewTimeout = setTimeout(() => {
      if (currentRunId !== layoutRunId) return;
      fitView({ padding: 0.1, duration: 800 });
    }, 200);
  }, 50);
}

function onNodeDrag(nodeDragEvent: NodeDragEvent<CustomNode>) {
  const focusNode = nodeDragEvent.node;
  const focusX = getInternalNode(focusNode.id)?.internals.positionAbsolute.x ?? focusNode.position.x;

  let changed = false;
  const updatedEdges = edges.value.map((edge) => {
    // outgoing arrows: check whether to use the left or right handle on the dragged node
    if (edge.source === focusNode.id) {
      const targetNode = getInternalNode(edge.target);
      if (!targetNode) return edge;
      const targetX = targetNode.internals.positionAbsolute.x;
      const desiredSide = targetX < focusX ? 'left' : 'right';
      const nextHandle = `${focusNode.id}-${edge.data?.sourceProperty}-${desiredSide}`;
      if (edge.sourceHandle !== nextHandle) {
        changed = true;
        return { ...edge, sourceHandle: nextHandle };
      }
    } else if (edge.target === focusNode.id) {
      // incoming arrows: check whether the source node should connect from its right or left handle
      const sourceNode = getInternalNode(edge.source);
      if (!sourceNode) return edge;
      const sourceX = sourceNode.internals.positionAbsolute.x;
      const desiredSide = sourceX < focusX ? 'right' : 'left';
      const nextHandle = `${sourceNode.id}-${edge.data?.sourceProperty}-${desiredSide}`;
      if (edge.sourceHandle !== nextHandle) {
        changed = true;
        return { ...edge, sourceHandle: nextHandle };
      }
    }
    return edge;
  });

  if (changed) {
    edges.value = updatedEdges;
  }
}

function zoomToEdgeSource(e: EdgeMouseEvent<CustomEdge>) {
  fitView({
    nodes: [{ id: e.edge.source }],
    duration: 1000, // use this if you want a smooth transition to the node
    padding: 0.3 // use this for some padding around the node
  });
}

function zoomToTerm(term: Term) {
  if (!(term.termType === 'NamedNode' || term.termType === 'BlankNode')) {
    return;
  }
  const node = getNode(term.value);
  if (!node) {
    return;
  }
  fitView({
    nodes: [{ id: node.id }],
    duration: 1000,
    padding: 0.3
  });
}

function zoomFitView() {
  setTimeout(() => {
    fitView({
      duration: 1000,
      padding: 0.3
    });
  }, 100);
}

defineExpose({
  zoomToTerm,
  zoomFitView
});

</script>

<style>

@import '@xyflow/vue/style.css';

.vue-flow {
  --xy-background-color: transparent;
  --xy-edge-stroke: #b1b1b7;
}

#menu {
  position: fixed;
  bottom: 20px;
  right: 20px;
  background-color: white;
  border: 1px solid black;
  padding: 10px;
  pointer-events: auto;
}

.control {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 0.5rem;
}

.cog {
  margin-left: auto;
  margin-right: 0;
  color: #8a9ba1;
}

.loading-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.loader {
  border: 4px solid var(--vscode-dropdown-border, var(--clr-n-20, #E5E5E5));
  border-top: 4px solid var(--vscode-button-background, var(--clr-p-500, #A89271));
  border-radius: 50%;
  width: 40px;
  height: 40px;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

</style>

