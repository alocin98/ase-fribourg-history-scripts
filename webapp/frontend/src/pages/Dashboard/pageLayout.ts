import type { BBox, TranscriptionLine } from '../../api/transcription'

// Mise en page de la transcription d'après la géométrie des lignes sur l'image.
//
// BLLA découpe souvent une ligne manuscrite en plusieurs fragments, et son ordre de
// lecture les mélange (fragments d'une même ligne éloignés, pages d'une double page
// entrecroisées). On reconstruit donc la page : colonnes séparées par une gouttière
// verticale, puis rangées de fragments qui partagent la même bande horizontale,
// placées sur une grille commune pour que les colonnes restent alignées.

export type LayoutFragment = {
  line: TranscriptionLine
  // Espace laissé avant le fragment, en fraction de la largeur de sa colonne
  // (0 pour le premier fragment d'une rangée : son retrait est celui de la rangée).
  gap: number
}

export type LayoutRow = {
  // Numéro de la rangée dans l'ordre de lecture, à partir de 1.
  number: number
  // Rangée de la grille, à partir de 0 ; des rangées vides gardent les blancs de la page.
  slot: number
  // Retrait de la rangée depuis le bord gauche de sa colonne, en fraction de sa largeur.
  indent: number
  fragments: LayoutFragment[]
}

export type LayoutColumn = {
  // Largeur relative de la colonne (en pixels de l'image).
  width: number
  rows: LayoutRow[]
}

export type PageLayout = {
  columns: LayoutColumn[]
  // Nombre de rangées de la grille.
  slots: number
  rowCount: number
  // Les lignes dans l'ordre de lecture : colonnes, rangées, puis de gauche à droite.
  ordered: TranscriptionLine[]
  // Numéro de rangée de chaque ligne, par index de ligne.
  numbers: Record<number, number>
}

type Box = { line: TranscriptionLine; x0: number; y0: number; x1: number; y1: number; cy: number }

type Row = { boxes: Box[]; cy: number }

const COVERAGE_BINS = 512
// Une gouttière est une bande où au plus 10 % du maximum de lignes passent
// (au moins une : une ligne mal segmentée qui déborde sur l'autre page est tolérée).
const GUTTER_COVERAGE = 0.1
const MIN_GUTTER_WIDTH = 0.004
const MIN_COLUMN_BOXES = 2
// Deux fragments sont sur la même rangée si leurs centres sont à moins d'une
// demi-interligne. (Le recouvrement des cadres ne suffit pas : le modèle les élargit
// d'une marge fixe, qui sur une petite image dépasse l'interligne.)
const SAME_ROW_DISTANCE = 0.5
// Entre deux centres voisins, un écart de plus d'un quart de hauteur de cadre est un
// passage à la ligne suivante, pas un fragment un peu décalé de la même ligne.
const LINE_JUMP = 0.25
// Une colonne moins large que cette part de la colonne principale (dates en marge)
// se cale rangée par rangée sur elle ; une autre page garde son propre interligne.
const MARGIN_COLUMN = 0.35
const MAX_BLANK_ROWS = 3
const MAX_INDENT = 0.6
const MAX_GAP = 0.3

function boxOf(line: TranscriptionLine, bbox: BBox): Box {
  const [x0, y0, x1, y1] = bbox
  return { line, x0, y0, x1, y1, cy: (y0 + y1) / 2 }
}

// Médiane basse : pour un nombre pair de valeurs, la plus petite des deux du milieu,
// pour qu'un grand blanc ne gonfle pas l'interligne d'une page de peu de rangées.
function lowerMedian(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor((sorted.length - 1) / 2)]
}

