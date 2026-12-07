import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(scriptDir, '..')
const sourcePath = path.join(repoRoot, 'docs', 'diagrams', '01-global-er.er.json')
const svgPath = path.join(repoRoot, 'docs', 'diagrams', '01-global-er.svg')
const pngPath = path.join(repoRoot, 'docs', 'diagrams', '01-global-er.png')
const require = createRequire(import.meta.url)

let playwright
try {
  playwright = require('playwright')
} catch {
  const modulePath = process.env.PLAYWRIGHT_MODULE
  if (!modulePath) {
    throw new Error(
      'Playwright is not resolvable. Set PLAYWRIGHT_MODULE to the playwright package directory.'
    )
  }
  playwright = require(modulePath)
}

const model = JSON.parse(await fs.readFile(sourcePath, 'utf8'))
const entities = new Map(model.entities.map((entity) => [entity.id, entity]))
const relations = new Map(model.relationships.map((relation) => [relation.id, relation]))
const owners = new Map([...entities, ...relations])
const entityWidth = 190
const entityHeight = 76
const attributeWidth = 228
const attributeHeight = 72
const relationWidth = 160
const relationHeight = 112
const browserCandidates = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  playwright.chromium.executablePath(),
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean)
const executablePath = browserCandidates.find((candidate) => existsSync(candidate))
if (!executablePath) {
  throw new Error('No Chromium-based browser executable was found.')
}

function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function line(x1, y1, x2, y2, className) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${className}" />`
}

function pointOnLine(from, to, ratio) {
  return {
    x: from.x + (to.x - from.x) * ratio,
    y: from.y + (to.y - from.y) * ratio
  }
}

function pointAtPolar(origin, radius, angleDegrees) {
  const angle = (angleDegrees * Math.PI) / 180
  return {
    x: origin.x + Math.cos(angle) * radius,
    y: origin.y + Math.sin(angle) * radius
  }
}

function cardinalityPosition(point, from, to, side = 1) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy) || 1
  const offset = 24
  return {
    x: point.x + (-dy / length) * offset * side,
    y: point.y + (dx / length) * offset * side
  }
}

function cardinalityLabel(point, label) {
  return [
    `<text x="${point.x}" y="${point.y}" class="cardinality">`,
    escapeXml(label),
    '</text>'
  ].join('')
}

function segmentIntersectsBox(from, to, box, margin = 0) {
  const minX = box.x - box.width / 2 - margin
  const maxX = box.x + box.width / 2 + margin
  const minY = box.y - box.height / 2 - margin
  const maxY = box.y + box.height / 2 + margin
  const dx = to.x - from.x
  const dy = to.y - from.y
  let t0 = 0
  let t1 = 1
  const checks = [
    [-dx, from.x - minX],
    [dx, maxX - from.x],
    [-dy, from.y - minY],
    [dy, maxY - from.y]
  ]

  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) {
        return false
      }
      continue
    }
    const ratio = q / p
    if (p < 0) {
      t0 = Math.max(t0, ratio)
    } else {
      t1 = Math.min(t1, ratio)
    }
    if (t0 > t1) {
      return false
    }
  }
  return true
}

function getFanLayout(count) {
  const layouts = {
    1: [{ offset: 0, distance: 250 }],
    2: [
      { offset: -50, distance: 270 },
      { offset: 50, distance: 270 }
    ],
    3: [
      { offset: -55, distance: 270 },
      { offset: 0, distance: 360 },
      { offset: 55, distance: 270 }
    ],
    4: [
      { offset: -65, distance: 260 },
      { offset: -22, distance: 370 },
      { offset: 22, distance: 370 },
      { offset: 65, distance: 260 }
    ],
    5: [
      { offset: -75, distance: 250 },
      { offset: -38, distance: 350 },
      { offset: 0, distance: 430 },
      { offset: 38, distance: 350 },
      { offset: 75, distance: 250 }
    ]
  }
  return layouts[count] ?? Array.from({ length: count }, (_, index) => ({
    offset: (index - (count - 1) / 2) * 30,
    distance: 340
  }))
}

