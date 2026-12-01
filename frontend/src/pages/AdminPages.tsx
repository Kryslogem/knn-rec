import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { get, qs, send } from '../api/client'
import type { AdminMovie, AdminStatus, AdminUser, Page, Recommendations, Role } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import { PageTitle } from '../components/Layout'
import { Badge, Button, Card, EmptyState, ErrorState, Pagination, Reveal, Skeleton, SourceBadge, Spinner, Stat, errText, useDebounce, useToast } from '../components/ui'

const pct = (x: number | null) => (x == null ? 'n/a' : `${(x * 100).toFixed(1)}%`)
const ms = (x: number | null) => (x == null ? 'n/a' : `${x} ms`)

function MovieLensDemo() {
  const [id, setId] = useState('')
  const [target, setTarget] = useState<number | null>(null)
  const idNum = Number(id)
  const valid = Number.isInteger(idNum) && idNum >= 1
  const q = useQuery({
    queryKey: ['admin-ml', target],
    queryFn: () => get<Recommendations>(`/admin/recommendations/movielens/${target}?n=10`),
    enabled: target !== null,
  })
  return (
    <Card title="Try a MovieLens profile" description="Recommendations for one of the real viewers in the training data. That viewer is excluded from their own neighbours.">
      <form
        className="flex flex-wrap items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) setTarget(idNum)
        }}
      >
        <input className="field !w-40" placeholder="Viewer ID" aria-label="MovieLens user ID" inputMode="numeric" value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, ''))} />
        <Button type="submit" disabled={!valid}>
          Show recommendations
        </Button>
        {id && !valid && <span className="text-[13px] text-red-ink">Enter a whole-number viewer ID</span>}
      </form>
      {q.isLoading && <Spinner />}
      {q.error && <ErrorState error={q.error} />}
      {q.data && (
        <>
          <p className="mt-6 text-[13px] text-muted">
            Viewer {q.data.ml_user_id} rated {q.data.profile_size} films in the training split.
          </p>
          <ol className="divide-line mt-2">
            {q.data.items.map((it, i) => (
              <li key={it.movie.id} className="flex items-center gap-4 py-2.5">
                <span className="num w-6 text-[13px] text-faint">{String(i + 1).padStart(2, '0')}</span>
                <span className="flex-1">{it.movie.title}</span>
                <span className="num font-medium text-strong">{it.predicted_rating.toFixed(2)}</span>
                <SourceBadge source={it.source} />
              </li>
            ))}
          </ol>
        </>
      )}
    </Card>
  )
}

