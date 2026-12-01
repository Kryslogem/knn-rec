import { useQuery } from '@tanstack/react-query'
import { ArrowRight } from '@phosphor-icons/react'
import { Link, Navigate } from 'react-router-dom'
import { get } from '../api/client'
import type { Movie, Recommendations, User } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import { PageTitle } from '../components/Layout'
import { MovieCard } from '../components/MovieCard'
import { Button, ErrorState, Reveal, SkeletonGrid, SourceBadge } from '../components/ui'

const GRID = 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'

export function PopularGrid({ n = 12 }: { n?: number }) {
  // Infinite staleTime: the list must not reshuffle while the user is rating the cards in front of them.
  const q = useQuery({ queryKey: ['popular', n], queryFn: () => get<{ items: Movie[] }>(`/movies/popular?n=${n}`), staleTime: Infinity })
  if (q.isLoading) return <SkeletonGrid n={Math.min(n, 6)} />
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />
  return (
    <div className={GRID}>
      {q.data!.items.map((m, i) => (
        <Reveal key={m.id} index={i % 3} className="h-full">
          <MovieCard movie={m} />
        </Reveal>
      ))}
    </div>
  )
}

export function HomePage() {
  const { user } = useAuth()
  const me = useQuery({ queryKey: ['me'], queryFn: () => get<User>('/auth/me') })
  const hasProfile = (me.data?.n_ratings ?? user?.n_ratings ?? 0) > 0
  const recs = useQuery({
    queryKey: ['recs', 'home'],
    queryFn: () => get<Recommendations>('/recommendations?n=3'),
    enabled: hasProfile,
  })

  if (me.data && me.data.n_ratings === 0) return <Navigate to="/onboarding" replace />

  return (
    <div className="space-y-24">
      <PageTitle title={`Welcome back, ${user?.username}`} subtitle="Rate more films and your recommendations sharpen. They are recomputed every time you change a rating." />

      {hasProfile && (
        <section>
          <Reveal className="mb-6 flex items-end justify-between gap-4">
            <h2 className="title-md">Picked for you</h2>
            <Link to="/recommendations" className="inline-flex items-center gap-1 text-[13.5px] text-strong underline-offset-4 hover:underline">
              See all <ArrowRight size={14} weight="bold" aria-hidden />
            </Link>
          </Reveal>
          {recs.isLoading && <SkeletonGrid n={3} />}
          {recs.error && <ErrorState error={recs.error} retry={() => recs.refetch()} />}
          {recs.data && (
            <div className={GRID}>
              {recs.data.items.map((it, i) => (
                <Reveal key={it.movie.id} index={i} className="h-full">
                  <MovieCard movie={it.movie}>
                    <div className="mt-4 flex items-center gap-3">
                      <span className="numeral text-[2rem]">{it.predicted_rating.toFixed(2)}</span>
                      <span className="text-[13px] text-muted">predicted</span>
                      <SourceBadge source={it.source} />
                    </div>
                  </MovieCard>
                </Reveal>
              ))}
            </div>
          )}
        </section>
      )}

      <section>
        <Reveal className="mb-6">
          <h2 className="title-md">Popular films</h2>
          <p className="mt-2 text-muted">The most consistently well-rated titles in the MovieLens data.</p>
        </Reveal>
        <PopularGrid n={6} />
        {!hasProfile && (
          <div className="mt-8">
            <Link to="/onboarding">
              <Button>Start rating</Button>
            </Link>
          </div>
        )}
      </section>
    </div>
  )
}
