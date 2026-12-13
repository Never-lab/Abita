import {
  BookOpenText,
  CalendarRange,
  Download,
  HardDriveDownload,
  LogOut,
  NotebookTabs,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { Badge, SectionTitle } from '../components/ui'

const PHASE2 = [
  {
    icon: CalendarRange,
    title: 'Menu settimanale',
    text: 'Pranzo e cena della settimana, con gli ingredienti mancanti che finiscono in spesa.',
  },
  {
    icon: Wallet,
    title: 'Spese comuni',
    text: 'Registro di chi ha pagato cosa, con totali del mese e saldi tra adulti.',
  },
  {
    icon: NotebookTabs,
    title: 'Contatti e documenti',
    text: 'Idraulico, pediatra, garanzie fotografate. Niente password in chiaro qui dentro: quelle restano nel vault.',
  },
]

export default function Altro() {
  const { user, logout } = useAuth()

  return (
    <div className="flex flex-col gap-7">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink md:text-4xl">Altro</h1>
        <p className="text-sm text-stone-500">Informazioni, impostazioni e prossimi moduli</p>
      </div>

      <section className="card flex items-center gap-3 md:max-w-2xl">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-leaf-soft font-display text-lg font-bold text-leaf-dark">
          {(user?.name || user?.email || '?').slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">{user?.name || 'Membro della famiglia'}</p>
          <p className="truncate text-sm text-stone-500">{user?.email}</p>
        </div>
        <button type="button" onClick={logout} className="btn-ghost shrink-0 !px-3.5 text-sm">
          <LogOut className="size-4" />
          Esci
        </button>
      </section>

      <section>
        <SectionTitle>In arrivo (Fase 2)</SectionTitle>
        <ul className="grid items-start gap-2.5 md:grid-cols-3">
          {PHASE2.map(({ icon: Icon, title, text }) => (
            <li key={title} className="card flex items-start gap-3 opacity-90">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-stone-100 text-stone-500">
                <Icon className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 font-semibold text-ink">
                  {title}
                  <Badge>Fase 2</Badge>
                </p>
                <p className="text-sm text-stone-500">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <SectionTitle>Installa e usa</SectionTitle>
        <div className="grid items-start gap-2.5 md:grid-cols-3">
          <div className="card flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-dark">
              <Download className="size-5" />
            </span>
            <div className="text-sm text-stone-600">
              <p className="font-semibold text-ink">Installala sul telefono</p>
              <p>
                Su Android: menu del browser → «Installa app». Su iPhone: Condividi →
                «Aggiungi a Home». Si apre a schermo intero come un'app vera.
              </p>
            </div>
          </div>
          <div className="card flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-dark">
              <HardDriveDownload className="size-5" />
            </span>
            <div className="text-sm text-stone-600">
              <p className="font-semibold text-ink">Backup dei dati</p>
              <p>
                I backup automatici di PocketBase sono attivi sul server. Scarica una
                copia ogni tanto dal pannello di amministrazione: è un unico file.
              </p>
            </div>
          </div>
          <div className="card flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-dark">
              <BookOpenText className="size-5" />
            </span>
            <div className="text-sm text-stone-600">
              <p className="font-semibold text-ink">Fuori casa, senza campo?</p>
              <p>
                La lista della spesa resta visibile e puoi spuntare i prodotti offline:
                tutto si sincronizza da solo quando torna la rete.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
