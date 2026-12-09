import type { ReactNode } from 'react'

const buttonClass =
  'inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-line bg-card text-accent-strong hover:border-line-hover'

const tooltipClass =
  'pointer-events-none absolute top-full left-1/2 z-20 mt-1.5 -translate-x-1/2 rounded-md bg-ink px-2 py-1 font-sans text-[0.7rem] font-semibold whitespace-nowrap text-white opacity-0 shadow-[0_4px_12px_rgba(42,29,16,0.2)] transition-opacity duration-75 group-hover:opacity-100 group-focus-within:opacity-100'

// Round icon button with an instant tooltip below it.
// The disabled style is only added to buttons that can be disabled.
export default function TooltipIconButton({
  label,
  onClick,
  disabled,
  busy,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  busy?: boolean
  children: ReactNode
}) {
  return (
    <div className="group relative shrink-0">
      <button
        type="button"
        className={
          disabled === undefined
            ? buttonClass
            : `${buttonClass} disabled:cursor-not-allowed disabled:opacity-60`
        }
        onClick={onClick}
        disabled={disabled}
        aria-busy={busy}
        aria-label={label}
      >
        {children}
      </button>
      <span role="tooltip" className={tooltipClass}>
        {label}
      </span>
    </div>
  )
}
