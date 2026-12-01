import { Star } from '@phosphor-icons/react'
import { useState } from 'react'

/** Rate 1-5 with five stars. Each star is a button, so it works with the keyboard. */
export function RatingInput({
  value,
  onChange,
  onClear,
  disabled = false,
  size = 'md',
}: {
  value: number | null | undefined
  onChange: (rating: number) => void
  onClear?: () => void
  disabled?: boolean
  size?: 'sm' | 'md'
}) {
  const [hover, setHover] = useState<number | null>(null)
  const shown = hover ?? value ?? 0
  const px = size === 'sm' ? 18 : 24
  return (
    <div className="flex items-center gap-3" onMouseLeave={() => setHover(null)}>
      <div className="flex items-center" role="group" aria-label="Rate from 1 to 5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            className="star"
            data-on={n <= shown}
            disabled={disabled}
            aria-label={`Rate ${n} out of 5`}
            aria-pressed={value === n}
            onMouseEnter={() => setHover(n)}
            onFocus={() => setHover(n)}
            onBlur={() => setHover(null)}
            onClick={() => onChange(n)}
          >
            <Star size={px} weight={n <= shown ? 'fill' : 'bold'} aria-hidden />
          </button>
        ))}
      </div>
      {value != null && onClear && (
        <button type="button" disabled={disabled} onClick={onClear} className="text-[12.5px] text-muted underline-offset-4 hover:text-strong hover:underline" aria-label="Clear my rating">
          Clear
        </button>
      )}
    </div>
  )
}
