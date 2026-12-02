import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useInviteLink } from '../lib/invite'
import { copyText, haptic, shareLink } from '../lib/telegram'
import { toast } from '../lib/toast'

/**
 * Do'stni taklif qilish — asosiy yo'l "Telegramda yuborish" (chat tanlanadi),
 * nusxalash — zaxira. Avval faqat nusxalash bor edi: ilovadan chiqib,
 * chatni topib, joylashtirish kerak edi.
 */
export default function InviteShareCard({
  token,
  title,
  compact = false,
}: {
  token: string
  title: string
  compact?: boolean
}) {
  const { t } = useTranslation()
  const { link, ready } = useInviteLink('battle', token)
  const [copied, setCopied] = useState(false)

  async function copy() {
    if (!ready) return
    if (await copyText(link)) {
      haptic.success()
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } else {
      toast.error(t('invite3.copyFailed'))
    }
  }

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3 rounded-2xl border border-line bg-surface p-4'}>
      {!compact && (
        <div>
          <p className="font-semibold">{t('invite3.title')}</p>
          <p className="text-xs text-muted">{t('invite3.hint')}</p>
        </div>
      )}
      <button
        type="button"
        disabled={!ready}
        onClick={() => {
          haptic.tap()
          shareLink(link, t('invite3.shareText', { title }))
        }}
        className="min-h-12 w-full rounded-2xl bg-you font-semibold text-bg transition active:scale-[0.98] disabled:opacity-50"
      >
        ✈️ {t('invite3.send')}
      </button>
      <button
        type="button"
        disabled={!ready}
        onClick={copy}
        className="min-h-11 w-full rounded-2xl border border-line bg-surface-2 text-sm font-medium text-text transition active:scale-[0.98] disabled:opacity-50"
      >
        {copied ? `✓ ${t('create.copied')}` : `🔗 ${t('create.copy')}`}
      </button>
    </div>
  )
}
