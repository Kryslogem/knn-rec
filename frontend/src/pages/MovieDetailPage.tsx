import { ArrowLeft } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { get } from '../api/client'
import { useRating } from '../api/hooks'
import type { Movie, Prediction } from '../api/types'
import { ExplainDrawer } from '../components/ExplainDrawer'
import { RatingInput } from '../components/RatingInput'
import { Button, Card, ErrorState, Reveal, Skeleton, SourceBadge, errText, useToast } from '../components/ui'

export function MovieDetailPage() {
  const id = Number(useParams().id)
  const [open, setOpen] = useState(false)
  const toast = useToast()
  const { rate, clear } = useRating()
  const movie = useQuery({ queryKey: ['movie', id], queryFn: () => get<Movie>(`/movies/${id}`), enabled: Number.isInteger(id) })
  const pred = useQuery({ queryKey: ['prediction', id], queryFn: () => get<Prediction>(`/movies/${id}/prediction`), enabled: Number.isInteger(id) })

  if (movie.isLoading) return <Skeleton className="h-72" />
  if (movie.error) return <ErrorState error={movie.error} retry={() => movie.refetch()} />
  const m = movie.data!
  const value = rate.isPending ? rate.variables?.rating : m.my_rating
  const item = pred.data?.item

  return (
    <div className="space-y-12">
      <Link to="/movies" className="inline-flex items-center gap-1.5 text-[13.5px] text-muted hover:text-strong">
        <ArrowLeft size={14} weight="bold" aria-hidden /> Back to catalog
      </Link>
      <Reveal>
        <h1 className="title-xl max-w-3xl">{m.title}</h1>
        <p className="mt-4 text-[16px] text-muted">
          {m.genres.join(', ')}
          {m.release_date && ` · Released ${m.release_date}`}
        </p>
      </Reveal>

      <div className="grid gap-4 md:grid-cols-[3fr_2fr]">
        <Reveal className="h-full">
          <Card title="What viewers think" className="h-full">
            {m.avg_rating_train != null ? (
              <p className="flex items-baseline gap-3">
                <span className="numeral text-[3.2rem]">{m.avg_rating_train.toFixed(2)}</span>
                <span className="text-muted">average from {m.n_ratings_train} ratings in the MovieLens training data</span>
              </p>
            ) : (
              <p className="text-muted">This film is not in the training data of the current model.</p>
            )}
            <div className="mt-8">
              <p className="mb-2 text-[13px] text-muted">Your rating</p>
              <RatingInput
                value={value}
                disabled={rate.isPending || clear.isPending}
                onChange={(rating) => rate.mutate({ movieId: id, rating }, { onError: (e) => toast('err', errText(e)) })}
                onClear={() => clear.mutate(id, { onError: (e) => toast('err', errText(e)) })}
              />
            </div>
          </Card>
        </Reveal>

        <Reveal index={1} className="h-full">
          <Card title="Predicted for you" className="h-full">
            {pred.isLoading && <Skeleton className="h-16" />}
            {pred.error && <ErrorState error={pred.error} retry={() => pred.refetch()} />}
            {pred.data && !item && <p className="text-muted">{pred.data.message ?? 'No prediction is available for this film.'}</p>}
            {item && (
              <div>
                <div className="flex items-end gap-3">
                  <span className="numeral text-[3.2rem]">{item.predicted_rating.toFixed(2)}</span>
                  <div className="pb-1.5">
                    <SourceBadge source={item.source} />
                  </div>
                </div>
                <div className="mt-5">
                  <Button variant="ghost" onClick={() => setOpen(true)}>
                    Why this score
                  </Button>
                </div>
                {pred.data!.profile_size === 0 && <p className="mt-4 text-[13px] text-muted">Rate a few films to get a personalized prediction.</p>}
              </div>
            )}
            <p className="mt-6 text-[13px] text-muted">A predicted rating is not the probability that you will like the film.</p>
          </Card>
        </Reveal>
      </div>
      {open && item && <ExplainDrawer item={item} onClose={() => setOpen(false)} />}
    </div>
  )
}
