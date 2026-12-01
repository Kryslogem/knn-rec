import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { ApiError } from '../api/client'
import type { Source } from '../api/types'

/** Fades a block in as it enters the viewport (IntersectionObserver; CSS gates it behind prefers-reduced-motion). */
export function Reveal({ children, index = 0, className = '' }: { children: ReactNode; index?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true)
          io.disconnect()
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.05 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [seen])
  return (
    <div ref={ref} className={`reveal ${seen ? 'is-visible' : ''} ${className}`} style={{ '--index': Math.min(index, 8) } as CSSProperties}>
      {children}
    </div>
  )
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 py-8 text-muted" role="status">
      <span className="spinner" aria-hidden />
      <span>{label}…</span>
    </div>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />
}

export function SkeletonGrid({ n = 6, cols = 'sm:grid-cols-2 lg:grid-cols-3' }: { n?: number; cols?: string }) {
  return (
    <div className={`grid grid-cols-1 gap-4 ${cols}`} aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <Skeleton key={i} className="h-44" />
      ))}
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card px-8 py-14 text-center">
      <p className="title-md">{title}</p>
      {children && <div className="mx-auto mt-3 max-w-md text-muted">{children}</div>}
    </div>
  )
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const msg = error instanceof Error ? error.message : 'Something went wrong'
  const code = error instanceof ApiError ? error.code : ''
  return (
    <div role="alert" className="rounded-xl border border-red-soft bg-red-soft/60 p-5 text-red-ink">
      <p className="font-medium">{msg}</p>
      {code === 'model_not_loaded' && <p className="mt-1 text-[13.5px]">A data scientist needs to train and activate a model version.</p>}
      {retry && (
        <button onClick={retry} className="btn btn-sm mt-3">
          Try again
        </button>
      )}
    </div>
  )
}

export function Button({ variant = 'primary', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' }) {
  const v = { primary: 'btn btn-primary', ghost: 'btn', danger: 'btn btn-danger' }[variant]
  return <button {...p} className={`${v} ${className}`} />
}

export function Card({ title, description, children, className = '' }: { title?: ReactNode; description?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-6 sm:p-7 ${className}`}>
      {title && (
        <header className="mb-5">
          <h2 className="text-[15px] font-semibold text-strong">{title}</h2>
          {description && <p className="mt-1 text-[13.5px] text-muted">{description}</p>}
        </header>
      )}
      {children}
    </section>
  )
}

export function Stat({ label, value, hint, className = '' }: { label: string; value: ReactNode; hint?: string; className?: string }) {
  return (
    <div className={`card p-6 ${className}`}>
      <p className="text-[13px] text-muted">{label}</p>
      <p className="numeral mt-3 text-[2.6rem]">{value}</p>
      {hint && <p className="mt-2 text-[13px] text-muted">{hint}</p>}
    </div>
  )
}

export function Badge({ tone = 'gray', children, title }: { tone?: 'gray' | 'blue' | 'green' | 'yellow' | 'red'; children: ReactNode; title?: string }) {
  const cls = { gray: 'badge', blue: 'badge badge-blue', green: 'badge badge-green', yellow: 'badge badge-yellow', red: 'badge badge-red' }[tone]
  return (
    <span className={cls} title={title}>
      {children}
    </span>
  )
}

const SOURCE: Record<Source, { label: string; tone: 'blue' | 'yellow' | 'green'; tip: string }> = {
  knn: { label: 'KNN', tone: 'blue', tip: 'Predicted from people with similar taste' },
  baseline: { label: 'Baseline', tone: 'yellow', tip: 'Not enough similar viewers, so this uses mu + user bias + film bias' },
  popular: { label: 'Popular', tone: 'green', tip: 'You have no ratings yet, so this is a popular film' },
}
export function SourceBadge({ source }: { source: Source }) {
  const s = SOURCE[source]
  return (
    <Badge tone={s.tone} title={s.tip}>
      {s.label}
    </Badge>
  )
}

export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (pages <= 1) return null
  return (
    <nav className="mt-10 flex items-center justify-center gap-4" aria-label="Pagination">
      <Button variant="ghost" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Previous
      </Button>
      <span className="num text-[13px] text-muted">
        Page {page} of {pages}, {total} results
      </span>
      <Button variant="ghost" disabled={page >= pages} onClick={() => onChange(page + 1)}>
        Next
      </Button>
    </nav>
  )
}

export function useDebounce<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

// ---- Toast ----
type Toast = { id: number; kind: 'ok' | 'err'; text: string }
const ToastCtx = createContext<(kind: Toast['kind'], text: string) => void>(() => {})
// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random()
    setItems((x) => [...x, { id, kind, text }])
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4500)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-5 right-5 z-50 flex max-w-sm flex-col gap-2" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`rounded-lg border px-4 py-3 text-[13.5px] ${t.kind === 'ok' ? 'border-line bg-surface text-strong' : 'border-red-soft bg-red-soft text-red-ink'}`} style={{ boxShadow: '0 4px 16px rgba(0,0,0,0.04)' }}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export function errText(e: unknown): string {
  return e instanceof Error ? e.message : 'Something went wrong'
}
