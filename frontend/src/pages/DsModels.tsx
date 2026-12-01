import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { get, send } from '../api/client'
import type { ModelVersion } from '../api/types'
import { PageTitle } from '../components/Layout'
import { Badge, Button, ErrorState, Spinner, errText, useToast } from '../components/ui'

const f4 = (x: number | undefined) => (x === undefined ? 'n/a' : x.toFixed(4))

export function DsModels() {
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['ds-models'], queryFn: () => get<{ items: ModelVersion[] }>('/ds/models') })
  const activate = useMutation({
    mutationFn: (id: number) => send('POST', `/ds/models/${id}/activate`),
    onSuccess: () => {
      toast('ok', 'Activated. The new model serves requests now, with no restart.')
      qc.invalidateQueries({ queryKey: ['ds-models'] })
      qc.invalidateQueries({ queryKey: ['recs'] })
      qc.invalidateQueries({ queryKey: ['admin-status'] })
      qc.invalidateQueries({ queryKey: ['health'] })
    },
    onError: (e) => toast('err', errText(e)),
  })
  if (q.isLoading) return <Spinner />
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />
  const items = q.data!.items
  return (
    <div>
      <PageTitle title="Model versions" subtitle="Every version is immutable: the artifact, its configuration and the data hashes. Exactly one version serves requests at a time." />
      <div className="card overflow-x-auto p-3">
        <table className="table">
          <thead>
            <tr>
              <th>Version</th>
              <th>Configuration</th>
              <th>Validation RMSE</th>
              <th>Validation NDCG@10</th>
              <th>Test metrics</th>
              <th>Created (UTC)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((m) => {
              const thr = m.config.serving.min_item_ratings
              const p = m.config.params
              return (
                <tr key={m.id}>
                  <td>
                    <div className="meta !text-[12.5px] !text-strong break-all">{m.version}</div>
                    {m.is_active && (
                      <div className="mt-1.5">
                        <Badge tone="green">In service</Badge>
                      </div>
                    )}
                  </td>
                  <td className="meta !text-[12.5px]">
                    K {p.k}, min {p.min_k}, shrinkage {p.shrinkage}, reg {p.reg_u}/{p.reg_i}, threshold {thr}
                  </td>
                  <td className="num">{f4(m.metrics_val?.rmse)}</td>
                  <td className="num">{f4(m.metrics_val?.[`ndcg@10_min${thr}`])}</td>
                  <td className="text-[13px] text-muted">{m.has_test_metrics ? 'Official evaluation' : 'None'}</td>
                  <td className="num text-[13px] text-muted">{m.created_at.replace('T', ' ').slice(0, 19)}</td>
                  <td>
                    <Button
                      variant={m.is_active ? 'ghost' : 'primary'}
                      className="btn-sm"
                      disabled={m.is_active || activate.isPending}
                      onClick={() => window.confirm(`Activate ${m.version}? Every user's recommendations will use this model.`) && activate.mutate(m.id)}
                    >
                      {m.is_active ? 'Active' : 'Activate'}
                    </Button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {items.length === 0 && (
          <p className="p-4 text-muted">
            No versions yet. Run <code className="meta">scripts/train.py</code> or start a job on the Training page.
          </p>
        )}
      </div>
    </div>
  )
}
