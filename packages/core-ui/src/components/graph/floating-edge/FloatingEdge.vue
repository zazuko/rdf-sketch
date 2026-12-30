<script lang="ts" setup>
import { computed } from 'vue'
import type { EdgeProps } from '@xyflow/vue'
import { BaseEdge, Position, getBezierPath, useInternalNode } from '@xyflow/vue'
import { getEdgeParams } from './floating-edge-utils'

const props = defineProps<EdgeProps>()

const sourceNode = useInternalNode(() => props.source)
const targetNode = useInternalNode(() => props.target)

const edgeParams = computed(() => {
  if (!sourceNode.value || !targetNode.value) {
    return null
  }
  return getEdgeParams(sourceNode.value, targetNode.value)
})

const newEdgePath = computed(() => {
  if (!edgeParams.value || !Number.isFinite(edgeParams.value.sx)) {
    return null
  }

  const sx = props.sourcePosition === Position.Right ? props.sourceX - 3 : props.sourceX + 3
  const sy = props.sourceY
  const sourcePos = props.sourcePosition
  return getBezierPath({
    sourceX: sx,
    sourceY: sy,
    targetX: edgeParams.value.tx < edgeParams.value.sx ? edgeParams.value.tx + 3 : edgeParams.value.tx - 3,
    targetY: edgeParams.value.ty,
    sourcePosition: sourcePos,
    targetPosition: edgeParams.value.targetPos,
  })
})
</script>

<template>
  <BaseEdge
    v-if="newEdgePath"
    :id="id"
    :path="newEdgePath[0]"
    :marker-start="markerStart"
    :marker-end="markerEnd"
    :style="style"
  />
</template>