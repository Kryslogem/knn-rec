import { MagnifyingGlass } from '@phosphor-icons/react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { get, qs } from '../api/client'
import type { Movie, Page } from '../api/types'
import { PageTitle } from '../components/Layout'
import { MovieCard } from '../components/MovieCard'
import { EmptyState, ErrorState, Pagination, Reveal, SkeletonGrid, useDebounce } from '../components/ui'

const SORTS = [
  ['title', 'Title, A to Z'],
  ['popular', 'Most rated'],
  ['year_desc', 'Newest first'],
  ['year_asc', 'Oldest first'],
] as const

export function MoviesPage() {
  const [q, setQ] = useState('')
  const [genre, setGenre] = useState('')
  const [yearFrom, setYearFrom] = useState('')
  const [yearTo, setYearTo] = useState('')
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>('title')
  const [page, setPage] = useState(1)
  const dq = useDebounce(q.trim())
  const genres = useQuery({ queryKey: ['genres'], queryFn: () => get<{ items: string[] }>('/genres'), staleTime: Infinity })

  const yf = yearFrom ? Number(yearFrom) : undefined
  const yt = yearTo ? Number(yearTo) : undefined
  const badYear = [yf, yt].some((y) => y !== undefined && (!Number.isInteger(y) || y < 1800 || y > 2100)) || (yf !== undefined && yt !== undefined && yf > yt)
  const params = { q: dq, genre, year_from: yf, year_to: yt, sort, page, page_size: 18 }
  const list = useQuery({
    queryKey: ['movies', params],
    queryFn: () => get<Page<Movie>>(`/movies${qs(params)}`),
    placeholderData: keepPreviousData,
    enabled: !badYear,
  })
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setPage(1)
  }

  return (
    <div>
      <PageTitle title="Catalog" subtitle="Search by title, narrow by genre or year, and rate straight from the card." />
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[14rem] flex-1">
          <MagnifyingGlass size={16} weight="bold" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input className="field !pl-9" placeholder="Search films" aria-label="Search by title" value={q} onChange={(e) => reset(setQ)(e.target.value)} />
        </div>
        <select className="field !w-auto" aria-label="Genre" value={genre} onChange={(e) => reset(setGenre)(e.target.value)}>
          <option value="">All genres</option>
          {genres.data?.items.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <input className="field !w-28" placeholder="From year" aria-label="From year" inputMode="numeric" value={yearFrom} onChange={(e) => reset(setYearFrom)(e.target.value.replace(/\D/g, ''))} />
        <input className="field !w-28" placeholder="To year" aria-label="To year" inputMode="numeric" value={yearTo} onChange={(e) => reset(setYearTo)(e.target.value.replace(/\D/g, ''))} />
        <select className="field !w-auto" aria-label="Sort order" value={sort} onChange={(e) => reset(setSort)(e.target.value as typeof sort)}>
          {SORTS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </div>
      {badYear && <p className="mb-4 text-[13.5px] text-red-ink">The year range is not valid. Use years from 1800 to 2100, with "from" not later than "to".</p>}
      {list.isLoading && <SkeletonGrid n={9} />}
      {list.error && <ErrorState error={list.error} retry={() => list.refetch()} />}
      {list.data && list.data.items.length === 0 && <EmptyState title="No films match">Try removing a filter or changing the search term.</EmptyState>}
      {list.data && list.data.items.length > 0 && (
        <>
          <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 transition-opacity ${list.isPlaceholderData ? 'opacity-60' : ''}`}>
            {list.data.items.map((m, i) => (
              <Reveal key={m.id} index={i % 3} className="h-full">
                <MovieCard movie={m} />
              </Reveal>
            ))}
          </div>
          <Pagination page={list.data.page} pageSize={list.data.page_size} total={list.data.total} onChange={setPage} />
        </>
      )}
    </div>
  )
}