const isRadial = model.layout?.mode === 'radial'
if (isRadial) {
  const center = model.layout.center
  const centralEntityId = model.layout.centralEntity
  for (const entity of model.entities) {
    if (entity.id === centralEntityId) {
      entity.x = center.x
      entity.y = center.y
      continue
    }
    const point = pointAtPolar(center, entity.radius, entity.angle)
    entity.x = point.x
    entity.y = point.y
  }
  for (const relation of model.relationships) {
    const point = pointAtPolar(center, relation.radius, relation.angle)
    relation.x = point.x
    relation.y = point.y
  }

  const attributesByOwner = new Map()
  for (const attribute of model.attributes) {
    if (!attributesByOwner.has(attribute.owner)) {
      attributesByOwner.set(attribute.owner, [])
    }
    attributesByOwner.get(attribute.owner).push(attribute)
  }

  for (const [ownerId, ownerAttributes] of attributesByOwner) {
    const owner = owners.get(ownerId)
    if (!owner) {
      throw new Error(`Unknown E-R owner for attribute group: ${ownerId}`)
    }

    if (ownerId === centralEntityId) {
      const centralAngles = [210, 268, 320, 10, 57, 145]
      ownerAttributes.forEach((attribute, index) => {
        const angle = centralAngles[index % centralAngles.length]
        const point = pointAtPolar(owner, 430, angle)
        attribute.x = point.x
        attribute.y = point.y
      })
      continue
    }

    const baseAngle = owner.attributeDirection ?? owner.angle
    const defaultLayout = getFanLayout(ownerAttributes.length)
    const layout =
      owner.attributeAngles?.length === ownerAttributes.length
        ? owner.attributeAngles.map((angle, index) => ({
            angle,
            distance: owner.attributeDistances?.[index] ?? 340
          }))
        : owner.attributeOffsets?.length === ownerAttributes.length &&
      owner.attributeDistances?.length === ownerAttributes.length
        ? owner.attributeOffsets.map((offset, index) => ({
            offset,
            distance: owner.attributeDistances[index]
          }))
        : defaultLayout
    ownerAttributes.forEach((attribute, index) => {
      const slot = layout[index]
      const point = pointAtPolar(
        owner,
        slot.distance,
        slot.angle ?? baseAngle + slot.offset
      )
      attribute.x = point.x
      attribute.y = point.y
    })
  }

  const fixedNodes = [
    ...model.entities.map((entity) => ({
      ...entity,
      width: entityWidth,
      height: entityHeight
    })),
    ...model.relationships.map((relation) => ({
      ...relation,
      width: relationWidth,
      height: relationHeight
    }))
  ]
  const padding = 34

  function separateFromFixed(attribute) {
    for (const node of fixedNodes) {
      const overlapX =
        (attributeWidth + node.width) / 2 + padding - Math.abs(attribute.x - node.x)
      const overlapY =
        (attributeHeight + node.height) / 2 + padding - Math.abs(attribute.y - node.y)
      if (overlapX <= 0 || overlapY <= 0) {
        continue
      }
      if (overlapX < overlapY) {
        attribute.x += (attribute.x >= node.x ? 1 : -1) * overlapX
      } else {
        attribute.y += (attribute.y >= node.y ? 1 : -1) * overlapY
      }
    }
  }

  for (let iteration = 0; iteration < 180; iteration += 1) {
    for (const attribute of model.attributes) {
      separateFromFixed(attribute)
    }

    for (let leftIndex = 0; leftIndex < model.attributes.length; leftIndex += 1) {
      for (
        let rightIndex = leftIndex + 1;
        rightIndex < model.attributes.length;
        rightIndex += 1
      ) {
        const left = model.attributes[leftIndex]
        const right = model.attributes[rightIndex]
        const overlapX =
          attributeWidth + padding - Math.abs(left.x - right.x)
        const overlapY =
          attributeHeight + padding - Math.abs(left.y - right.y)
        if (overlapX <= 0 || overlapY <= 0) {
          continue
        }
        if (overlapX < overlapY) {
          const direction = left.x <= right.x ? -1 : 1
          left.x += (direction * overlapX) / 2
          right.x -= (direction * overlapX) / 2
        } else {
          const direction = left.y <= right.y ? -1 : 1
          left.y += (direction * overlapY) / 2
          right.y -= (direction * overlapY) / 2
        }
      }
    }

    for (const attribute of model.attributes) {
      attribute.x = Math.min(
        model.canvas.width - attributeWidth / 2 - 20,
        Math.max(attributeWidth / 2 + 20, attribute.x)
      )
      attribute.y = Math.min(
        model.canvas.height - attributeHeight / 2 - 20,
        Math.max(attributeHeight / 2 + 20, attribute.y)
      )
    }
  }

  const boxesOverlap = (left, right, leftWidth, leftHeight, rightWidth, rightHeight) =>
    Math.abs(left.x - right.x) < (leftWidth + rightWidth) / 2 &&
    Math.abs(left.y - right.y) < (leftHeight + rightHeight) / 2
  const remainingNodeOverlaps = model.attributes.filter((attribute) =>
    fixedNodes.some((node) =>
      boxesOverlap(
        attribute,
        node,
        attributeWidth,
        attributeHeight,
        node.width,
        node.height
      )
    )
  ).length
  const remainingAttributeOverlaps = model.attributes.reduce(
    (count, attribute, index) =>
      count +
      model.attributes
        .slice(index + 1)
        .filter((other) =>
          boxesOverlap(
            attribute,
            other,
            attributeWidth,
            attributeHeight,
            attributeWidth,
            attributeHeight
          )
        ).length,
    0
  )
  if (remainingNodeOverlaps > 0 || remainingAttributeOverlaps > 0) {
    throw new Error(
      `Radial attribute layout still has ${remainingNodeOverlaps} node overlaps and ${remainingAttributeOverlaps} attribute overlaps.`
    )
  }
}

