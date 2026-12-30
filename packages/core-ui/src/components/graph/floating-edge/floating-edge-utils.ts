import type { Edge, InternalNode, XYPosition } from '@xyflow/vue'
import { MarkerType, Position } from '@xyflow/vue'

// this helper function returns the intersection point
// of the line between the center of the intersectionNode and the target node
function getNodeIntersection(intersectionNode: InternalNode, targetNode: InternalNode): XYPosition {
    // https://math.stackexchange.com/questions/1724792/an-algorithm-for-finding-the-intersection-point-between-a-center-of-vision-and-a
    const intersectionNodeWidth = intersectionNode.measured.width ?? 0
    const intersectionNodeHeight = intersectionNode.measured.height ?? 0
    const intersectionNodePosition = intersectionNode.internals.positionAbsolute
    const targetPosition = targetNode.internals.positionAbsolute

    const w = intersectionNodeWidth / 2
    const h = intersectionNodeHeight / 2

    if (w === 0 || h === 0) {
        return { x: intersectionNodePosition.x, y: intersectionNodePosition.y }
    }

    const x2 = intersectionNodePosition.x + w
    const y2 = intersectionNodePosition.y + h
    const x1 = targetPosition.x + (targetNode.measured.width ?? 0) / 2
    const y1 = targetPosition.y + (targetNode.measured.height ?? 0) / 2

    const xx1 = (x1 - x2) / (2 * w) - (y1 - y2) / (2 * h)
    const yy1 = (x1 - x2) / (2 * w) + (y1 - y2) / (2 * h)
    const denom = Math.abs(xx1) + Math.abs(yy1)
    if (denom === 0) {
        return { x: x2, y: y2 }
    }
    const a = 1 / denom
    const xx3 = a * xx1
    const yy3 = a * yy1
    const x = w * (xx3 + yy3) + x2
    const y = h * (-xx3 + yy3) + y2

    return { x, y }
}

// returns the position (top, right, bottom or left) passed node compared to the intersection point
function getEdgePosition(node: InternalNode, intersectionPoint: XYPosition) {
    const pos = node.internals.positionAbsolute
    const width = node.measured.width ?? 0
    const height = node.measured.height ?? 0
    const nx = Math.round(pos.x)
    const ny = Math.round(pos.y)
    const px = Math.round(intersectionPoint.x)
    const py = Math.round(intersectionPoint.y)

    if (px <= nx + 1) {
        return Position.Left
    }
    if (px >= nx + width - 1) {
        return Position.Right
    }
    if (py <= ny + 1) {
        return Position.Top
    }
    if (py >= ny + height - 1) {
        return Position.Bottom
    }

    return Position.Top
}

// returns the parameters (sx, sy, tx, ty, sourcePos, targetPos) you need to create an edge
export function getEdgeParams(source: InternalNode, target: InternalNode) {
    const sourceIntersectionPoint = getNodeIntersection(source, target)
    const targetIntersectionPoint = getNodeIntersection(target, source)

    const sourcePos = getEdgePosition(source, sourceIntersectionPoint)
    const targetPos = getEdgePosition(target, targetIntersectionPoint)

    return {
        sx: sourceIntersectionPoint.x,
        sy: sourceIntersectionPoint.y,
        tx: targetIntersectionPoint.x,
        ty: targetIntersectionPoint.y,
        sourcePos,
        targetPos,
    }
}

export function createElements() {
    const win = typeof window !== 'undefined' ? window : ({} as any)
    const elements = []
    const center = { x: win.innerWidth / 2, y: win.innerHeight / 2 }

    elements.push({ id: 'target', label: 'Target', position: center })

    for (let i = 0; i < 8; i++) {
        const degrees = i * (360 / 8)
        const radians = degrees * (Math.PI / 180)
        const x = 250 * Math.cos(radians) + center.x
        const y = 250 * Math.sin(radians) + center.y

        elements.push({ id: `${i}`, label: 'Source', position: { x, y } })

        elements.push({
            id: `edge-${i}`,
            target: 'target',
            source: `${i}`,
            type: 'floating',
            markerEnd: { type: MarkerType.Arrow },
            markerStart: {
                id: 'markerstart',
                type: MarkerType.Arrow,
                orient: 'auto-start-reverse',
            },
        } as Edge)
    }

    return elements
}