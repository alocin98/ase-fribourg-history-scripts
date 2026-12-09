import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import '../../i18n'
import TranscriptionLine from './TranscriptionLine'

const line = {
  index: 1,
  text: 'John visited London.',
  bbox: null,
  confidence: 0.9,
  words: [],
}
const london = {
  text: 'London',
  label: 'location' as const,
  start: 13,
  end: 19,
  score: 0.93,
}

describe('TranscriptionLine entities', () => {
  it('opens an entity only on click, never on hover', () => {
    const inspect = vi.fn()
    const openLine = vi.fn()
    const { container } = render(
      <TranscriptionLine
        line={line}
        active={false}
        reveal={false}
        onHover={() => {}}
        onOpen={openLine}
        onEntityInspect={inspect}
        entities={[london]}
      />,
    )
    const entity = container.querySelector('mark')
    expect(entity).not.toBeNull()

    fireEvent.mouseEnter(entity!)
    expect(inspect).not.toHaveBeenCalled()

    fireEvent.click(entity!)
    expect(inspect).toHaveBeenCalledOnce()
    expect(inspect).toHaveBeenCalledWith(london)
    expect(openLine).not.toHaveBeenCalled()
  })
})