// Positions x des gouttières : bandes intérieures que presque aucune ligne ne traverse.
function gutters(boxes: Box[]): number[] {
  let left = Infinity
  let right = -Infinity
  for (const box of boxes) {
    left = Math.min(left, box.x0)
    right = Math.max(right, box.x1)
  }
  const span = right - left
  if (span <= 0) return []

  const binWidth = span / COVERAGE_BINS
  const coverage = new Array<number>(COVERAGE_BINS).fill(0)
  for (const box of boxes) {
    const first = Math.max(0, Math.floor((box.x0 - left) / binWidth))
    const last = Math.min(COVERAGE_BINS - 1, Math.ceil((box.x1 - left) / binWidth) - 1)
    for (let bin = first; bin <= last; bin++) coverage[bin] = coverage[bin] + 1
  }
  const threshold = Math.max(1, Math.floor(Math.max(...coverage) * GUTTER_COVERAGE))

  const cuts: number[] = []
  let start: number | null = null
  for (let bin = 0; bin < COVERAGE_BINS; bin++) {
    const low = coverage[bin] <= threshold
    if (low && start === null) start = bin
    if (!low && start !== null) {
      // Seules les bandes entre deux zones de texte comptent, pas les marges.
      const interior = start > 0
      if (interior && (bin - start) * binWidth >= span * MIN_GUTTER_WIDTH) {
        cuts.push(left + ((start + bin) / 2) * binWidth)
      }
      start = null
    }
  }
  return cuts
}

function splitColumns(boxes: Box[]): Box[][] {
  const cuts = gutters(boxes)
  for (;;) {
    const columns: Box[][] = cuts.map(() => [])
    columns.push([])
    for (const box of boxes) {
      const center = (box.x0 + box.x1) / 2
      let column = 0
      while (column < cuts.length && center > cuts[column]) column = column + 1
      columns[column].push(box)
    }
    // Une « colonne » de moins de deux fragments est rattachée à sa voisine.
    const thin = columns.findIndex((column) => column.length < MIN_COLUMN_BOXES)
    if (thin < 0 || cuts.length === 0) return columns
    cuts.splice(thin < cuts.length ? thin : thin - 1, 1)
  }
}

// Interligne d'une colonne : écart typique entre deux centres de lignes voisines.
function lineSpacing(boxes: Box[]): number {
  const height = lowerMedian(boxes.map((box) => box.y1 - box.y0)) ?? 1
  const centers = boxes.map((box) => box.cy).sort((a, b) => a - b)
  const jumps: number[] = []
  for (let i = 1; i < centers.length; i++) {
    const jump = centers[i] - centers[i - 1]
    if (jump > height * LINE_JUMP) jumps.push(jump)
  }
  return Math.max(1, lowerMedian(jumps) ?? height)
}

function splitRows(boxes: Box[]): Row[] {
  const spacing = lineSpacing(boxes)
  const sorted = [...boxes].sort((a, b) => a.cy - b.cy)
  const rows: Row[] = []
  for (const box of sorted) {
    const row = rows[rows.length - 1]
    if (row && Math.abs(box.cy - row.cy) < spacing * SAME_ROW_DISTANCE) {
      // Le centre de la rangée est la moyenne de ses fragments : il ne glisse pas
      // d'une ligne à la suivante.
      const n = row.boxes.length
      row.cy = (row.cy * n + box.cy) / (n + 1)
      row.boxes.push(box)
      continue
    }
    rows.push({ boxes: [box], cy: box.cy })
  }
  for (const row of rows) row.boxes.sort((a, b) => a.x0 - b.x0 || a.x1 - b.x1)
  return rows
}

// Rangées de la grille de la colonne principale, posées l'une après l'autre ; un grand
// blanc de la page devient au plus MAX_BLANK_ROWS rangées vides.
function sequentialSlots(rows: Row[], spacing: number): number[] {
  const slots: number[] = []
  for (let i = 0; i < rows.length; i++) {
    if (i === 0) {
      slots.push(0)
      continue
    }
    const step = Math.round((rows[i].cy - rows[i - 1].cy) / spacing)
    slots.push(slots[i - 1] + Math.min(MAX_BLANK_ROWS + 1, Math.max(1, step)))
  }
  return slots
}

type Anchor = { cy: number; slot: number }

// Rangée (fractionnaire) de la grille à une hauteur de la page, interpolée entre les
// rangées de la colonne principale ; au-delà, on prolonge avec l'interligne.
function slotAt(cy: number, anchors: Anchor[], spacing: number): number {
  const first = anchors[0]
  const last = anchors[anchors.length - 1]
  if (cy <= first.cy) return first.slot - (first.cy - cy) / spacing
  if (cy >= last.cy) return last.slot + (cy - last.cy) / spacing
  for (let i = 0; i + 1 < anchors.length; i++) {
    const a = anchors[i]
    const b = anchors[i + 1]
    if (cy <= b.cy) return a.slot + ((cy - a.cy) / Math.max(1, b.cy - a.cy)) * (b.slot - a.slot)
  }
  return last.slot
}