export function AdminOverview() {
  const q = useQuery({ queryKey: ['admin-status'], queryFn: () => get<AdminStatus>('/admin/status'), refetchInterval: 10000 })
  if (q.isLoading) return <Spinner />
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />
  const s = q.data!
  return (
    <div className="space-y-4">
      <PageTitle title="System overview" subtitle="A live look at accounts, the model in service and recommendation speed. Refreshes every 10 seconds." />

      {/* Bento: asymmetric 6-column grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
        <Reveal className="md:col-span-2">
          <Stat label="Accounts" value={s.users.app} hint={`plus ${s.users.movielens} MovieLens profiles`} className="h-full" />
        </Reveal>
        <Reveal index={1} className="md:col-span-2">
          <Stat label="Films" value={s.movies.total} hint={`${s.movies.hidden} hidden`} className="h-full" />
        </Reveal>
        <Reveal index={2} className="md:col-span-2">
          <Stat label="Ratings from the web" value={s.ratings.app} hint={`${s.ratings.movielens.toLocaleString('en-US')} from MovieLens (train)`} className="h-full" />
        </Reveal>

        <Reveal className="md:col-span-4">
          <Card title="Model in service" className="h-full">
            {s.model.loaded ? (
              <dl className="grid grid-cols-1 gap-6 sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <dt className="text-[13px] text-muted">Version</dt>
                  <dd className="meta mt-1 !text-[13px] !text-strong break-all">{s.model.version}</dd>
                </div>
                <div>
                  <dt className="text-[13px] text-muted">Loaded at (UTC)</dt>
                  <dd className="num mt-1 text-strong">{s.model.loaded_at?.replace('T', ' ').slice(0, 19)}</dd>
                </div>
                <div>
                  <dt className="text-[13px] text-muted">Minimum ratings per film</dt>
                  <dd className="num mt-1 text-strong">{s.model.min_item_ratings}</dd>
                </div>
              </dl>
            ) : (
              <p className="text-red-ink">No model is active. A data scientist needs to train and activate a version.</p>
            )}
          </Card>
        </Reveal>
        <Reveal index={1} className="md:col-span-2">
          <Stat label="Training" value={s.training_running ? 'Running' : 'Idle'} hint={s.training_running ? 'A job is in progress' : 'No job running'} className="h-full" />
        </Reveal>

        <Reveal className="md:col-span-6">
          <Card title="Recommendation speed" description="Last 500 computed requests. Cache hits are not counted.">
            <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
              {[
                ['Requests', String(s.recommendations.requests), 'since the server started'],
                ['Median latency', ms(s.recommendations.p50_ms), 'p50'],
                ['Slow-case latency', ms(s.recommendations.p95_ms), 'p95, target under 2000 ms'],
                ['Fallback rate', pct(s.recommendations.fallback_rate), 'items not based on KNN'],
              ].map(([label, value, hint]) => (
                <div key={label}>
                  <p className="text-[13px] text-muted">{label}</p>
                  <p className="numeral mt-2 text-[2rem]">{value}</p>
                  <p className="mt-1 text-[12.5px] text-muted">{hint}</p>
                </div>
              ))}
            </div>
          </Card>
        </Reveal>
      </div>

      <div className="pt-4">
        <Reveal>
          <MovieLensDemo />
        </Reveal>
      </div>
    </div>
  )
}

const ROLES: { v: Role; l: string }[] = [
  { v: 'user', l: 'User' },
  { v: 'data_scientist', l: 'Data scientist' },
  { v: 'admin', l: 'Admin' },
]

export function AdminUsers() {
  const { user: me } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const dq = useDebounce(search.trim())
  const q = useQuery({
    queryKey: ['admin-users', dq, page],
    queryFn: () => get<Page<AdminUser>>(`/admin/users${qs({ q: dq, page, page_size: 20 })}`),
    placeholderData: keepPreviousData,
  })
  const patch = useMutation({
    mutationFn: ({ id, body }: { id: number; body: { role?: Role; is_active?: boolean } }) => send('PATCH', `/admin/users/${id}`, body),
    onSuccess: () => {
      toast('ok', 'Account updated')
      qc.invalidateQueries({ queryKey: ['admin-users'] })
    },
    onError: (e) => toast('err', errText(e)),
  })
  return (
    <div>
      <PageTitle title="Accounts" subtitle="Change a role or lock and unlock an account. You cannot change your own account." />
      <input
        className="field mb-6 !w-72"
        placeholder="Search by username"
        aria-label="Search username"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value)
          setPage(1)
        }}
      />
      {q.isLoading && <Skeleton className="h-48" />}
      {q.error && <ErrorState error={q.error} retry={() => q.refetch()} />}
      {q.data && q.data.items.length === 0 && <EmptyState title="No matching accounts" />}
      {q.data && q.data.items.length > 0 && (
        <>
          <div className="card overflow-x-auto p-3">
            <table className="table">
              <thead>
                <tr>
                  <th>Username</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {q.data.items.map((u) => {
                  const self = u.id === me?.id
                  return (
                    <tr key={u.id}>
                      <td className="font-medium text-strong">
                        {u.username} {self && <Badge>You</Badge>}
                      </td>
                      <td>
                        <select className="field !w-auto !py-1" aria-label={`Role of ${u.username}`} disabled={self || patch.isPending} value={u.role} onChange={(e) => patch.mutate({ id: u.id, body: { role: e.target.value as Role } })}>
                          {ROLES.map((r) => (
                            <option key={r.v} value={r.v}>
                              {r.l}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <div className="flex items-center gap-3">
                          <Badge tone={u.is_active ? 'green' : 'red'}>{u.is_active ? 'Active' : 'Locked'}</Badge>
                          <Button variant="ghost" className="btn-sm" disabled={self || patch.isPending} onClick={() => patch.mutate({ id: u.id, body: { is_active: !u.is_active } })}>
                            {u.is_active ? 'Lock' : 'Unlock'}
                          </Button>
                        </div>
                      </td>
                      <td className="num text-[13px] text-muted">{u.created_at.slice(0, 10)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={q.data.page} pageSize={q.data.page_size} total={q.data.total} onChange={setPage} />
        </>
      )}
    </div>
  )
}

export function AdminMovies() {
  const qc = useQueryClient()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [hidden, setHidden] = useState('')
  const [page, setPage] = useState(1)
  const dq = useDebounce(search.trim())
  const q = useQuery({
    queryKey: ['admin-movies', dq, hidden, page],
    queryFn: () => get<Page<AdminMovie>>(`/admin/movies${qs({ q: dq, hidden: hidden || undefined, page, page_size: 20 })}`),
    placeholderData: keepPreviousData,
  })
  const patch = useMutation({
    mutationFn: ({ id, is_hidden }: { id: number; is_hidden: boolean }) => send('PATCH', `/admin/movies/${id}`, { is_hidden }),
    onSuccess: (_, v) => {
      toast('ok', v.is_hidden ? 'Film hidden from the catalog and from recommendations' : 'Film is visible again')
      qc.invalidateQueries({ queryKey: ['admin-movies'] })
      for (const k of ['movies', 'recs', 'popular']) qc.invalidateQueries({ queryKey: [k] })
    },
    onError: (e) => toast('err', errText(e)),
  })
  return (
    <div>
      <PageTitle title="Catalog admin" subtitle="Hide a film from the catalog and from every user's recommendations. You can show it again at any time." />
      <div className="mb-6 flex flex-wrap gap-3">
        <input
          className="field !w-72"
          placeholder="Search by title"
          aria-label="Search by title"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
        />
        <select
          className="field !w-auto"
          aria-label="Filter by status"
          value={hidden}
          onChange={(e) => {
            setHidden(e.target.value)
            setPage(1)
          }}
        >
          <option value="">All films</option>
          <option value="false">Visible</option>
          <option value="true">Hidden</option>
        </select>
      </div>
      {q.isLoading && <Skeleton className="h-48" />}
      {q.error && <ErrorState error={q.error} retry={() => q.refetch()} />}
      {q.data && q.data.items.length === 0 && <EmptyState title="No matching films" />}
      {q.data && q.data.items.length > 0 && (
        <>
          <div className="card overflow-x-auto p-3">
            <table className="table">
              <thead>
                <tr>
                  <th>Film</th>
                  <th>Genres</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {q.data.items.map((m) => (
                  <tr key={m.id}>
                    <td className="font-medium text-strong">{m.title}</td>
                    <td className="text-[13px] text-muted">{m.genres.join(', ')}</td>
                    <td>
                      <div className="flex items-center gap-3">
                        {m.is_hidden ? <Badge tone="red">Hidden</Badge> : <Badge tone="green">Visible</Badge>}
                        <Button variant="ghost" className="btn-sm" disabled={patch.isPending} onClick={() => patch.mutate({ id: m.id, is_hidden: !m.is_hidden })}>
                          {m.is_hidden ? 'Show' : 'Hide'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={q.data.page} pageSize={q.data.page_size} total={q.data.total} onChange={setPage} />
        </>
      )}
    </div>
  )
}
