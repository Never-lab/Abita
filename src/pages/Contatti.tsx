import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  CalendarClock,
  ExternalLink,
  FileText,
  Mail,
  Pencil,
  Phone,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { useCollection, createRecord, updateRecord, deleteRecord } from '../lib/hooks'
import { useAuth } from '../lib/AuthContext'
import { useLocale } from '../lib/LocaleContext'
import { useToast } from '../components/Toast'
import { invalidate } from '../lib/actions'
import { notifyChange } from '../lib/notifications'
import { pb, type Contact, type ContactType, type DocumentCategory, type HouseholdDocument } from '../lib/pb'
import {
  dateFieldValue,
  dateFromField,
  daysUntil,
  expiryLabel,
  initials,
} from '../lib/utils'
import { Badge, EmptyState, Label, SectionTitle } from '../components/ui'
import DocumentPreview from '../components/DocumentPreview'
import { cn } from '../lib/cn'

const CONTACT_TYPES: ContactType[] = ['emergency', 'professional', 'personal', 'other']
const DOC_CATEGORIES: DocumentCategory[] = ['warranty', 'receipt', 'contract', 'other']

function isImageFile(fileName?: string): boolean {
  return !!fileName && /\.(jpe?g|png|webp|gif)$/i.test(fileName)
}

