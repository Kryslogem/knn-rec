import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { get, send } from '../api/client'
import type { ModelVersion, TrainConfig, TrainingJob } from '../api/types'
import { PageTitle } from '../components/Layout'
import { Badge, Button, Card, ErrorState, Reveal, Spinner, errText, useToast } from '../components/ui'

type Field = { key: keyof TrainConfig; label: string; min: number; max: number; int: boolean; hint: string }
const FIELDS: Field[] = [
  { key: 'k', label: 'Neighbours (K)', min: 1, max: 200, int: true, hint: 'Use at most this many similar viewers' },
  { key: 'min_k', label: 'Minimum neighbours', min: 1, max: 50, int: true, hint: 'Below this, fall back to the baseline' },
  { key: 'shrinkage', label: 'Shrinkage', min: 0, max: 5000, int: false, hint: 'Damps similarity when few films are shared' },
  { key: 'min_support', label: 'Minimum shared films', min: 1, max: 50, int: true, hint: 'Films two viewers must both have rated' },
  { key: 'reg_u', label: 'User regularization', min: 0, max: 500, int: false, hint: 'ALS penalty on user bias' },
  { key: 'reg_i', label: 'Film regularization', min: 0, max: 500, int: false, hint: 'ALS penalty on film bias' },
  { key: 'n_epochs', label: 'ALS sweeps', min: 1, max: 50, int: true, hint: 'Number of alternating updates' },
  { key: 'min_item_ratings', label: 'Minimum ratings per film', min: 0, max: 1000, int: true, hint: 'A film needs this many training ratings to be ranked' },
]

const STATUS_TONE: Record<TrainingJob['status'], 'gray' | 'blue' | 'green' | 'red'> = { queued: 'gray', running: 'blue', succeeded: 'green', failed: 'red' }
const STATUS_LABEL: Record<TrainingJob['status'], string> = { queued: 'Queued', running: 'Running', succeeded: 'Succeeded', failed: 'Failed' }