const sceneObstacles = [
  ...model.entities.map((source) => ({
    source,
    kind: 'entity',
    x: source.x,
    y: source.y,
    width: entityWidth,
    height: entityHeight
  })),
  ...model.relationships.map((source) => ({
    source,
    kind: 'relation',
    x: source.x,
    y: source.y,
    width: relationWidth,
    height: relationHeight
  })),
  ...model.attributes.map((source) => ({
    source,
    kind: 'attribute',
    x: source.x,
    y: source.y,
    width: attributeWidth,
    height: attributeHeight
  }))
]

const layoutIssues = []

for (let leftIndex = 0; leftIndex < sceneObstacles.length; leftIndex += 1) {
  for (
    let rightIndex = leftIndex + 1;
    rightIndex < sceneObstacles.length;
    rightIndex += 1
  ) {
    const left = sceneObstacles[leftIndex]
    const right = sceneObstacles[rightIndex]
    const overlaps =
      Math.abs(left.x - right.x) < (left.width + right.width) / 2 + 10 &&
      Math.abs(left.y - right.y) < (left.height + right.height) / 2 + 10
    if (overlaps) {
      layoutIssues.push(
        `${left.kind} ${left.source.id ?? left.source.label} overlaps ${right.kind} ${right.source.id ?? right.source.label}`
      )
    }
  }
}

function assertSegmentClear(from, to, excludedSources, description) {
  const blocked = sceneObstacles.find(
    (obstacle) =>
      !excludedSources.includes(obstacle.source) &&
      segmentIntersectsBox(from, to, obstacle, 8)
  )
  if (blocked) {
    layoutIssues.push(
      `${description} (${from.x.toFixed(1)},${from.y.toFixed(1)})->(${to.x.toFixed(1)},${to.y.toFixed(1)}) intersects ${blocked.kind} ${blocked.source.id ?? blocked.source.label} at (${blocked.x.toFixed(1)},${blocked.y.toFixed(1)})`
    )
  }
}

const edges = []
for (const attribute of model.attributes) {
  const owner = owners.get(attribute.owner)
  if (!owner) {
    throw new Error(`Unknown E-R owner for attribute ${attribute.id}: ${attribute.owner}`)
  }
  assertSegmentClear(owner, attribute, [owner, attribute], `Attribute line ${attribute.id}`)
  edges.push(line(owner.x, owner.y, attribute.x, attribute.y, 'attribute-line'))
}

const cardinalityLabels = []
for (const relation of model.relationships) {
  const leftEntity = entities.get(relation.left.entity)
  const rightEntity = entities.get(relation.right.entity)
  if (!leftEntity || !rightEntity) {
    throw new Error(`Unknown entity on relationship ${relation.id}`)
  }

  assertSegmentClear(
    leftEntity,
    relation,
    [leftEntity, relation],
    `Left relation line ${relation.id}`
  )
  assertSegmentClear(
    relation,
    rightEntity,
    [relation, rightEntity],
    `Right relation line ${relation.id}`
  )
  edges.push(line(leftEntity.x, leftEntity.y, relation.x, relation.y, 'relation-line'))
  edges.push(line(relation.x, relation.y, rightEntity.x, rightEntity.y, 'relation-line'))
  const leftLabelPoint = cardinalityPosition(
    pointOnLine(leftEntity, relation, 0.72),
    leftEntity,
    relation,
    1
  )
  const rightLabelPoint = cardinalityPosition(
    pointOnLine(relation, rightEntity, 0.28),
    relation,
    rightEntity,
    -1
  )
  cardinalityLabels.push(
    {
      x: leftLabelPoint.x,
      y: leftLabelPoint.y,
      width: 34,
      height: 38,
      description: `${relation.id} left cardinality`
    },
    {
      x: rightLabelPoint.x,
      y: rightLabelPoint.y,
      width: 34,
      height: 38,
      description: `${relation.id} right cardinality`
    }
  )
  edges.push(
    cardinalityLabel(leftLabelPoint, relation.left.cardinality)
  )
  edges.push(
    cardinalityLabel(rightLabelPoint, relation.right.cardinality)
  )
}

