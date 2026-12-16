import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

type Props = {
  description: string
}

// Clamps long descriptions to two lines with an expand/collapse toggle when text overflows.
export default function DocumentDescription({ description }: Props) {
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
      const doesOverflow = probe.offsetHeight > lineHeight * 2 + 1
      probe.remove()
      setOverflows(doesOverflow)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [description, open])

  return (
    <div className="relative mt-2 min-w-0">
      <p
        ref={descriptionRef}
        className={`mb-0 max-w-full font-sans text-[0.98rem] leading-7 break-words whitespace-pre-wrap text-[#6b5a45] ${open ? '' : 'line-clamp-2'} ${!open && overflows ? 'pr-7' : ''}`}
      >
        {description}
      </p>
      {overflows && (
        <button
          type="button"
          className={`grid size-6 cursor-pointer place-items-center rounded-full bg-[#f4ede0] text-[#2a1d10] ${open ? 'mt-1' : 'absolute right-0 bottom-0'}`}
          aria-expanded={open}
          aria-label={t(open ? 'documents.collapseDescription' : 'documents.expandDescription')}
          onClick={() => setOpen((value) => !value)}
        >
          <svg
            className={`size-4 ${open ? 'rotate-180' : ''}`}
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.25"
            aria-hidden="true"
          >
            <path d="M5 7.5 L10 12.5 L15 7.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
    </div>
  )
}
