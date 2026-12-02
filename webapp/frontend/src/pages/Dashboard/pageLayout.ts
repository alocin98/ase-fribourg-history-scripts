import type { BBox, TranscriptionLine } from '../../api/transcription'

// Lay out the transcript using line geometry from the image.
//
// BLLA often splits a handwritten line into several fragments. Its reading order
// can separate fragments of one line and interleave the two pages of a spread.
// Reconstruct the page by splitting columns at vertical gutters,
// grouping fragments into rows by height, and placing them on a shared grid
// so the columns stay aligned.

export type LayoutFragment = {
  line: TranscriptionLine
  // Space before the fragment, as a fraction of the column width.
  // The first fragment in a row uses 0 because the row supplies its indentation.
  gap: number
}

export type LayoutRow = {
  // One-based row number in reading order.
  number: number
  // Zero-based grid row. Empty rows preserve vertical gaps on the page.
  slot: number
  // Row indentation from the left edge of its column, as a fraction of column width.
  indent: number
  fragments: LayoutFragment[]
}

export type LayoutColumn = {
  // Relative column width, measured in image pixels.
  width: number
  rows: LayoutRow[]
}

export type PageLayout = {
  columns: LayoutColumn[]
  // Number of grid rows.
  slots: number
  rowCount: number
  // Lines in reading order by column, then row, then left to right.
  ordered: TranscriptionLine[]
  // Row number for each line, keyed by line index.
  numbers: Record<number, number>
}

type Box = { line: TranscriptionLine; x0: number; y0: number; x1: number; y1: number; cy: number }

type Row = { boxes: Box[]; cy: number }

const COVERAGE_BINS = 512
// A gutter is crossed by at most 10% of the maximum line count, with a minimum
// allowance of one line for a segmentation error that spills onto the other page.
const GUTTER_COVERAGE = 0.1
const MIN_GUTTER_WIDTH = 0.004
const MIN_COLUMN_BOXES = 2
// Two fragments share a row if their centers are less than half a line apart.
// Box overlap alone is insufficient because the model adds fixed padding
// that can exceed the line spacing on a small image.
const SAME_ROW_DISTANCE = 0.5
// A gap greater than a quarter of a box height between neighboring centers
// starts a new row instead of grouping slightly offset fragments together.
const LINE_JUMP = 0.25
// A column narrower than this fraction of the main column (such as marginal dates)
// aligns row by row with it. A separate page keeps its own line spacing.
const MARGIN_COLUMN = 0.35
const MAX_BLANK_ROWS = 3
const MAX_INDENT = 0.6
const MAX_GAP = 0.3

function boxOf(line: TranscriptionLine, bbox: BBox): Box {
  const [x0, y0, x1, y1] = bbox
  return { line, x0, y0, x1, y1, cy: (y0 + y1) / 2 }
}

// Use the lower median, taking the smaller middle value for an even-sized sample,
// so a large gap on a page with few rows does not inflate the line spacing.
function lowerMedian(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor((sorted.length - 1) / 2)]
}

// Gutter x positions are interior bands crossed by very few lines.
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
      // Count only bands between text regions and skip the outer margins.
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
    // Merge a column with fewer than two fragments into its neighbor.
    const thin = columns.findIndex((column) => column.length < MIN_COLUMN_BOXES)
    if (thin < 0 || cuts.length === 0) return columns
    cuts.splice(thin < cuts.length ? thin : thin - 1, 1)
  }
}

// Column line spacing is the typical gap between adjacent line centers.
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
      // Use the mean fragment center for the row so its center stays stable
      // as fragments are added.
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

// Place the main column's rows in order and represent a large gap
// with at most MAX_BLANK_ROWS empty grid rows.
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

// Map a page height to a fractional grid row by interpolating between
// main-column rows and using the line spacing beyond them.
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

// Return null when no line boxes are available to reconstruct the page.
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

  // Page line spacing is the median gap between neighboring rows in a column.
  const steps: number[] = []
  for (const column of columns) {
    for (let i = 1; i < column.rows.length; i++) {
      steps.push(column.rows[i].cy - column.rows[i - 1].cy)
    }
  }
  const spacing = Math.max(1, lowerMedian(steps) ?? lineSpacing(boxes))

  // Lay out the column with the most rows first, then align the other columns
  // (such as marginal dates or the facing page) by their height on the page.
  let main = columns[0]
  for (const column of columns) if (column.rows.length > main.rows.length) main = column
  const mainSlots = sequentialSlots(main.rows, spacing)
  const anchors = main.rows.map((row, i) => ({ cy: row.cy, slot: mainSlots[i] }))
  const columnSlots = columns.map((column) => {
    if (column === main) return mainSlots
    if (column.width >= main.width * MARGIN_COLUMN) {
      // The facing page uses its own line spacing, starting at the height of its first row.
      const start = Math.round(slotAt(column.rows[0].cy, anchors, spacing))
      return sequentialSlots(column.rows, spacing).map((slot) => slot + start)
    }
    // Align each marginal row with the main-column line at the same height.
    // Gaps in the main column have already been compressed.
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

  // Append lines without boxes (rare) after the last column.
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
