import { Link } from 'react-router-dom'
import { useRating } from '../api/hooks'
import type { Movie } from '../api/types'
import { RatingInput } from './RatingInput'
import { errText, useToast } from './ui'

export function MovieCard({ movie, children }: { movie: Movie; children?: React.ReactNode }) {
  const { rate, clear } = useRating()
  const toast = useToast()
  const pending = rate.isPending ? rate.variables?.rating : undefined
  // Optimistic: show the rating just clicked at once; it snaps back to the server value on error.
  const value = pending ?? movie.my_rating
  return (
    <article className="card card-lift flex h-full flex-col justify-between p-5">
      <div>
        <Link to={`/movies/${movie.id}`} className="font-semibold leading-snug text-strong underline-offset-4 hover:underline">
          {movie.title}
        </Link>
        <p className="mt-1 text-[13px] text-muted">{movie.genres.join(', ') || 'Unclassified'}</p>
        {movie.avg_rating_train != null && (
          <p className="num mt-3 text-[13px] text-muted">
            Average {movie.avg_rating_train.toFixed(2)} from {movie.n_ratings_train} ratings
          </p>
        )}
        {children}
      </div>
      <div className="mt-5">
        <RatingInput
          size="sm"
          value={value}
          disabled={rate.isPending || clear.isPending}
          onChange={(rating) => rate.mutate({ movieId: movie.id, rating }, { onError: (e) => toast('err', errText(e)) })}
          onClear={() => clear.mutate(movie.id, { onError: (e) => toast('err', errText(e)) })}
        />
      </div>
    </article>
  )
}
