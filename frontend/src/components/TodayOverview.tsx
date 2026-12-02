import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useTodayTasks, useVerifyQueue, type LateTask } from '../lib/api'
import { challengeLabel } from '../lib/labels'
import { haptic } from '../lib/telegram'

type State = 'todo' | 'waiting' | 'done'

function stateOf(status: string | null): State {
  if (status === 'approved' || status === 'auto_approved') return 'done'
  if (status === 'pending') return 'waiting'
  return 'todo' // null, missed, rejected — isbot kerak
}

function proofPath(task: LateTask): string {
  const base = task.context.key === 'quest' ? 'quest' : 'battle'
  return `/${base}/${task.context.id}/proof/${task.challenge.id}`
}

/**
 * Home tepasi: "bugun nima qilishim kerak" — barcha duel va missiyalar
 * bo'yicha bitta ro'yxat + raqib isboti tekshiruv kutayotgani.
 * Avval buning uchun har duelga alohida kirib, pastgacha aylantirish kerak edi.
 */
export default function TodayOverview({ className = '' }: { className?: string }) {
  const { t } = useTranslation()
  const { data: tasks } = useTodayTasks()
  const { data: queue } = useVerifyQueue()

  const list = tasks ?? []
  const todo = list.filter((x) => stateOf(x.status) === 'todo')
  const doneCount = list.filter((x) => stateOf(x.status) !== 'todo').length
  const toVerify = queue?.length ?? 0

  if (list.length === 0 && toVerify === 0) return null

  // Qolganlari birinchi — bajarilganlar pastda
  const sorted = [...list].sort(
    (a, b) => Number(stateOf(a.status) !== 'todo') - Number(stateOf(b.status) !== 'todo'),
  )

  return (
    <section className={`space-y-3 px-5 ${className}`}>
      {toVerify > 0 && (
        <Link
          to="/activity"
          onClick={() => haptic.tap()}
          className="flex items-center gap-3 rounded-2xl border border-rival/40 bg-rival/10 px-4 py-3.5 transition active:scale-[0.98]"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rival/20 text-xl">
            👀
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{t('today.verifyTitle', { count: toVerify })}</span>
            <span className="block text-xs text-muted">{t('today.verifyHint')}</span>
          </span>
          <span className="text-lg text-muted">›</span>
        </Link>
      )}

      {list.length > 0 && (
        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="font-display text-lg">
              {todo.length > 0 ? t('today.title') : t('today.allDone')}
            </h2>
            <span className="tabular font-mono text-sm text-muted">
              {doneCount}/{list.length}
            </span>
          </div>

          <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-approve transition-[width] duration-500"
              style={{ width: `${Math.round((doneCount / list.length) * 100)}%` }}
            />
          </div>

          <ul className="space-y-2">
            {sorted.map((task) => {
              const state = stateOf(task.status)
              const label = challengeLabel(task.challenge, t)
              const row = (
                <>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-xl">
                    {task.challenge.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-medium ${state === 'done' ? 'text-muted line-through decoration-muted/50' : ''}`}>
                      {label}
                    </span>
                    <span className="block truncate text-xs text-muted">{task.context.title}</span>
                  </span>
                  {state === 'todo' && (
                    <span className="shrink-0 rounded-full bg-you px-3 py-1.5 text-xs font-semibold text-bg">
                      📸 {task.status === 'rejected' ? t('today.resend') : t('today.send')}
                    </span>
                  )}
                  {state === 'waiting' && (
                    <span className="shrink-0 rounded-full bg-surface-2 px-3 py-1.5 text-xs text-muted">
                      ⏳ {t('today.waiting')}
                    </span>
                  )}
                  {state === 'done' && (
                    <span className="shrink-0 text-lg text-approve" aria-label={t('today.done')}>
                      ✓
                    </span>
                  )}
                </>
              )

              return (
                <li key={`${task.context.key}-${task.challenge.id}`}>
                  {state === 'todo' ? (
                    <Link
                      to={proofPath(task)}
                      onClick={() => haptic.tap()}
                      className="flex min-h-12 items-center gap-3 rounded-xl transition active:scale-[0.98]"
                    >
                      {row}
                    </Link>
                  ) : (
                    <div className="flex min-h-12 items-center gap-3">{row}</div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
