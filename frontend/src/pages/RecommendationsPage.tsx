import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Info } from '@phosphor-icons/react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { get, qs } from '../api/client'
import type { RecItem, Recommendations } from '../api/types'
import { ExplainDrawer } from '../components/ExplainDrawer'
import { PageTitle } from '../components/Layout'
import { MovieCard } from '../components/MovieCard'
import { Button, EmptyState, ErrorState, Reveal, SkeletonGrid, SourceBadge } from '../components/ui'

export function RecommendationsPage() {
  const [genre, setGenre] = useState('')
  const [n, setN] = useState(9)
  const [explain, setExplain] = useState<RecItem | null>(null)
  const genres = useQuery({ queryKey: ['genres'], queryFn: () => get<{ items: string[] }>('/genres'), staleTime: Infinity })
  const q = useQuery({
    queryKey: ['recs', 'page', genre, n],
    queryFn: () => get<Recommendations>(`/recommendations${qs({ n, genre })}`),
    placeholderData: keepPreviousData,
  })
  const d = q.data

  return (
    <div>
      <PageTitle title="For you" subtitle="Computed live from your own ratings, by comparing you with viewers who share your taste." />
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <select className="field !w-auto" aria-label="Genre" value={genre} onChange={(e) => setGenre(e.target.value)}>
          <option value="">All genres</option>
          {genres.data?.items.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <select className="field !w-auto" aria-label="Number of films" value={n} onChange={(e) => setN(Number(e.target.value))}>
          {[6, 9, 18, 30].map((x) => (
            <option key={x} value={x}>
              {x} films
            </option>
          ))}
        </select>
        {d && (
          <span className="num text-[13px] text-muted">
            Based on {d.profile_size} rated · {d.latency_ms} ms{d.cached ? ' · cached' : ''}
          </span>
        )}
      </div>

      {q.isLoading && <SkeletonGrid n={6} />}
      {q.error && <ErrorState error={q.error} retry={() => q.refetch()} />}

      {d && d.profile_size === 0 && (
        <div className="mb-8 rounded-xl bg-green-soft p-5 text-green-ink">
          You have not rated anything yet, so these are simply popular films.{' '}
          <Link to="/onboarding" className="font-medium underline underline-offset-4">
            Rate a few films
          </Link>{' '}
          to get recommendations built around you.
        </div>
      )}
      {d?.message && d.profile_size > 0 && <p className="mb-6 rounded-xl bg-yellow-soft p-5 text-yellow-ink">{d.message}</p>}
      {d && d.items.length === 0 && <EmptyState title="Nothing to show">Try another genre, or rate a few more films.</EmptyState>}

      {d && d.items.length > 0 && (
        <>
          <p className="mb-6 max-w-3xl text-[13.5px] leading-relaxed text-muted">
            Films with fewer than {d.min_item_ratings} ratings in the training data are left out so the list is not filled with very obscure titles. A predicted rating is not the probability that you will like the film.
          </p>
          <ol className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 transition-opacity ${q.isPlaceholderData ? 'opacity-60' : ''}`}>
            {d.items.map((it, i) => (
              <li key={it.movie.id}>
                <Reveal index={i % 3} className="h-full">
                  <MovieCard movie={it.movie}>
                    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className="num text-[12px] text-faint">{String(i + 1).padStart(2, '0')}</span>
                      <span className="numeral text-[2.2rem]">{it.predicted_rating.toFixed(2)}</span>
                      <SourceBadge source={it.source} />
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="text-[13px] text-muted">{it.source === 'knn' ? `${it.n_neighbors} similar viewers` : ''}</span>
                      <Button variant="ghost" className="btn-sm" onClick={() => setExplain(it)}>
                        <Info size={14} weight="bold" aria-hidden /> Why?
                      </Button>
                    </div>
                  </MovieCard>
                </Reveal>
              </li>
            ))}
          </ol>
        </>
      )}
      {explain && <ExplainDrawer item={explain} onClose={() => setExplain(null)} />}
    </div>
  )
}
