import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { get } from '../api/client'
import type { DataReport, SplitManifest } from '../api/types'
import { PageTitle } from '../components/Layout'
import { Badge, Card, ErrorState, Reveal, Spinner, Stat } from '../components/ui'
import { useChartColors } from './chartStyle'

const fmt = (n: number) => n.toLocaleString('en-US')

export function DsOverview() {
  const report = useQuery({ queryKey: ['ds-report'], queryFn: () => get<DataReport>('/ds/data/report') })
  const c = useChartColors()
  const split = useQuery({ queryKey: ['ds-split'], queryFn: () => get<SplitManifest>('/ds/data/split') })

  if (report.isLoading) return <Spinner />
  if (report.error) return <ErrorState error={report.error} retry={() => report.refetch()} />
  const r = report.data!
  const s = r.stats
  const dist = Object.entries(s.rating_distribution).map(([k, v]) => ({ rating: `${k}`, count: v }))
  const genres = Object.entries(s.genre_counts).map(([k, v]) => ({ genre: k, count: v })).sort((a, b) => b.count - a.count)
  const sumRow = split.data?.summary as Record<string, unknown> | undefined

  return (
    <div className="space-y-4">
      <PageTitle title="Data and split" subtitle={`${r.source.name}. This report was generated ${r.generated_at.replace('T', ' ').slice(0, 19)} UTC from the downloaded files.`} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ['Viewers', fmt(s.n_users), ''],
          ['Films', fmt(s.n_items_catalog), `${s.items_with_lt_5_ratings} have fewer than 5 ratings`],
          ['Ratings', fmt(s.n_ratings), `Mean ${s.rating_mean}`],
          ['Sparsity', `${(s.sparsity * 100).toFixed(1)}%`, 'of viewer-film pairs are unrated'],
        ].map(([label, value, hint], i) => (
          <Reveal key={label} index={i}>
            <Stat label={label} value={value} hint={hint || undefined} className="h-full" />
          </Reveal>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Reveal className="h-full">
          <Card title="Source and integrity" className="h-full">
            <dl className="space-y-4">
              <div>
                <dt className="text-[13px] text-muted">URL</dt>
                <dd className="break-all">{r.source.url}</dd>
              </div>
              <div>
                <dt className="text-[13px] text-muted">SHA-256 of the download</dt>
                <dd className="meta mt-1 !text-[12.5px] !text-strong break-all">{r.source.zip_sha256}</dd>
                <dd className="mt-2">
                  <Badge tone={r.source.checksum_verified ? 'green' : 'red'}>{r.source.checksum_verified ? 'Matches the configuration' : 'Not verified'}</Badge>
                </dd>
              </div>
              <div>
                <dt className="text-[13px] text-muted">Cleaning</dt>
                <dd>
                  {r.cleaning.duplicate_rows_dropped} duplicate rows dropped, {fmt(r.cleaning.rows_after_cleaning)} rows remain
                </dd>
              </div>
              <div>
                <dt className="text-[13px] text-muted">Collected</dt>
                <dd>{r.stats.timestamp_range_utc.map((t) => t.slice(0, 10)).join(' to ')}</dd>
              </div>
            </dl>
          </Card>
        </Reveal>
        <Reveal index={1} className="h-full">
          <Card title="Quality checks" description={r.ok ? 'All blocking checks passed.' : 'Some blocking checks failed.'} className="h-full">
            <ul className="divide-line">
              {r.checks.map((c) => (
                <li key={c.name} className="flex items-center justify-between gap-3 py-2">
                  <code className="meta !text-[12.5px] !text-ink">{c.name}</code>
                  <Badge tone={c.passed ? 'green' : c.severity === 'error' ? 'red' : 'yellow'}>{c.passed ? 'Pass' : c.severity === 'error' ? 'Fail' : 'Warning'}</Badge>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[13px] text-muted">Warnings do not stop the pipeline, for example duplicate titles that have different movie IDs.</p>
          </Card>
        </Reveal>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Reveal className="h-full">
          <Card title="Rating distribution">
            <div className="h-60">
              <ResponsiveContainer>
                <BarChart data={dist}>
                  <CartesianGrid vertical={false} stroke={c.grid} />
                  <XAxis dataKey="rating" stroke={c.axis} tickLine={false} />
                  <YAxis stroke={c.axis} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={c.tooltip} cursor={{ fill: c.cursor }} />
                  <Bar dataKey="count" name="Ratings" fill={c.accent} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </Reveal>
        <Reveal index={1} className="h-full">
          <Card title="Films per genre">
            <div className="h-60">
              <ResponsiveContainer>
                <BarChart data={genres}>
                  <CartesianGrid vertical={false} stroke={c.grid} />
                  <XAxis dataKey="genre" angle={-45} textAnchor="end" interval={0} height={70} stroke={c.axis} tickLine={false} />
                  <YAxis stroke={c.axis} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={c.tooltip} cursor={{ fill: c.cursor }} />
                  <Bar dataKey="count" name="Films" fill={c.accent} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </Reveal>
      </div>

      <Reveal>
        <Card title="Ratings per viewer and per film" description="Across all 100,000 ratings.">
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>Min</th>
                  <th>25th pct</th>
                  <th>Median</th>
                  <th>Mean</th>
                  <th>75th pct</th>
                  <th>Max</th>
                </tr>
              </thead>
              <tbody>
                {([['Per viewer', s.ratings_per_user], ['Per film', s.ratings_per_item]] as const).map(([name, d]) => (
                  <tr key={name} className="num">
                    <td className="font-medium text-strong">{name}</td>
                    <td>{d.min}</td>
                    <td>{d.p25}</td>
                    <td>{d.median}</td>
                    <td>{d.mean}</td>
                    <td>{d.p75}</td>
                    <td>{d.max}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </Reveal>

      <Reveal>
        <Card title="Train, validation and test split" description="Each viewer's ratings are shuffled and divided, so no rating appears in two sets.">
          {split.isLoading && <Spinner />}
          {split.error && <ErrorState error={split.error} />}
          {split.data && sumRow && (
            <div className="space-y-5">
              <p>
                Strategy <strong className="font-semibold text-strong">{split.data.strategy}</strong>, seed <strong className="font-semibold text-strong">{split.data.seed}</strong>, fractions {Object.entries(split.data.fractions).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(', ')}. Rounding: <code className="meta">{split.data.rounding}</code>.
              </p>
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Set</th>
                      <th>Rows</th>
                      <th>Films not in train</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(split.data.summary.rows).map(([k, v]) => (
                      <tr key={k} className="num">
                        <td className="font-medium capitalize text-strong">{k}</td>
                        <td>{fmt(v)}</td>
                        <td>{k === 'train' ? 'n/a' : `${sumRow[`${k}_items_not_in_train`] ?? 'n/a'} films (${sumRow[`${k}_rows_with_item_not_in_train`] ?? 'n/a'} rows, handled by fallback)`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="meta break-all">split_hash {split.data.split_hash}</p>
            </div>
          )}
        </Card>
      </Reveal>
    </div>
  )
}
