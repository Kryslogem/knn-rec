import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { get } from '../api/client'
import type { CompareRow, Comparison, ErrorAnalysis, GroupRow, TuningRow } from '../api/types'
import { PageTitle } from '../components/Layout'
import { Card, ErrorState, Reveal, Spinner } from '../components/ui'
import { useChartColors } from './chartStyle'

const f4 = (x: unknown) => (typeof x === 'number' ? x.toFixed(4) : 'n/a')

// Keyed by the stable model id so labels stay English even for results generated before the UI was translated.
const MODEL_LABEL: Record<string, string> = {
  popular: 'Popular films',
  bias_only: 'Bias only',
  knn_basic: 'KNNBasic (plain Pearson)',
  knn_baseline_no_shrinkage: 'KNNBaseline, no shrinkage',
  knn_baseline: 'KNNBaseline (full)',
}
const labelOf = (r: CompareRow) => MODEL_LABEL[r.model] ?? r.label

function CompareTable({ rows, thr }: { rows: CompareRow[]; thr: number }) {
  const cols: { key: string; label: string; best: 'min' | 'max' }[] = [
    { key: 'rmse', label: 'RMSE', best: 'min' },
    { key: 'mae', label: 'MAE', best: 'min' },
    { key: `precision@10_min${thr}`, label: 'Precision@10', best: 'max' },
    { key: `recall@10_min${thr}`, label: 'Recall@10', best: 'max' },
    { key: `ndcg@10_min${thr}`, label: 'NDCG@10', best: 'max' },
    { key: 'ndcg@10', label: 'NDCG@10, unfiltered', best: 'max' },
    { key: `catalog_coverage_min${thr}`, label: 'Catalog share', best: 'max' },
    { key: 'prediction_coverage_knn', label: 'KNN coverage', best: 'max' },
  ]
  const best = (key: string, mode: 'min' | 'max') => {
    const v = rows.map((r) => r[key] as number)
    return mode === 'min' ? Math.min(...v) : Math.max(...v)
  }
  return (
    <div>
      <div className="-mx-3 overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Model</th>
              {cols.map((c) => (
                <th key={c.key}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.model} className="num">
                <td className="font-medium text-strong">{labelOf(r)}</td>
                {cols.map((c) => {
                  const v = r[c.key] as number
                  const isBest = v === best(c.key, c.best)
                  return (
                    <td key={c.key} className={isBest ? 'font-semibold text-strong' : 'text-muted'}>
                      <span className={isBest ? 'rounded bg-blue-soft px-2 py-0.5 text-blue-ink' : ''}>{f4(v)}</span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 max-w-3xl text-[13px] leading-relaxed text-muted">
        Blue marks the best value in each column. Ranking columns count only films with at least {thr} training ratings, unless noted. RMSE and MAE cover every held-out pair, including pairs that had to fall back. Ranking metrics cover viewers with at least one relevant film, meaning one they rated 4 or more.
      </p>
    </div>
  )
}

function GroupChart({ title, rows }: { title: string; rows: GroupRow[] }) {
  const c = useChartColors()
  return (
    <Card title={title}>
      <div className="h-56">
        <ResponsiveContainer>
          <BarChart data={rows}>
            <CartesianGrid vertical={false} stroke={c.grid} />
            <XAxis dataKey="group" interval={0} tick={{ fontSize: 10.5 }} stroke={c.axis} tickLine={false} />
            <YAxis domain={[0.6, 'auto']} stroke={c.axis} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={c.tooltip} cursor={{ fill: c.cursor }} formatter={(v) => (typeof v === 'number' ? v.toFixed(3) : v)} />
            <Legend iconType="circle" iconSize={8} />
            <Bar dataKey="rmse_knn_baseline" name="KNNBaseline" fill={c.accent} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="rmse_bias_only" name="Bias only" fill={c.muted} radius={[3, 3, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

export function DsEvaluation() {
  const [split, setSplit] = useState<'test' | 'validation'>('test')
  const c = useChartColors()
  const cmp = useQuery({ queryKey: ['ds-cmp'], queryFn: () => get<Comparison>('/ds/evaluation/comparison') })
  const tune = useQuery({ queryKey: ['ds-tune'], queryFn: () => get<{ items: TuningRow[] }>('/ds/evaluation/tuning') })
  const err = useQuery({ queryKey: ['ds-err'], queryFn: () => get<ErrorAnalysis>('/ds/evaluation/errors') })

  const thr = cmp.data?.config.serving.min_item_ratings ?? 0
  const rows = (cmp.data?.rows.filter((r) => r.split === split) ?? []).map((r) => ({ ...r, label: labelOf(r) }))

  // Tuning curves: other hyperparameters held at the best configuration; K and shrinkage vary.
  let curves: Record<string, number | string>[] = []
  let shrinks: number[] = []
  if (tune.data) {
    const t = tune.data.items
    const best = [...t].sort((a, b) => (a.val_rmse ?? 9) - (b.val_rmse ?? 9))[0]
    if (best) {
      const sub = t.filter((r) => r.reg_u === best.reg_u && r.reg_i === best.reg_i && r.min_support === best.min_support && r.min_k === best.min_k)
      shrinks = [...new Set(sub.map((r) => r.shrinkage as number))].sort((a, b) => a - b)
      curves = [...new Set(sub.map((r) => r.k as number))].sort((a, b) => a - b).map((k) => {
        const o: Record<string, number | string> = { k }
        for (const s of shrinks) o[`s${s}`] = sub.find((r) => r.k === k && r.shrinkage === s)?.val_rmse ?? NaN
        return o
      })
    }
  }

  return (
    <div className="space-y-4">
      <PageTitle title="Evaluation" subtitle="Five models compared on the same split, the same candidate films and the same fallback rules." />

      <Reveal>
        <Card title="Comparison">
          <div className="segmented mb-5" role="tablist">
            {(['test', 'validation'] as const).map((s) => (
              <button key={s} role="tab" aria-selected={split === s} onClick={() => setSplit(s)}>
                {s === 'test' ? 'Test, final' : 'Validation, used for tuning'}
              </button>
            ))}
          </div>
          {cmp.isLoading && <Spinner />}
          {cmp.error && <ErrorState error={cmp.error} retry={() => cmp.refetch()} />}
          {cmp.data && <CompareTable rows={rows} thr={thr} />}
        </Card>
      </Reveal>

      {cmp.data && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Reveal className="h-full">
            <Card title={`RMSE on ${split}`} description="Lower is better.">
              <div className="h-60">
                <ResponsiveContainer>
                  <BarChart data={rows} layout="vertical" margin={{ left: 100 }}>
                    <CartesianGrid horizontal={false} stroke={c.grid} />
                    <XAxis type="number" domain={[0.8, 1.1]} ticks={[0.8, 0.9, 1.0, 1.1]} stroke={c.axis} tickLine={false} />
                    <YAxis type="category" dataKey="label" width={190} stroke={c.axis} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={c.tooltip} cursor={{ fill: c.cursor }} formatter={(v) => (typeof v === 'number' ? v.toFixed(4) : v)} />
                    <Bar dataKey="rmse" fill={c.ink} radius={[0, 3, 3, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </Reveal>
          <Reveal index={1} className="h-full">
            <Card title={`NDCG@10 on ${split}`} description={`Higher is better. Films with at least ${thr} training ratings.`}>
              <div className="h-60">
                <ResponsiveContainer>
                  <BarChart data={rows} layout="vertical" margin={{ left: 100 }}>
                    <CartesianGrid horizontal={false} stroke={c.grid} />
                    <XAxis type="number" stroke={c.axis} tickLine={false} />
                    <YAxis type="category" dataKey="label" width={190} stroke={c.axis} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={c.tooltip} cursor={{ fill: c.cursor }} formatter={(v) => (typeof v === 'number' ? v.toFixed(4) : v)} />
                    <Bar dataKey={`ndcg@10_min${thr}`} fill={c.accent} radius={[0, 3, 3, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </Reveal>
        </div>
      )}

      <Reveal>
        <Card title="Tuning on validation" description="RMSE by number of neighbours (K) and shrinkage. Other settings are held at the best configuration.">
          {tune.isLoading && <Spinner />}
          {tune.error && <ErrorState error={tune.error} retry={() => tune.refetch()} />}
          {curves.length > 0 && (
            <div className="h-64">
              <ResponsiveContainer>
                <LineChart data={curves}>
                  <CartesianGrid vertical={false} stroke={c.grid} />
                  <XAxis dataKey="k" stroke={c.axis} tickLine={false} label={{ value: 'K', position: 'insideBottom', offset: -2 }} />
                  <YAxis domain={['auto', 'auto']} stroke={c.axis} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={c.tooltip} formatter={(v) => (typeof v === 'number' ? v.toFixed(4) : v)} />
                  <Legend iconType="plainline" />
                  {shrinks.map((s, i) => (
                    <Line key={s} type="linear" isAnimationActive={false} connectNulls dataKey={`s${s}`} name={`shrinkage ${s}`} stroke={c.series[i % c.series.length].stroke} strokeDasharray={c.series[i % c.series.length].dash} strokeWidth={1.75} dot={{ r: 2.5, strokeWidth: 0, fill: c.series[i % c.series.length].stroke }} />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="mt-4 max-w-3xl text-[13px] leading-relaxed text-muted">
            The chosen configuration sits on the edge of the grid (the largest shrinkage) and the surface is very flat, so neighbouring configurations differ very little.
          </p>
        </Card>
      </Reveal>

      {err.isLoading && <Spinner />}
      {err.error && <ErrorState error={err.error} retry={() => err.refetch()} />}
      {err.data && (
        <>
          <Reveal className="pt-10">
            <h2 className="title-md">Where the errors are</h2>
            <p className="mt-2 text-muted">Test split, KNNBaseline against the bias-only model.</p>
          </Reveal>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Reveal className="h-full">
              <GroupChart title="By viewer activity" rows={err.data.by_user_activity} />
            </Reveal>
            <Reveal index={1} className="h-full">
              <GroupChart title="By film popularity" rows={err.data.by_item_popularity} />
            </Reveal>
            <Reveal index={2} className="h-full">
              <GroupChart title="By true rating" rows={err.data.by_true_rating} />
            </Reveal>
          </div>
          <Reveal>
            <Card title="By number of neighbours used" description="KNNBaseline predictions grouped by how many similar viewers supported them.">
              <div className="-mx-3 overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Neighbours</th>
                      <th>Pairs</th>
                      <th>RMSE</th>
                      <th>Signed error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {err.data.by_n_neighbors.map((g) => (
                      <tr key={g.group} className="num">
                        <td className="font-medium text-strong">{g.group}</td>
                        <td>{g.n}</td>
                        <td>{f4(g.rmse_knn_baseline)}</td>
                        <td>{f4(g.bias_knn_baseline)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </Reveal>
          <Reveal>
            <Card title="Ten largest misses" description="The held-out ratings the model got most wrong.">
              <div className="-mx-3 overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Film</th>
                      <th>True</th>
                      <th>Predicted</th>
                      <th>Source</th>
                      <th>Neighbours</th>
                      <th>Training ratings</th>
                    </tr>
                  </thead>
                  <tbody>
                    {err.data.worst_10.map((w, i) => (
                      <tr key={i} className="num">
                        <td className="font-medium text-strong">{w.movie}</td>
                        <td>{w.rating}</td>
                        <td>{w.est.toFixed(2)}</td>
                        <td>{w.source}</td>
                        <td>{w.n_neighbors}</td>
                        <td>{w.item_train_n}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </Reveal>
        </>
      )}

      <Reveal className="pt-4">
        <Card title="Limits to keep in mind">
          <ul className="max-w-3xl list-disc space-y-3 pl-5 leading-relaxed">
            <li>MovieLens 100K was collected in 1997 and 1998 and its catalog is old. A random per-viewer split measures how well hidden tastes can be recovered, not how well the future can be predicted.</li>
            <li>Held-out films lean toward heavily rated titles, so the popular-films baseline is very strong on ranking metrics. The small gap between KNNBaseline and popular films has no confidence interval.</li>
            <li>The minimum-ratings threshold was chosen on validation while keeping at least 25% of the catalog as candidates. The test set was evaluated twice, before and after the threshold was added.</li>
            <li>An unrated film is not necessarily disliked, and offline evaluation is no substitute for testing with real people.</li>
          </ul>
        </Card>
      </Reveal>
    </div>
  )
}