for (const label of cardinalityLabels) {
  const blocked = sceneObstacles.find((obstacle) =>
    segmentIntersectsBox(label, label, obstacle, 8)
  )
  if (blocked) {
    layoutIssues.push(
      `${label.description} overlaps ${blocked.kind} ${blocked.source.id ?? blocked.source.label}`
    )
  }
}
for (let leftIndex = 0; leftIndex < cardinalityLabels.length; leftIndex += 1) {
  for (
    let rightIndex = leftIndex + 1;
    rightIndex < cardinalityLabels.length;
    rightIndex += 1
  ) {
    const left = cardinalityLabels[leftIndex]
    const right = cardinalityLabels[rightIndex]
    if (
      Math.abs(left.x - right.x) < (left.width + right.width) / 2 &&
      Math.abs(left.y - right.y) < (left.height + right.height) / 2
    ) {
      layoutIssues.push(`${left.description} overlaps ${right.description}`)
    }
  }
}
if (layoutIssues.length > 0) {
  throw new Error(`E-R layout has ${layoutIssues.length} intersections:\n${layoutIssues.join('\n')}`)
}

const entityNodes = model.entities
  .map((entity) => {
    const x = entity.x - entityWidth / 2
    const y = entity.y - entityHeight / 2
    return [
      `<g class="entity" data-id="${escapeXml(entity.id)}">`,
      `<rect x="${x}" y="${y}" width="${entityWidth}" height="${entityHeight}" />`,
      `<text x="${entity.x}" y="${entity.y}">${escapeXml(entity.label)}</text>`,
      '</g>'
    ].join('')
  })
  .join('')

const relationNodes = model.relationships
  .map((relation) => {
    const halfWidth = relationWidth / 2
    const halfHeight = relationHeight / 2
    const points = [
      `${relation.x},${relation.y - halfHeight}`,
      `${relation.x + halfWidth},${relation.y}`,
      `${relation.x},${relation.y + halfHeight}`,
      `${relation.x - halfWidth},${relation.y}`
    ].join(' ')
    return [
      `<g class="relation" data-id="${escapeXml(relation.id)}">`,
      `<polygon points="${points}" />`,
      `<text x="${relation.x}" y="${relation.y}">${escapeXml(relation.label)}</text>`,
      '</g>'
    ].join('')
  })
  .join('')

const attributeNodes = model.attributes
  .map(
    (attribute) =>
      [
        `<g class="attribute" data-id="${escapeXml(attribute.id)}">`,
        `<ellipse cx="${attribute.x}" cy="${attribute.y}" rx="${attributeWidth / 2}" ry="${attributeHeight / 2}" />`,
        `<text x="${attribute.x}" y="${attribute.y}">${escapeXml(attribute.label)}</text>`,
        '</g>'
      ].join('')
  )
  .join('')

const svg = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  `<svg xmlns="http://www.w3.org/2000/svg" width="${model.canvas.width}" height="${model.canvas.height}" viewBox="0 0 ${model.canvas.width} ${model.canvas.height}">`,
  '<rect width="100%" height="100%" fill="#ffffff" />',
  '<style>',
  'text { font-family: "Microsoft YaHei", "Noto Sans CJK SC", sans-serif; fill: #111827; dominant-baseline: middle; text-anchor: middle; }',
  '.attribute-line { stroke: #64748b; stroke-width: 1.35; }',
  '.relation-line { stroke: #1f2937; stroke-width: 1.55; }',
  '.cardinality { font-size: 22px; font-weight: 700; paint-order: stroke; stroke: #ffffff; stroke-width: 6px; }',
  '.entity rect { fill: #ffffff; stroke: #111827; stroke-width: 3; }',
  '.entity text { font-size: 25px; font-weight: 700; }',
  '.attribute ellipse { fill: #ffffff; stroke: #64748b; stroke-width: 2; }',
  '.attribute text { font-size: 19px; }',
  '.relation polygon { fill: #ffffff; stroke: #111827; stroke-width: 2.4; }',
  '.relation text { font-size: 21px; font-weight: 600; }',
  '</style>',
  ...edges,
  entityNodes,
  relationNodes,
  attributeNodes,
  '</svg>',
  ''
].join('\n')

await fs.writeFile(svgPath, svg, 'utf8')

const browser = await playwright.chromium.launch({
  headless: true,
  executablePath
})
try {
  const page = await browser.newPage({
    viewport: { width: model.canvas.width, height: model.canvas.height },
    deviceScaleFactor: 2
  })
  await page.setContent(
    `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#fff}svg{display:block}</style></head><body>${svg}</body></html>`,
    { waitUntil: 'load' }
  )
  await page.screenshot({ path: pngPath })
  await page.close()
} finally {
  await browser.close()
}

console.log(
  `01-global-er: radial Chen model rendered with ${model.entities.length} entities, ${model.relationships.length} relationships and ${model.attributes.length} attributes`
)
