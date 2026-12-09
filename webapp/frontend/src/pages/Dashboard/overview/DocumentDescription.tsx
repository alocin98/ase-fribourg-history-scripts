import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ChevronDownIcon } from './icons'

// Document description clamped to two lines, with a button to expand it when it overflows.
export default function DocumentDescription({ text }: { text: string }) {
  const { t } = useTranslation()
  const descriptionRef = useRef<HTMLParagraphElement>(null)
  const [open, setOpen] = useState(false)
  const [overflows, setOverflows] = useState(false)

  // Measure an unclamped copy to get the full height hidden by line-clamp.
  useLayoutEffect(() => {
    const node = descriptionRef.current
    if (!node || open) return
    const measure = () => {
      const probe = node.cloneNode(true) as HTMLParagraphElement
      probe.classList.remove('line-clamp-2')
      probe.style.position = 'absolute'
      probe.style.visibility = 'hidden'
      probe.style.pointerEvents = 'none'
      probe.style.height = 'auto'
      probe.style.maxHeight = 'none'
      probe.style.overflow = 'visible'
      probe.style.display = 'block'
      probe.style.webkitLineClamp = 'unset'
      probe.style.width = `${node.clientWidth}px`
      node.parentElement?.appendChild(probe)
      const lineHeight = Number.parseFloat(getComputedStyle(node).lineHeight) || 28
      const tooTall = probe.offsetHeight > lineHeight * 2 + 1
      probe.remove()
      setOverflows(tooTall)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [text, open])

  return (
    <div className="relative mt-2 min-w-0">
      <p
        ref={descriptionRef}
        className={`mb-0 max-w-full font-sans text-[0.98rem] leading-7 break-words whitespace-pre-wrap text-ink-subtle ${open ? '' : 'line-clamp-2'} ${!open && overflows ? 'pr-7' : ''}`}
      >
        {text}
      </p>
      {overflows && (
        <button
          type="button"
          className={`grid size-6 cursor-pointer place-items-center rounded-full bg-paper text-ink ${open ? 'mt-1' : 'absolute right-0 bottom-0'}`}
          aria-expanded={open}
          aria-label={t(open ? 'documents.collapseDescription' : 'documents.expandDescription')}
          onClick={() => setOpen((current) => !current)}
        >
          <ChevronDownIcon className={`size-4 ${open ? 'rotate-180' : ''}`} />
        </button>
      )}
    </div>
  )
}