// Null si aucune ligne n'a de cadre : il n'y a alors pas de page à reconstruire.
export function pageLayout(lines: TranscriptionLine[]): PageLayout | null {
  const boxes: Box[] = []
  const unplaced: TranscriptionLine[] = []
  for (const line of lines) {
    if (line.bbox === null) unplaced.push(line)
    else boxes.push(boxOf(line, line.bbox))
  }
  if (boxes.length === 0) return null

  const columns = splitColumns(boxes)
    .filter((column) => column.length > 0)
    .map((column) => {
      let left = Infinity
      let right = -Infinity
      for (const box of column) {
        left = Math.min(left, box.x0)
        right = Math.max(right, box.x1)
      }
      return { left, width: Math.max(1, right - left), rows: splitRows(column) }
    })

  // Interligne de la page : écart médian entre deux rangées voisines d'une colonne.
  const steps: number[] = []
  for (const column of columns) {
    for (let i = 1; i < column.rows.length; i++) {
      steps.push(column.rows[i].cy - column.rows[i - 1].cy)
    }
  }
  const spacing = Math.max(1, lowerMedian(steps) ?? lineSpacing(boxes))

  // La colonne la plus fournie donne le rythme : ses rangées se suivent, et celles des
  // autres colonnes (dates en marge, autre page) se calent sur la même hauteur qu'elle.
  let main = columns[0]
  for (const column of columns) if (column.rows.length > main.rows.length) main = column
  const mainSlots = sequentialSlots(main.rows, spacing)
  const anchors = main.rows.map((row, i) => ({ cy: row.cy, slot: mainSlots[i] }))
  const columnSlots = columns.map((column) => {
    if (column === main) return mainSlots
    if (column.width >= main.width * MARGIN_COLUMN) {
      // Autre page : son propre rythme, à partir de la hauteur de sa première rangée.
      const start = Math.round(slotAt(column.rows[0].cy, anchors, spacing))
      return sequentialSlots(column.rows, spacing).map((slot) => slot + start)
    }
    // Colonne en marge : chaque rangée en face de la ligne de même hauteur (les blancs
    // sont déjà resserrés dans la colonne principale).
    const slots: number[] = []
    for (let i = 0; i < column.rows.length; i++) {
      const slot = Math.round(slotAt(column.rows[i].cy, anchors, spacing))
      slots.push(i > 0 ? Math.max(slots[i - 1] + 1, slot) : slot)
    }
    return slots
  })
  let first = 0
  for (const slots of columnSlots) first = Math.min(first, slots[0])

  const result: LayoutColumn[] = []
  const ordered: TranscriptionLine[] = []
  const numbers: Record<number, number> = {}
  let number = 0
  let slots = 0
  columns.forEach((column, c) => {
    const rows: LayoutRow[] = []
    for (let i = 0; i < column.rows.length; i++) {
      const row = column.rows[i]
      const slot = columnSlots[c][i] - first
      number = number + 1
      const indent = Math.min(MAX_INDENT, (row.boxes[0].x0 - column.left) / column.width)
      const fragments: LayoutFragment[] = []
      let previousEnd: number | null = null
      for (const box of row.boxes) {
        let gap = 0
        if (previousEnd !== null) {
          gap = Math.min(MAX_GAP, Math.max(0, box.x0 - previousEnd) / column.width)
        }
        previousEnd = previousEnd === null ? box.x1 : Math.max(previousEnd, box.x1)
        fragments.push({ line: box.line, gap })
        ordered.push(box.line)
        numbers[box.line.index] = number
      }
      rows.push({ number, slot, indent, fragments })
      slots = Math.max(slots, slot + 1)
    }
    result.push({ width: column.width, rows })
  })

  // Lignes sans cadre (rare) : à la suite de la dernière colonne.
  const last = result[result.length - 1]
  for (const line of unplaced) {
    number = number + 1
    last.rows.push({ number, slot: slots, indent: 0, fragments: [{ line, gap: 0 }] })
    slots = slots + 1
    ordered.push(line)
    numbers[line.index] = number
  }

  return { columns: result, slots, rowCount: number, ordered, numbers }
}
