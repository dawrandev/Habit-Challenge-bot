import { createPortal } from 'react-dom'

/**
 * Yaratish sahifalarining pastki asosiy tugmasi — sahifa aylantirilganda ham
 * ko'rinib turadi. Portal orqali: sahifa animatsiyasining `transform`i
 * `position: fixed`ni buzmasin. Tugma nega o'chiqligi tugma ustida yoziladi.
 *
 * Sahifa oxirida `CreateStickySpacer` qo'yiladi — kontent tugma ostida
 * qolib ketmasin.
 */
export default function CreateStickyCta({
  label,
  pendingLabel,
  pending,
  disabledReason,
  onClick,
}: {
  label: string
  pendingLabel: string
  pending: boolean
  /** Bo'lsa — tugma o'chiq va sababi ko'rsatiladi */
  disabledReason: string | null
  onClick: () => void
}) {
  const disabled = !!disabledReason || pending
  return createPortal(
    <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-line bg-bg/95 px-5 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
      {disabledReason && !pending && (
        <p className="mb-2 text-center text-xs text-muted" role="status">
          {disabledReason}
        </p>
      )}
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-busy={pending}
        className="w-full rounded-2xl bg-you py-4 font-display text-lg text-bg transition active:scale-[0.98] disabled:opacity-50"
      >
        {pending ? pendingLabel : label}
      </button>
    </div>,
    document.body,
  )
}

/** Pastki tugma egallagan joy. */
export function CreateStickySpacer() {
  return <div className="h-36" aria-hidden />
}
