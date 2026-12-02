import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import PageTransition from '../components/PageTransition'
import AddChallengeModal from '../components/AddChallengeModal'
import BattleSettingsModal from '../components/BattleSettingsModal'
import BattleResultCard from '../components/BattleResultCard'
import PromisesCard from '../components/PromisesCard'
import GraceBanner from '../components/GraceBanner'
import LateTasks from '../components/LateTasks'
import StakesCard from '../components/StakesCard'
import StakesNegotiation from '../components/StakesNegotiation'
import InviteShareCard from '../components/InviteShareCard'
import ForfeitButton from '../components/ForfeitButton'
import {
  useBattle,
  useDeleteChallenge,
  useDisputeMut,
  useRespondChallenge,
  useToday,
  useVerifyQueue,
  type Challenge,
  type PlayerScore,
} from '../lib/api'
import { confirmAction, haptic } from '../lib/telegram'

/* Ball 0 dan nishonga sanalib chiqadi */
function useCountUp(target: number, duration = 1000) {
  const [val, setVal] = useState(0)
  const raf = useRef(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVal(target)
      return
    }
    const start = performance.now()
    const tick = (now: number) => {
      const p = Math.min((now - start) / duration, 1)
      setVal(+(target * (1 - Math.pow(1 - p, 3))).toFixed(1))
      if (p < 1) raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
  }, [target, duration])
  return val
}

