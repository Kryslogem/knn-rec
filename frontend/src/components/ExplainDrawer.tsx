import { X } from '@phosphor-icons/react'
import { useEffect } from 'react'
import type { RecItem } from '../api/types'
import { SourceBadge } from './ui'

const sign = (x: number) => `${x >= 0 ? '+' : '-'}${Math.abs(x).toFixed(2)}`

/** Explains one recommendation: source, neighbours actually used, and the score breakdown mu + b_user + b_item + neighbour term. */
export function ExplainDrawer({ item, onClose }: { item: RecItem; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const b = item.breakdown
  const parts = b
    ? [
        { key: 'Average', label: 'Global average rating', v: b.mu, base: true },
        { key: 'You', label: 'How generously you rate', v: b.b_user },
        { key: 'Film', label: 'How well this film is rated overall', v: b.b_item },
        { key: 'Similar viewers', label: `Adjustment from ${item.n_neighbors} similar viewers`, v: b.neighbor_term },
      ]
    : []
  const maxSim = Math.max(...item.neighbors.map((n) => n.similarity), 1e-9)
  const maxAbs = Math.max(...parts.map((p) => Math.abs(p.v)), 1)

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/40" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Why ${item.movie.title} was recommended`}
        className="h-full w-full max-w-md overflow-y-auto border-l border-line bg-surface"
        style={{ boxShadow: '-8px 0 32px rgba(0,0,0,0.04)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line p-6">
          <div>
            <p className="text-[13px] text-muted">Why this film</p>
            <h2 className="title-md mt-1">{item.movie.title}</h2>
            <p className="mt-1 text-[13px] text-muted">{item.movie.genres.join(', ')}</p>
          </div>
          <button className="btn btn-sm" onClick={onClose} aria-label="Close">
            <X size={14} weight="bold" aria-hidden /> <kbd>Esc</kbd>
          </button>
        </div>

        <div className="space-y-8 p-6">
          <div className="flex items-end gap-4">
            <span className="numeral text-[4rem]">{item.predicted_rating.toFixed(2)}</span>
            <div className="space-y-1 pb-2">
              <p className="text-[13px] text-muted">Predicted rating, out of 5</p>
              <SourceBadge source={item.source} />
            </div>
          </div>

          {item.source === 'knn' && (
            <p>
              Based on <strong className="font-semibold text-strong">{item.n_neighbors}</strong> viewers with similar taste who have rated this film.
            </p>
          )}
          {item.source === 'baseline' && <p>Only {item.n_neighbors} similar viewers have rated this film, which is too few, so the score uses the baseline alone.</p>}
          {item.source === 'popular' && <p>You have not rated any film the system knows yet, so this is a popular pick. Rate a few films to get personalized results.</p>}

          {b && (
            <section>
              <h3 className="mb-3 text-[15px] font-semibold text-strong">How the score is built</h3>
              <ul className="divide-line card">
                {parts.map((p) => (
                  <li key={p.key} className="px-4 py-3">
                    <div className="flex justify-between gap-3">
                      <span>
                        <span className="font-medium text-strong">{p.key}</span>
                        <span className="text-muted">, {p.label.charAt(0).toLowerCase() + p.label.slice(1)}</span>
                      </span>
                      <span className="num font-medium text-strong">{p.base ? p.v.toFixed(2) : sign(p.v)}</span>
                    </div>
                    <div className="bar mt-2">
                      <span style={{ width: `${Math.min(100, (Math.abs(p.v) / maxAbs) * 100)}%`, background: p.base ? 'var(--color-faint)' : p.v >= 0 ? 'var(--color-primary)' : 'var(--color-red-ink)' }} />
                    </div>
                  </li>
                ))}
              </ul>
              {b.clipped && <p className="mt-2 text-[13px] text-muted">The total falls outside 1 to 5, so it was limited to that range.</p>}
            </section>
          )}

          {item.neighbors.length > 0 && (
            <section>
              <h3 className="mb-3 text-[15px] font-semibold text-strong">Most influential viewers</h3>
              <ul className="divide-line card">
                {item.neighbors.map((n) => (
                  <li key={n.label} className="px-4 py-3" title={`Raw similarity: ${n.similarity}`}>
                    <div className="flex justify-between">
                      <span className="font-medium text-strong">{n.label}</span>
                      <span className="text-muted">
                        rated <span className="num text-strong">{n.rating}/5</span>
                      </span>
                    </div>
                    <p className="num mt-1 text-[13px] text-muted">
                      {Math.round((n.similarity / maxSim) * 100)}% as similar as your closest match, {n.common_items} films in common
                    </p>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[13px] text-muted">Viewers are anonymous.</p>
            </section>
          )}

          <p className="rounded-lg bg-bone p-4 text-[13px] leading-relaxed text-muted">
            A predicted rating estimates the score you might give. It is not the probability that you will like the film, and a film you have not rated is not necessarily one you have not seen.
          </p>
        </div>
      </aside>
    </div>
  )
}