export default function Contatti() {
  const { user, canWrite } = useAuth()
  const { t } = useLocale()
  const toast = useToast()
  const queryClient = useQueryClient()

  // --- Contatti ---
  const [showContactForm, setShowContactForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [cName, setCName] = useState('')
  const [cType, setCType] = useState<ContactType>('professional')
  const [cPhone, setCPhone] = useState('')
  const [cEmail, setCEmail] = useState('')
  const [cNotes, setCNotes] = useState('')

  // --- Documenti ---
  const [showDocForm, setShowDocForm] = useState(false)
  const [previewDoc, setPreviewDoc] = useState<HouseholdDocument | null>(null)
  const [dTitle, setDTitle] = useState('')
  const [dCategory, setDCategory] = useState<DocumentCategory>('warranty')
  const [dExpiry, setDExpiry] = useState('')
  const [dNote, setDNote] = useState('')
  const [dFile, setDFile] = useState<File | null>(null)
  const [docBusy, setDocBusy] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const contactsQuery = useCollection<Contact>('contacts', { sort: 'name' })
  const documentsQuery = useCollection<HouseholdDocument>('documents')

  const contacts = contactsQuery.data ?? []
  const documents = useMemo(() => {
    const all = documentsQuery.data ?? []
    return [...all].sort((a, b) => {
      const ea = dateFromField(a.expiry_date)
      const eb = dateFromField(b.expiry_date)
      if (ea && eb) return ea.localeCompare(eb) || a.title.localeCompare(b.title)
      if (ea) return -1
      if (eb) return 1
      return a.title.localeCompare(b.title)
    })
  }, [documentsQuery.data])

  const resetContactForm = () => {
    setCName('')
    setCType('professional')
    setCPhone('')
    setCEmail('')
    setCNotes('')
    setEditingId(null)
    setShowContactForm(false)
  }

  const openEditContact = (contact: Contact) => {
    setEditingId(contact.id)
    setCName(contact.name)
    setCType((contact.type as ContactType) || 'other')
    setCPhone(contact.phone ?? '')
    setCEmail(contact.email ?? '')
    setCNotes(contact.notes ?? '')
    setShowContactForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const onSubmitContact = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = cName.trim()
    if (!trimmed) return
    const payload: Record<string, unknown> = {
      name: trimmed,
      type: cType,
      ...(cPhone.trim() ? { phone: cPhone.trim() } : { phone: '' }),
      ...(cEmail.trim() ? { email: cEmail.trim() } : { email: '' }),
      ...(cNotes.trim() ? { notes: cNotes.trim() } : { notes: '' }),
    }
    try {
      if (editingId) {
        await updateRecord('contacts', editingId, payload)
      } else {
        await createRecord('contacts', payload)
      }
      invalidate(queryClient, 'contacts')
      toast(t('contacts.saved', { name: trimmed }))
      resetContactForm()
    } catch {
      toast(t('contacts.saveFailed'), 'offline')
    }
  }

  const onDeleteContact = async (contact: Contact) => {
    try {
      await deleteRecord('contacts', contact.id)
      invalidate(queryClient, 'contacts')
      toast(t('contacts.deleted'))
    } catch {
      toast(t('contacts.deleteFailed'), 'offline')
    }
  }

  const resetDocForm = () => {
    setDTitle('')
    setDCategory('warranty')
    setDExpiry('')
    setDNote('')
    setDFile(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
    setShowDocForm(false)
  }

  const onSubmitDocument = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = dTitle.trim()
    if (!trimmed) return
    if (!dFile) {
      toast(t('contacts.docPickFileFirst'))
      return
    }
    setDocBusy(true)
    try {
      const formData = new FormData()
      formData.append('title', trimmed)
      formData.append('category', dCategory)
      if (dExpiry) formData.append('expiry_date', dateFieldValue(dExpiry))
      if (dNote.trim()) formData.append('note', dNote.trim())
      if (user?.id) formData.append('added_by', user.id)
      formData.append('file', dFile)
      await pb.collection('documents').create(formData)
      void notifyChange({ collection: 'documents', verb: 'created', targetTitle: trimmed })
      invalidate(queryClient, 'documents')
      toast(t('contacts.docSaved', { title: trimmed }))
      resetDocForm()
    } catch {
      toast(t('contacts.docSaveFailed'), 'offline')
    } finally {
      setDocBusy(false)
    }
  }

  const onDeleteDocument = async (doc: HouseholdDocument) => {
    try {
      await deleteRecord('documents', doc.id)
      invalidate(queryClient, 'documents')
      toast(t('contacts.docDeleted'))
    } catch {
      toast(t('contacts.docDeleteFailed'), 'offline')
    }
  }

  const docFileUrl = (doc: HouseholdDocument) =>
    doc.file ? pb.files.getUrl(doc, doc.file, { thumb: '300x300' }) : ''

  return (
    <div className="flex flex-col gap-9">
      {/* ---------- Contatti ---------- */}
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">{t('nav.contacts')}</h1>
            <p className="text-sm text-stone-500">{t('contacts.subtitle')}</p>
          </div>
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                if (showContactForm) resetContactForm()
                else setShowContactForm(true)
              }}
              className="btn-primary shrink-0"
            >
              {showContactForm ? <X className="size-5" /> : <Plus className="size-5" strokeWidth={3} />}
              {t('contacts.addContact')}
            </button>
          )}
        </div>

        {showContactForm && (
          <form onSubmit={onSubmitContact} className="card flex flex-col gap-3 md:grid md:grid-cols-2">
            <div className="md:col-span-2">
              <Label>{t('contacts.name')}</Label>
              <input
                autoFocus
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                className="field"
                required
              />
            </div>
            <div>
              <Label>{t('contacts.type')}</Label>
              <select value={cType} onChange={(e) => setCType(e.target.value as ContactType)} className="field">
                {CONTACT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`contacts.types.${type}`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>{t('contacts.phone')}</Label>
              <input
                value={cPhone}
                onChange={(e) => setCPhone(e.target.value)}
                inputMode="tel"
                className="field"
              />
            </div>
            <div>
              <Label>{t('contacts.email')}</Label>
              <input
                type="email"
                value={cEmail}
                onChange={(e) => setCEmail(e.target.value)}
                className="field"
              />
            </div>
            <div>
              <Label>{t('contacts.notes')}</Label>
              <input
                value={cNotes}
                onChange={(e) => setCNotes(e.target.value)}
                placeholder={t('contacts.notesPlaceholder')}
                className="field"
              />
            </div>
            <div className="flex gap-2 md:col-span-2">
              <button type="submit" className="btn-primary flex-1">
                {editingId ? t('contacts.editContact') : t('contacts.saveContact')}
              </button>
              <button type="button" onClick={resetContactForm} className="btn-ghost">
                {t('contacts.cancel')}
              </button>
            </div>
          </form>
        )}

        {contactsQuery.isLoading ? (
          <p className="py-10 text-center text-sm text-stone-400">{t('common.loading')}</p>
        ) : contacts.length === 0 ? (
          <EmptyState>{t('contacts.emptyContacts')}</EmptyState>
        ) : (
          CONTACT_TYPES.map((type) => {
            const group = contacts.filter((c) => (c.type || 'other') === type)
            if (group.length === 0) return null
            return (
              <section key={type}>
                <SectionTitle>{t(`contacts.types.${type}`)}</SectionTitle>
                <div className="grid items-start gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                  {group.map((contact) => (
                    <article key={contact.id} className="card flex flex-col gap-2.5">
                      <div className="flex items-start gap-3">
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-800">
                          {initials(contact.name)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-ink">{contact.name}</p>
                          {contact.notes && (
                            <p className="truncate text-sm text-stone-400">{contact.notes}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => openEditContact(contact)}
                          aria-label={t('contacts.editAria', { name: contact.name })}
                          className="flex size-10 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 hover:text-leaf-dark"
                        >
                          <Pencil className="size-4.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteContact(contact)}
                          aria-label={t('contacts.deleteAria', { name: contact.name })}
                          className="flex size-10 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 active:text-red-600"
                        >
                          <Trash2 className="size-4.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {contact.phone && (
                          <a
                            href={`tel:${contact.phone.replace(/\s/g, '')}`}
                            aria-label={t('contacts.callAria', { name: contact.name })}
                            className="btn-primary !min-h-10 !px-3.5 text-sm"
                          >
                            <Phone className="size-4" />
                            {contact.phone}
                          </a>
                        )}
                        {contact.email && (
                          <a
                            href={`mailto:${contact.email}`}
                            className="btn-ghost !min-h-10 !px-3.5 text-sm"
                          >
                            <Mail className="size-4 text-leaf" />
                            {contact.email}
                          </a>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )
          })
        )}
      </div>

      {/* ---------- Documenti ---------- */}
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-2xl font-bold tracking-tight text-ink md:text-3xl">
            {t('contacts.docsTitle')}
          </h2>
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                if (showDocForm) resetDocForm()
                else setShowDocForm(true)
              }}
              className="btn-primary shrink-0"
            >
              {showDocForm ? <X className="size-5" /> : <Plus className="size-5" strokeWidth={3} />}
              {t('contacts.addDocument')}
            </button>
          )}
        </div>

        {showDocForm && (
          <form onSubmit={onSubmitDocument} className="card flex flex-col gap-3 md:grid md:grid-cols-2">
            <div className="md:col-span-2">
              <Label>{t('contacts.docTitle')}</Label>
              <input
                autoFocus
                value={dTitle}
                onChange={(e) => setDTitle(e.target.value)}
                placeholder={t('contacts.docTitlePlaceholder')}
                className="field"
                required
              />
            </div>
            <div>
              <Label>{t('contacts.docCategory')}</Label>
              <select
                value={dCategory}
                onChange={(e) => setDCategory(e.target.value as DocumentCategory)}
                className="field"
              >
                {DOC_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {t(`contacts.cat.${cat}`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>{t('contacts.docExpiry')}</Label>
              <input
                type="date"
                value={dExpiry}
                onChange={(e) => setDExpiry(e.target.value)}
                className="field"
              />
            </div>
            <div className="md:col-span-2">
              <Label>{t('contacts.docFile')}</Label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => setDFile(e.target.files?.[0] ?? null)}
                className="field"
              />
              <p className="mt-1.5 text-xs text-stone-400">{t('contacts.docFileHint')}</p>
              {dFile && <p className="mt-1 truncate text-sm font-medium text-ink">{dFile.name}</p>}
            </div>
            <div className="md:col-span-2">
              <Label>{t('contacts.docNote')}</Label>
              <input value={dNote} onChange={(e) => setDNote(e.target.value)} className="field" />
            </div>
            <button type="submit" disabled={docBusy} className="btn-primary w-full md:col-span-2">
              <FileText className="size-5" />
              {t('contacts.docSave')}
            </button>
          </form>
        )}

        {documentsQuery.isLoading ? (
          <p className="py-10 text-center text-sm text-stone-400">{t('common.loading')}</p>
        ) : documents.length === 0 ? (
          <EmptyState>{t('contacts.docEmpty')}</EmptyState>
        ) : (
          <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {documents.map((doc) => {
              const exp = dateFromField(doc.expiry_date)
              const days = exp ? daysUntil(exp) : null
              const tone = days === null ? 'stone' : days < 0 ? 'red' : days <= 30 ? 'amber' : 'stone'
              const url = docFileUrl(doc)
              return (
                <article key={doc.id} className="card flex flex-col gap-2.5">
                  <div className="flex items-start gap-3">
                    {isImageFile(doc.file) && url ? (
                      <img
                        src={url}
                        alt=""
                        loading="lazy"
                        className="size-14 shrink-0 rounded-2xl bg-stone-100 object-cover"
                      />
                    ) : (
                      <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-dark">
                        <FileText className="size-6" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-snug text-ink">{doc.title}</p>
                      {doc.category && (
                        <p className="mt-1">
                          <Badge tone={tone === 'stone' ? 'stone' : tone}>
                            {t(`contacts.cat.${doc.category}`)}
                          </Badge>
                        </p>
                      )}
                      {exp ? (
                        <p
                          className={cn(
                            'mt-1 flex items-center gap-1 text-sm font-medium',
                            days !== null && days < 0
                              ? 'text-red-600'
                              : days !== null && days <= 30
                                ? 'text-honey'
                                : 'text-stone-500',
                          )}
                        >
                          <CalendarClock className="size-4" />
                          {expiryLabel(exp)}
                        </p>
                      ) : (
                        <p className="mt-1 text-sm text-stone-400">{t('pantry.noExpiry')}</p>
                      )}
                      {doc.note && (
                        <p className="mt-0.5 truncate text-sm text-stone-400">{doc.note}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {url && (
                      <button
                        type="button"
                        onClick={() => setPreviewDoc(doc)}
                        className="btn-ghost !min-h-10 flex-1 !px-3 text-sm"
                      >
                        <ExternalLink className="size-4 text-leaf" />
                        {t('contacts.docOpen')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteDocument(doc)}
                      aria-label={t('contacts.docDeleteAria', { title: doc.title })}
                      className="flex size-10 shrink-0 items-center justify-center rounded-full text-stone-400 transition active:scale-90 active:text-red-600"
                    >
                      <Trash2 className="size-5" />
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
      <DocumentPreview doc={previewDoc} onClose={() => setPreviewDoc(null)} />
    </div>
  )
}
