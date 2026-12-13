import { ExternalLink, FileText, X } from 'lucide-react'
import { pb, type HouseholdDocument } from '../lib/pb'
import { useLocale } from '../lib/LocaleContext'

/**
 * Anteprima in-app di un documento allegato: immagine a schermo intero
 * o PDF incorporato, con uscita verso il file originale.
 */
export default function DocumentPreview({
  doc,
  onClose,
}: {
  doc: HouseholdDocument | null
  onClose: () => void
}) {
  const { t } = useLocale()
  if (!doc) return null
  const url = doc.file ? pb.files.getUrl(doc, doc.file) : ''
  const isPdf = /\.pdf$/i.test(doc.file ?? '')
  const isImage = /\.(jpe?g|png|webp|gif)$/i.test(doc.file ?? '')
  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-ink/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={doc.title}
    >
      <button
        type="button"
        aria-label={t('common.cancel')}
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />
      <div className="card relative flex max-h-[90dvh] w-full max-w-3xl flex-col gap-3 !p-3">
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate font-display text-lg font-bold text-ink">
            {doc.title}
          </p>
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="btn-ghost !min-h-10 shrink-0 !px-3 text-sm"
            >
              <ExternalLink className="size-4" />
              {t('contacts.docOpen')}
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.cancel')}
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-500 transition active:scale-90"
          >
            <X className="size-5" />
          </button>
        </div>
        {isImage && url ? (
          <img
            src={url}
            alt={doc.title}
            className="max-h-[72dvh] w-full rounded-2xl bg-stone-100 object-contain"
          />
        ) : isPdf && url ? (
          <iframe
            src={url}
            title={doc.title}
            className="h-[72dvh] w-full rounded-2xl border border-stone-200 bg-white"
          />
        ) : (
          <p className="flex items-center gap-2 py-8 text-center text-sm text-stone-500">
            <FileText className="mx-auto size-6 shrink-0" />
            {t('contacts.docPreviewUnavailable')}
          </p>
        )}
      </div>
    </div>
  )
}
