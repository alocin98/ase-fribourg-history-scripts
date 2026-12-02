import { describe, expect, it } from 'vitest'

import type { BBox, TranscriptionLine } from '../../api/transcription'
import { pageLayout } from './pageLayout'

function line(index: number, text: string, bbox: BBox | null): TranscriptionLine {
  return { index, text, bbox, confidence: null, words: [] }
}

function rowTexts(lines: TranscriptionLine[]) {
  const layout = pageLayout(lines)
  if (!layout) throw new Error('no layout')
  return layout.columns.map((column) =>
    column.rows.map((row) => row.fragments.map((fragment) => fragment.line.text).join(' ')),
  )
}

describe('pageLayout', () => {
  it('is null when no line has a box', () => {
    expect(pageLayout([line(1, 'text only', null)])).toBeNull()
  })

  it('rebuilds a double page from fragments given in a mixed order', () => {
    // Deux pages séparées par une gouttière vers x = 1000, interligne 200 px ;
    // BLLA rend les fragments dans le désordre, d'une page à l'autre.
    const lines = [
      line(1, 'agreable', [400, 100, 900, 220]),
      line(2, 'fine morning', [1400, 110, 1900, 230]),
      line(3, 'I had a very', [100, 105, 380, 225]),
      line(4, 'this morning', [100, 300, 900, 420]),
      line(5, '4th Day', [1100, 100, 1380, 220]),
      line(6, 'made some resolutions', [1100, 310, 1900, 430]),
      line(7, 'a disappointment', [100, 500, 900, 620]),
      line(8, 'go to Meeting', [1100, 500, 1500, 620]),
      line(9, 'which was a', [1520, 510, 1900, 630]),
    ]

    expect(rowTexts(lines)).toEqual([
      ['I had a very agreable', 'this morning', 'a disappointment'],
      ['4th Day fine morning', 'made some resolutions', 'go to Meeting which was a'],
    ])

    const layout = pageLayout(lines)!
    expect(layout.ordered.map((l) => l.index)).toEqual([3, 1, 4, 7, 5, 2, 6, 8, 9])
    expect(layout.rowCount).toBe(6)
    expect(layout.numbers).toMatchObject({ 3: 1, 1: 1, 5: 4, 2: 4, 9: 6 })
    // Les deux pages commencent sur la même rangée de la grille.
    expect(layout.columns.map((column) => column.rows.map((row) => row.slot))).toEqual([
      [0, 1, 2],
      [0, 1, 2],
    ])
  })

  it('tolerates a single box running across the gutter', () => {
    const lines = [
      line(1, 'left one', [0, 0, 900, 100]),
      line(2, 'left two', [0, 200, 900, 300]),
      line(3, 'left three', [0, 400, 900, 500]),
      line(4, 'right one', [1100, 0, 2000, 100]),
      line(5, 'right two', [1100, 200, 2000, 300]),
      line(6, 'right three', [1100, 400, 2000, 500]),
      line(7, 'spills over', [100, 600, 1200, 700]),
    ]
    expect(rowTexts(lines)).toEqual([
      ['left one', 'left two', 'left three', 'spills over'],
      ['right one', 'right two', 'right three'],
    ])
  })

  it('keeps a single column when lines span the whole width', () => {
    const lines = [
      line(1, 'one', [0, 0, 1000, 100]),
      line(2, 'two', [0, 200, 600, 300]),
      line(3, 'three', [0, 400, 1000, 500]),
    ]
    expect(rowTexts(lines)).toEqual([['one', 'two', 'three']])
  })

  it('keeps large vertical gaps as blank rows, up to a limit', () => {
    const lines = [
      line(1, 'Dear Sir', [0, 0, 400, 100]),
      line(2, 'first', [0, 600, 1000, 700]),
      line(3, 'second', [0, 800, 1000, 900]),
      line(4, 'third', [0, 1000, 1000, 1100]),
      line(5, 'signature', [0, 4000, 400, 4100]),
    ]
    const layout = pageLayout(lines)!
    expect(layout.columns[0].rows.map((row) => row.slot)).toEqual([0, 3, 4, 5, 9])
    expect(layout.slots).toBe(10)
  })

  it('keeps tightly spaced lines apart even when their padded boxes overlap', () => {
    // Petite image : cadres de 60 px (marge comprise) pour un interligne de 33 px.
    const lines = [0, 1, 2, 3, 4].map((i) =>
      line(i + 1, `line ${i + 1}`, [0, i * 33, 500, i * 33 + 60]),
    )
    expect(rowTexts(lines)).toEqual([['line 1', 'line 2', 'line 3', 'line 4', 'line 5']])
  })

  it('puts margin notes in front of the line at the same height', () => {
    // Dix lignes de texte, et deux dates en marge à la hauteur des lignes 3 et 9.
    const lines = Array.from({ length: 10 }, (_, i) =>
      line(i + 1, `text ${i + 1}`, [200, i * 100, 1000, i * 100 + 80]),
    )
    lines.push(line(11, '10/24', [0, 205, 80, 275]))
    lines.push(line(12, '10/27', [0, 805, 80, 875]))
    lines.push(line(13, '10/28', [0, 905, 80, 975]))

    const layout = pageLayout(lines)!
    expect(layout.columns.map((column) => column.rows.map((row) => row.slot))).toEqual([
      [2, 8, 9],
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    ])
  })

  it('places fragments by their horizontal position in the column', () => {
    const lines = [
      line(1, 'indented', [250, 0, 1000, 100]),
      line(2, 'full', [0, 200, 1000, 300]),
      line(3, 'a', [0, 400, 200, 500]),
      line(4, 'far', [700, 400, 1000, 500]),
    ]
    const rows = pageLayout(lines)!.columns[0].rows
    expect(rows.map((row) => row.indent)).toEqual([0.25, 0, 0])
    expect(rows[2].fragments.map((fragment) => fragment.gap)).toEqual([0, 0.3])
  })
})
