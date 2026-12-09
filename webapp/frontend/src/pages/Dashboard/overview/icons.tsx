// Line icons used on the document overview page.

const stroke = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: '1.8',
  'aria-hidden': true,
} as const

export function ShareIcon() {
  return (
    <svg {...stroke} width="16" height="16" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="5" r="2.5" />
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="19" r="2.5" />
      <path d="M8.4 13.2l7.2 4.1M15.6 6.7l-7.2 4.1" />
    </svg>
  )
}

export function ExportIcon() {
  return (
    <svg {...stroke} width="16" height="16" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 19V5" />
      <path d="M7 10l5-5 5 5" />
    </svg>
  )
}

export function TrashIcon() {
  return (
    <svg {...stroke} width="15" height="15">
      <path d="M5 7h14" />
      <path d="M9 7V5h6v2" />
      <path d="M8 7l1 12h6l1-12" />
    </svg>
  )
}

export function PencilIcon() {
  return (
    <svg {...stroke} width="14" height="14" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20h4L19 9l-4-4L4 16v4z" />
      <path d="M13.5 6.5l4 4" />
    </svg>
  )
}

export function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      aria-hidden="true"
    >
      <path d="M5 7.5 L10 12.5 L15 7.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