export function DsTrain() {
  const qc = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState<Record<string, string>>({})
  const [selected, setSelected] = useState<number | null>(null)

  const models = useQuery({ queryKey: ['ds-models'], queryFn: () => get<{ items: ModelVersion[] }>('/ds/models') })
  const active = models.data?.items.find((m) => m.is_active)
  const defaults: Record<string, number> | null = active ? { ...(active.config.params as Record<string, number>), ...active.config.serving } : null

  const jobs = useQuery({
    queryKey: ['ds-jobs'],
    queryFn: () => get<{ items: TrainingJob[] }>('/ds/training-jobs'),
    refetchInterval: (q) => (q.state.data?.items.some((j) => j.status === 'running' || j.status === 'queued') ? 2500 : false),
  })
  const detail = useQuery({
    queryKey: ['ds-job', selected],
    queryFn: () => get<TrainingJob>(`/ds/training-jobs/${selected}`),
    enabled: selected !== null,
    refetchInterval: (q) => (q.state.data && (q.state.data.status === 'running' || q.state.data.status === 'queued') ? 2000 : false),
  })

  const errors: Record<string, string> = {}
  for (const f of FIELDS) {
    const raw = form[f.key]
    if (raw === undefined || raw === '') continue
    const v = Number(raw)
    if (!Number.isFinite(v)) errors[f.key] = 'Must be a number'
    else if (f.int && !Number.isInteger(v)) errors[f.key] = 'Must be a whole number'
    else if (v < f.min || v > f.max) errors[f.key] = `Must be between ${f.min} and ${f.max}`
  }

  const start = useMutation({
    mutationFn: (body: Record<string, number>) => send<{ id: number }>('POST', '/ds/training-jobs', body),
    onSuccess: (r) => {
      toast('ok', `Job ${r.id} started`)
      setSelected(r.id)
      qc.invalidateQueries({ queryKey: ['ds-jobs'] })
    },
    onError: (e) => toast('err', errText(e)),
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (Object.keys(errors).length) return
    const body: Record<string, number> = {}
    for (const f of FIELDS) if (form[f.key] !== undefined && form[f.key] !== '') body[f.key] = Number(form[f.key])
    start.mutate(body)
  }
  const busy = jobs.data?.items.some((j) => j.status === 'running' || j.status === 'queued') ?? false

  return (
    <div className="space-y-4">
      <PageTitle title="Training" subtitle="Fit KNNBaseline on the train split, check it on validation, and save the result as a new model version. A new version is not served until you activate it." />
      <Reveal>
        <Card title="Hyperparameters" description="Leave a field empty to keep the value of the model in service.">
          <form onSubmit={submit} className="grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2 lg:grid-cols-4" noValidate>
            {FIELDS.map((f) => (
              <label key={f.key} className="block">
                <span className="text-[13px] font-medium text-strong">{f.label}</span>
                <input
                  className="field mt-1.5"
                  inputMode="decimal"
                  value={form[f.key] ?? ''}
                  placeholder={defaults?.[f.key] !== undefined ? `Current: ${defaults[f.key]}` : 'Default'}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                  aria-invalid={!!errors[f.key]}
                />
                <span className={`mt-1.5 block text-[12.5px] ${errors[f.key] ? 'text-red-ink' : 'text-muted'}`}>{errors[f.key] ?? f.hint}</span>
              </label>
            ))}
            <div className="flex items-end sm:col-span-2 lg:col-span-4">
              <Button type="submit" disabled={start.isPending || busy || Object.keys(errors).length > 0}>
                {busy ? 'A job is running…' : 'Start training'}
              </Button>
            </div>
          </form>
          <p className="mt-5 text-[13px] text-muted">
            Web jobs never attach test metrics. Only <code className="meta">scripts/evaluate.py</code> runs the test set, once per frozen configuration.
          </p>
        </Card>
      </Reveal>

      <Reveal>
        <Card title="Recent jobs">
          {jobs.isLoading && <Spinner />}
          {jobs.error && <ErrorState error={jobs.error} retry={() => jobs.refetch()} />}
          {jobs.data && jobs.data.items.length === 0 && <p className="text-muted">No jobs yet.</p>}
          {jobs.data && jobs.data.items.length > 0 && (
            <div className="-mx-3 overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Job</th>
                    <th>Status</th>
                    <th>Configuration</th>
                    <th>Started (UTC)</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {jobs.data.items.map((j) => (
                    <tr key={j.id} className={selected === j.id ? 'bg-bone' : ''}>
                      <td className="num font-medium text-strong">{j.id}</td>
                      <td>
                        <Badge tone={STATUS_TONE[j.status]}>{STATUS_LABEL[j.status]}</Badge>
                      </td>
                      <td className="meta !text-[12.5px]">
                        K {j.config.knn.k}, min {j.config.knn.min_k}, shrinkage {j.config.similarity.shrinkage}, reg {j.config.baseline.reg_u}/{j.config.baseline.reg_i}, threshold {j.config.serving.min_item_ratings}
                      </td>
                      <td className="num text-[13px] text-muted">{j.started_at.replace('T', ' ').slice(0, 19)}</td>
                      <td>
                        <Button variant="ghost" className="btn-sm" onClick={() => setSelected(j.id)}>
                          View log
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {selected !== null && (
            <div className="mt-6">
              <p className="mb-2 text-[13px] font-medium text-strong">Log for job {selected}</p>
              <pre className="max-h-64 overflow-auto rounded-lg bg-bone p-4 font-mono text-[12.5px] leading-relaxed text-ink" aria-label="Training log">
                {detail.data?.log || (detail.isLoading ? 'Loading…' : '(no log yet)')}
              </pre>
              {detail.data?.status === 'succeeded' && <p className="mt-3 text-green-ink">Done. Open Model versions to activate it.</p>}
            </div>
          )}
        </Card>
      </Reveal>
    </div>
  )
}
