import { useEffect, useRef, useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { apiFetch, useMe, useMessages, useSendMessage, type BattleDetail, type User } from '../lib/api'
import { useQuestMessages, useSendQuestMessage, type QuestDetail } from '../lib/quests'

export default function ChatDetailPage() {
  const { id } = useParams()
  const { t } = useTranslation()
  const { data: me } = useMe()

  // Bir xil chat ikkala konteynerga xizmat qiladi (duel / missiya)
  const { pathname } = useLocation()
  const isQuest = pathname.startsWith('/quest/')
  const battleMsgs = useMessages(id!, !isQuest)
  const questMsgs = useQuestMessages(id!, isQuest)
  const messages = (isQuest ? questMsgs : battleMsgs).data

  // Sarlavha: suhbatdosh + duel/missiya nomi. Kalitlar useBattle/useQuest
  // bilan bir xil — kesh odatda oldingi sahifadan tayyor.
  const battleQ = useQuery({
    queryKey: ['battle', String(id)],
    queryFn: () => apiFetch<BattleDetail>(`/battles/${id}`),
    enabled: !isQuest && !!id,
  })
  const questQ = useQuery({
    queryKey: ['quest', String(id)],
    queryFn: () => apiFetch<QuestDetail>(`/quests/${id}`),
    enabled: isQuest && !!id,
  })

  let other: User | null = null
  let title: string | undefined
  if (isQuest) {
    const q = questQ.data
    title = q?.quest.title
    other = (q?.role === 'witness' ? q.owner : q?.witness) ?? null
  } else {
    const b = battleQ.data
    title = b?.battle.title
    other = b?.players.find((p) => !p.is_me)?.user ?? null
  }
  const otherName = other?.first_name

  const sendBattle = useSendMessage(id!)
  const sendQuest = useSendQuestMessage(id!)
  const send = isQuest ? sendQuest : sendBattle
  const [text, setText] = useState('')
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  function submit() {
    const val = text.trim()
    if (!val || send.isPending) return
    // Matn faqat yuborilgach tozalanadi — xato bo'lsa yo'qolmaydi (toast global)
    send.mutate(val, {
      onSuccess: () => setText((cur) => (cur.trim() === val ? '' : cur)),
    })
  }

  return (
    <div className="fixed inset-0 z-50 mx-auto flex max-w-md flex-col bg-bg">
      <header className="flex items-center gap-3 border-b border-line px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <div
          className={`grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-surface-2 font-display ring-2 ${
            isQuest ? 'text-witness ring-witness' : 'text-rival ring-rival'
          }`}
        >
          {other?.photo_url ? (
            <img src={other.photo_url} alt="" className="h-full w-full object-cover" />
          ) : (
            (otherName?.[0] ?? '?').toUpperCase()
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate font-display text-base">{otherName ?? t('chat.title')}</p>
          {title && (
            <p className="truncate text-xs text-muted">
              {isQuest ? '🎯' : '⚔️'} {title}
            </p>
          )}
        </div>
      </header>

      <div className="flex-1 space-y-2 overflow-y-auto px-4 py-4">
        {messages?.length === 0 && (
          <p className="mt-8 text-center text-sm text-muted">{t('chat2.empty')}</p>
        )}
        {messages?.map((m) => {
          if (m.sender_id === null) {
            return (
              <p key={m.id} className="my-2 text-center text-xs text-muted select-text">
                {m.text}
              </p>
            )
          }
          const mine = me && m.sender_id === me.id
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-sm break-words whitespace-pre-wrap select-text ${
                  mine ? 'rounded-br-md bg-you text-bg' : 'rounded-bl-md bg-surface text-text'
                }`}
              >
                {m.text}
              </div>
            </div>
          )
        })}
        <div ref={endRef} />
      </div>

      <div className="flex items-center gap-2 border-t border-line px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          placeholder={t('chat2.placeholder')}
          className="min-h-11 flex-1 rounded-full border border-line bg-surface px-4 py-2.5 text-sm outline-none focus:border-you"
        />
        <button
          type="button"
          onClick={submit}
          disabled={!text.trim() || send.isPending}
          aria-label={t('chat2.send')}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-you text-bg transition active:scale-90 disabled:opacity-40"
        >
          {send.isPending ? '…' : '➤'}
        </button>
      </div>
    </div>
  )
}