function fmt(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

function Avatar({
  initials,
  color,
  photo,
}: {
  initials: string
  color: 'you' | 'rival'
  photo?: string | null
}) {
  const ring = color === 'you' ? 'ring-you' : 'ring-rival'
  const text = color === 'you' ? 'text-you' : 'text-rival'
  return (
    <div
      className={`grid h-12 w-12 place-items-center overflow-hidden rounded-full bg-surface-2 ring-2 ${ring} ${text} font-display text-xl`}
    >
      {photo ? (
        <img src={photo} alt="" className="h-full w-full object-cover" />
      ) : (
        initials
      )}
    </div>
  )
}

/* Bajarilgan / jarima / o'tkazilgan kun — mavjud ball va breakdown'dan */
function scoreMath(p: PlayerScore | undefined) {
  const done = Object.values(p?.breakdown ?? {}).reduce((s, v) => s + v, 0)
  const penalty = Math.max(0, +(done - (p?.score ?? 0)).toFixed(1))
  const missed = Math.round(penalty * 2)
  // done + missed = jami bajarilishi kerak bo'lgan slotlar (challenge × kun)
  const total = done + missed
  return { done, penalty, missed, total }
}

/* Ball qancha uzun bo'lsa, shuncha kichik — kartadan chiqib ketmasligi uchun */
function scoreSizeCls(a: number, b: number) {
  const len = Math.max(fmt(a).length, fmt(b).length)
  if (len <= 2) return 'text-6xl'
  if (len === 3) return 'text-5xl'
  if (len === 4) return 'text-4xl'
  return 'text-3xl'
}

function ScoreNumber({
  value,
  color,
  leading,
  sizeCls,
}: {
  value: number
  color: 'you' | 'rival'
  leading: boolean
  sizeCls: string
}) {
  const display = useCountUp(value)
  const base = `font-display ${sizeCls} leading-none tabular whitespace-nowrap`
  if (leading) {
    return (
      <span className={`${base} ${color === 'you' ? 'flame-you' : 'flame-rival'}`}>
        {fmt(display)}
      </span>
    )
  }
  const dim = color === 'you' ? 'text-you/70' : 'text-rival/70'
  return <span className={`${base} ${dim}`}>{fmt(display)}</span>
}

function TugOfWar({ you, rival }: { you: number; rival: number }) {
  // Ball manfiy bo'lishi mumkin — nisbiy ustunlikni 0..100 oralig'iga solamiz
  const mag = Math.max(Math.abs(you), Math.abs(rival), 1)
  const youPct = Math.min(96, Math.max(4, Math.round(50 + ((you - rival) / (2 * mag)) * 100)))
  return (
    <div className="relative">
      <div className="flex h-4 w-full overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full transition-[width] duration-700 ease-out"
          style={{ width: `${youPct}%`, background: 'linear-gradient(90deg,#b5810f,#f6b01e)' }}
        />
        <div
          className="h-full flex-1 transition-[width] duration-700 ease-out"
          style={{ background: 'linear-gradient(90deg,#7c5cff,#4a37a0)' }}
        />
      </div>
      <div
        className="absolute top-1/2 h-6 w-0.5 -translate-y-1/2 rounded bg-text/70"
        style={{ left: `${youPct}%` }}
      />
    </div>
  )
}

function statusChip(status: string | null, t: (k: string) => string) {
  if (status === 'approved' || status === 'auto_approved')
    return { cls: 'bg-approve/15 text-approve', label: `✓ ${t('battle.done')}` }
  if (status === 'pending')
    return { cls: 'bg-surface-2 text-muted', label: `⏳ ${t('today.waiting')}` }
  if (status === 'rejected')
    return { cls: 'bg-you text-bg', label: `📸 ${t('today.resend')}` }
  return { cls: 'bg-you text-bg', label: `📸 ${t('today.send')}` }
}

export default function BattlePage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { data, isLoading, isError } = useBattle(id!)
  const { data: today } = useToday(id!)
  const { data: queue } = useVerifyQueue()
  const [chOpen, setChOpen] = useState(false)
  const [editCh, setEditCh] = useState<Challenge | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const respond = useRespondChallenge(id!)
  const removeCh = useDeleteChallenge(id!)
  const dispute = useDisputeMut()

  // Garovli duel kelishuvdan oldin hali boshlanmagan (SPEC §17)
  const preStart =
    !!data?.stakes &&
    (data.battle.status === 'pending' || data.battle.status === 'negotiating')
  // Kelishuv shu ekranda tugasa — panel darhol yo'qolmasin: tanga natijasi
  // va "boshlandi" ekrani ko'rinsin, o'yinchi o'zi davom etsin.
  const [negotiationOpen, setNegotiationOpen] = useState(false)
  useEffect(() => {
    if (preStart) setNegotiationOpen(true)
  }, [preStart])

  if (isError && !data) {
    return (
      <PageTransition>
        <div className="grid flex-1 place-items-center px-8 text-center">
          <div>
            <div className="mb-3 text-5xl">🤷</div>
            <p className="mb-1 font-display text-xl">{t('battle.notFound')}</p>
            <p className="mb-5 text-sm text-muted">{t('battle.notFoundHint')}</p>
            <button
              type="button"
              onClick={() => navigate('/', { replace: true })}
              className="min-h-12 rounded-2xl bg-you px-6 font-semibold text-bg"
            >
              {t('nav.home')}
            </button>
          </div>
        </div>
      </PageTransition>
    )
  }

  if (isLoading || !data) {
    return (
      <PageTransition>
        <div className="grid flex-1 place-items-center text-muted">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-line border-t-you" />
        </div>
      </PageTransition>
    )
  }

  const me: PlayerScore | undefined =
    data.players.find((p) => p.is_me) ?? data.players[0]
  const rival: PlayerScore | undefined =
    data.players.find((p) => !p.is_me) ?? data.players[1]
  const myScore = me?.score ?? 0
  const rivalScore = rival?.score ?? 0
  const diff = myScore - rivalScore
  const scoreSize = scoreSizeCls(myScore, rivalScore)

  // Jarima hisobi mavjud ma'lumotdan: bajarilgan = breakdown yig'indisi,
  // jarima = bajarilgan − sof ball, o'tkazilgan kun = jarima ÷ 0.5
  const myStat = scoreMath(me)
  const rivalStat = scoreMath(rival)
  const tl = { d: data.days_left, h: data.hours_left }

  const statusText =
    diff > 0
      ? t('battle.ahead', { count: fmt(Math.abs(diff)) })
      : diff < 0
        ? t('battle.behind', { count: fmt(Math.abs(diff)) })
        : t('battle.tied')

  const nameOf = (key: string | null, name: string) =>
    key ? t(`tpl.${key}`) : name || '—'

  // Duel tugagan bo'lsa jonli tablo o'rniga yakuniy natija turadi
  const finished = data.battle.status !== 'active' && data.result !== null
  const cancelled = data.battle.status === 'cancelled'
  const negotiating = !!data.stakes && (preStart || negotiationOpen)
  const hasRival = data.players.length > 1
  const rivalName = rival?.user.first_name ?? t('home.noRivalYet')
  const live = data.battle.status === 'active'
  // Garovsiz duel raqibni kutyapti — taklif yuborish asosiy ish
  const awaitingRival = !data.stakes && data.battle.status === 'pending' && !hasRival
  const toVerify = (queue ?? []).filter(
    (q) => q.context.key === 'battle' && q.context.id === data.battle.id,
  ).length
  // Taslim bo'lsam raqibga uning yutug'ini beraman; jazo — kelishilgani
  const rivalPrize =
    data.stakes?.prize.chosen?.text ??
    data.stakes?.prize.options.find((o) => !o.is_mine)?.text ??
    null
  const agreedPenalty = data.stakes?.penalty.chosen?.text ?? null

  const openProof = (challenge: Challenge) => {
    haptic.tap()
    navigate(
      `/battle/${data.battle.id}/proof/${challenge.id}?type=${challenge.proof_type ?? 'camera'}`,
    )
  }

  return (
    <PageTransition>
      <header className="flex items-center justify-between px-5 pt-6 pb-4">
        <div>
          <p className="text-xs tracking-[0.2em] text-muted uppercase">
            {t('battle.duel')}
          </p>
          <h1 className="font-display text-2xl">{data.battle.title}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {hasRival && (
            <button
              type="button"
              onClick={() => navigate(`/battle/${data.battle.id}/chat`)}
              className="grid h-10 w-10 place-items-center rounded-full border border-line bg-surface transition active:scale-90"
              aria-label={t('nav.chat')}
            >
              💬
            </button>
          )}
          {!finished && !cancelled && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="grid h-10 w-10 place-items-center rounded-full border border-line bg-surface text-muted transition active:scale-90"
              aria-label={t('crud.settings')}
            >
              ⚙️
            </button>
          )}
        </div>
      </header>

      {/* Qolgan vaqt — sarlavha ostida, to'liq so'z bilan */}
      {live && !negotiating && (
        <p className="-mt-2 px-5 pb-3 text-xs text-muted">
          ⏱ {t('battle.endsIn')}:{' '}
          <span className="tabular font-mono text-text">{t('battle.timeLeft', { d: tl.d, h: tl.h })}</span>
        </p>
      )}

      {cancelled && (
        <section className="px-5">
          <div className="rounded-2xl border border-line bg-surface p-5 text-center">
            <div className="mb-2 text-4xl">🚫</div>
            <p className="font-display text-lg">{t('forfeit.cancelledTitle')}</p>
            <p className="mt-1 text-sm text-muted">{t('forfeit.cancelledHint')}</p>
            <button
              type="button"
              onClick={() => navigate('/new')}
              className="mt-4 min-h-12 w-full rounded-2xl bg-you font-semibold text-bg"
            >
              ⚔️ {t('home.createBattle')}
            </button>
          </div>
        </section>
      )}

      {negotiating && data.stakes ? (
        <StakesNegotiation
          battle={data.battle}
          stakes={data.stakes}
          rivalName={rivalName}
          onChat={() => navigate(`/battle/${data.battle.id}/chat`)}
          onDone={() => setNegotiationOpen(false)}
        />
      ) : cancelled ? null : awaitingRival ? (
        <section className="space-y-3 px-5">
          <div className="rounded-2xl border border-line bg-surface p-5 text-center">
            <div className="mb-2 text-4xl">⏳</div>
            <p className="font-display text-lg">{t('battle.waitingRival')}</p>
            <p className="mt-1 text-sm text-muted">{t('battle.waitingRivalHint')}</p>
          </div>
          <InviteShareCard token={data.battle.invite_token} title={data.battle.title} />
        </section>
      ) : finished && data.result ? (
        <>
          <BattleResultCard
            result={data.result}
            me={me}
            rival={rival}
            title={data.battle.title}
          />
          {/* Kim kimga nima qiladi + bajarilganining foto/video isboti (SPEC §17) */}
          <PromisesCard
            battleId={data.battle.id}
            obligations={data.result.obligations ?? []}
            penalty={data.result.penalty}
            rivalName={rivalName}
          />
        </>
      ) : (
      <section className="px-5">
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-xl shadow-black/30">
          <div className="flex items-center justify-between gap-2">
            <div className="flex w-14 shrink-0 flex-col items-center gap-2">
              <Avatar
                initials={t('common.you')[0]}
                color="you"
                photo={me?.user.photo_url}
              />
              <span className="max-w-full truncate text-xs text-muted">
                {t('common.you')}
              </span>
            </div>
            <div className="flex min-w-0 flex-1 items-end justify-center gap-2">
              <ScoreNumber
                value={myScore}
                color="you"
                leading={diff >= 0}
                sizeCls={scoreSize}
              />
              <span className="mb-1.5 font-display text-base text-muted">
                vs
              </span>
              <ScoreNumber
                value={rivalScore}
                color="rival"
                leading={diff < 0}
                sizeCls={scoreSize}
              />
            </div>
            <div className="flex w-14 shrink-0 flex-col items-center gap-2">
              <Avatar
                initials={(rival?.user.first_name ?? '?')[0]}
                color="rival"
                photo={rival?.user.photo_url}
              />
              <span className="max-w-full truncate text-xs text-muted">
                {rival?.user.username ? `@${rival.user.username}` : rival?.user.first_name ?? '—'}
              </span>
            </div>
          </div>
          <div className="mt-5">
            <TugOfWar you={myScore} rival={rivalScore} />
            <p className="mt-2 text-center text-xs text-muted">{statusText}</p>
          </div>

          {/* Jarima hisobi — ixcham, ikki tomon */}
          <div className="mt-3 flex items-start justify-between border-t border-line/60 pt-3">
            <div className="flex flex-col gap-0.5">
              <span className="tabular font-mono text-sm">
                <span className="text-you">✓{myStat.done}/{myStat.total}</span>
                {myStat.penalty > 0 && (
                  <span className="ml-2 text-reject">−{fmt(myStat.penalty)}</span>
                )}
              </span>
              <span className="text-[11px] text-muted">
                {t('battle.missedTimes', { n: myStat.missed })}
              </span>
            </div>
            <div className="flex flex-col items-end gap-0.5">
              <span className="tabular font-mono text-sm">
                {rivalStat.penalty > 0 && (
                  <span className="mr-2 text-reject">−{fmt(rivalStat.penalty)}</span>
                )}
                <span className="text-rival">✓{rivalStat.done}/{rivalStat.total}</span>
              </span>
              <span className="text-[11px] text-muted">
                {t('battle.missedTimes', { n: rivalStat.missed })}
              </span>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* BUGUN — sahifadagi eng muhim ish, tablodan darhol keyin */}
      {live && !negotiating && (
        <section className="px-5 pt-6">
          <h2 className="mb-2 text-xs font-semibold tracking-[0.14em] text-muted uppercase">
            {t('battle.expectedToday')}
          </h2>
          <GraceBanner />
          <div className="space-y-2">
            {today?.map((task) => {
              const chip = statusChip(task.status, t)
              const done = task.status === 'approved' || task.status === 'auto_approved'
              const waiting = task.status === 'pending'
              const rejected = task.status === 'rejected'
              const actionable = !done && !waiting
              return (
                <div key={task.challenge.id} className="rounded-2xl border border-line bg-surface">
                  <button
                    type="button"
                    disabled={!actionable}
                    onClick={() => openProof(task.challenge)}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition active:scale-[0.98] disabled:active:scale-100"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-xl">
                      {task.challenge.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate font-medium ${done ? 'text-muted' : ''}`}>
                        {nameOf(task.challenge.template_key, task.challenge.name)}
                      </span>
                      {(task.challenge.remind_at || rejected) && (
                        <span className={`block text-xs leading-snug ${rejected ? 'text-reject' : 'text-muted'}`}>
                          {rejected
                            ? t('today.rejectedHint', { name: rivalName })
                            : `⏰ ${task.challenge.remind_at}`}
                        </span>
                      )}
                    </span>
                    <span className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${chip.cls}`}>
                      {chip.label}
                    </span>
                  </button>
                  {rejected && task.completion_id && (
                    <div className="border-t border-line px-4 py-1 text-right">
                      <button
                        type="button"
                        disabled={dispute.isPending}
                        onClick={async () => {
                          const ok = await confirmAction({
                            message: t('crud.disputeConfirm'),
                            confirm: t('verify.dispute'),
                            cancel: t('crud.cancel'),
                          })
                          if (ok) dispute.mutate(task.completion_id!)
                        }}
                        className="min-h-10 text-xs font-medium text-muted underline disabled:opacity-50"
                      >
                        ⚑ {t('today.disputeInstead')}
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
            {today && today.length === 0 && (
              <p className="rounded-2xl border border-line bg-surface px-4 py-4 text-sm text-muted">
                {t('today.nothingToday')}
              </p>
            )}
          </div>

          {toVerify > 0 && (
            <button
              type="button"
              onClick={() => navigate('/activity')}
              className="mt-3 flex min-h-14 w-full items-center gap-3 rounded-2xl border border-rival/40 bg-rival/10 px-4 text-left transition active:scale-[0.98]"
            >
              <span className="text-xl">👀</span>
              <span className="min-w-0 flex-1 text-sm font-medium">
                {t('today.verifyRival', { name: rivalName, count: toVerify })}
              </span>
              <span className="text-muted">›</span>
            </button>
          )}
        </section>
      )}

      {/* Kecha unutilganlar — bugun ham yuborsa bo'ladi (SPEC §18) */}
      {live && !negotiating && (
        <LateTasks context={{ key: 'battle', id: data.battle.id }} className="pt-6" />
      )}

      {/* Garov — nima uchun o'ynayapmiz, kim jazo chizig'iga yaqin */}
      {live && !negotiating && data.stakes && (
        <StakesCard
          stakes={data.stakes}
          me={me?.habits}
          rival={rival?.habits}
          rivalName={rivalName}
        />
      )}

      {/* Takliflar (pending challenge'lar) */}
      {live && !negotiating && data.challenges.some((c) => c.pending) && (
        <section className="px-5 pt-6">
          <h2 className="mb-2 text-xs font-semibold tracking-[0.14em] text-muted uppercase">
            🆕 {t('crud.proposals')}
          </h2>
          <div className="space-y-2">
            {data.challenges
              .filter((c) => c.pending)
              .map((ch) => {
                const mine = ch.proposed_by === me?.user.id
                const label = ch.template_key ? t(`tpl.${ch.template_key}`) : ch.name
                return (
                  <div
                    key={ch.id}
                    className="flex items-center gap-3 rounded-2xl border border-you/30 bg-you/5 px-4 py-3"
                  >
                    <span className="text-lg">{ch.icon}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{label}</p>
                      {ch.description && (
                        <p className="truncate text-xs text-muted">{ch.description}</p>
                      )}
                    </div>
                    {mine ? (
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-muted">⏳ {t('crud.waiting')}</span>
                        <button
                          type="button"
                          onClick={() => removeCh.mutate(ch.id)}
                          aria-label={t('crud.delete')}
                          className="grid h-10 w-10 place-items-center rounded-full text-reject"
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => respond.mutate({ id: ch.id, accept: false })}
                          className="min-h-10 rounded-full border border-reject/40 px-3 text-xs font-semibold text-reject transition active:scale-95"
                        >
                          {t('crud.rejectShort')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            haptic.success()
                            respond.mutate({ id: ch.id, accept: true })
                          }}
                          className="min-h-10 rounded-full bg-approve px-3 text-xs font-semibold text-bg transition active:scale-95"
                        >
                          {t('crud.acceptShort')}
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
          </div>
        </section>
      )}

      {/* Odatlar bo'yicha hisob */}
      {!cancelled && !awaitingRival && !negotiating && (
        <section className="px-5 pt-6">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">
              {t('battle.byChallenge')}
            </h2>
            {live && (
              <button
                type="button"
                onClick={() => {
                  setEditCh(null)
                  setChOpen(true)
                }}
                className="min-h-9 rounded-full bg-you/15 px-3 text-xs font-semibold text-you transition active:scale-95"
              >
                ＋ {t('battle.addHabit')}
              </button>
            )}
          </div>
          <div className="divide-y divide-line rounded-2xl border border-line bg-surface px-4">
            {data.challenges.filter((c) => !c.pending).map((ch) => {
              const y = me?.breakdown?.[ch.id] ?? 0
              const r = rival?.breakdown?.[ch.id] ?? 0
              const youPct = y + r === 0 ? 50 : (y / (y + r)) * 100
              const youLead = y >= r
              return (
                <div key={ch.id} className="flex w-full items-center gap-3 py-2.5">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-lg">
                    {ch.icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">
                        {nameOf(ch.template_key, ch.name)}
                      </span>
                      <span className="tabular shrink-0 font-mono text-sm">
                        <span className={youLead ? 'text-you' : 'text-muted'}>{y}</span>
                        <span className="mx-1 text-muted">—</span>
                        <span className={!youLead ? 'text-rival' : 'text-muted'}>{r}</span>
                      </span>
                    </div>
                    {ch.description && (
                      <p className="mb-1.5 truncate text-xs text-muted">{ch.description}</p>
                    )}
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div className="h-full bg-you" style={{ width: `${youPct}%` }} />
                      <div className="h-full flex-1 bg-rival" />
                    </div>
                  </div>
                  {live && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditCh(ch)
                        setChOpen(true)
                      }}
                      aria-label={t('crud.editChallenge')}
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted transition active:scale-90"
                    >
                      ✎
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* Taslim bo'lish / bekor qilish — asosiy oqimdan chetda, eng pastda */}
      {!finished && !cancelled && (
        <ForfeitButton
          battle={data.battle}
          rivalName={rivalName}
          hasRival={hasRival}
          owePrize={data.stakes ? rivalPrize : null}
          penalty={agreedPenalty}
        />
      )}

      <div className="h-6" />

      <AddChallengeModal
        battleId={data.battle.id}
        open={chOpen}
        edit={editCh}
        rivalName={hasRival ? rivalName : undefined}
        onClose={() => setChOpen(false)}
      />

      <BattleSettingsModal
        battle={data.battle}
        isCreator={me?.user.id === data.battle.created_by}
        hasRival={hasRival}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onDeleted={() => navigate('/', { replace: true })}
      />
    </PageTransition>
  )
}
