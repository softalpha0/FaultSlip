import { formatNaira } from '@faultslip/core'
import { WarningBox } from '@/components/slip-view'
import { SAMPLE_JOB, SAMPLE_PHOTOS, SAMPLE_SLIPS } from '@/lib/sample'
import { TryIt } from './try-it'

// Built ahead of time, so it opens even when the database can't be reached.
export const dynamic = 'force-static'

export default function Home() {
  return (
    <>
      <header className="brand"><Logo /> FaultSlip</header>
      <h1>You were told.</h1>
      <p className="lead">
        A repairer finds the real fault. The customer says no. It breaks down later, and nothing shows what the repairer warned.
      </p>
      <p>
        For any repair, FaultSlip records what the repairer warned, what the customer chose, and the price they agreed,
        before the work starts.
      </p>
      <TryIt />
      <p className="soft">You play the customer and choose what to fix. No sign-up.</p>

      <SamplePicture />

      <h2>How it works</h2>
      <ol className="steps">
        <li><strong>The repairer sends the fault.</strong> A photo, a warning and a price, on WhatsApp.</li>
        <li><strong>The customer chooses.</strong> Approve the price, or don’t fix it. No login.</li>
        <li><strong>The answer is locked.</strong> The warning, the choice, the price and the time are saved and can’t be edited.</li>
      </ol>

      <p className="soft">Everything in the sample is made up, and your copy is deleted after about a day.</p>
      <hr />
      <a className="button plain" href="/workshop">I work at the workshop</a>
      <p className="soft">Customers: open the private link your workshop sent you.</p>
    </>
  )
}

/** A paper slip with a torn edge and a warning mark. */
function Logo() {
  return (
    <svg width="22" height="30" viewBox="6 2 20 27" aria-hidden="true">
      <path d="M6 2h20v27l-3.3-3-3.4 3-3.3-3-3.3 3-3.4-3L6 29z" fill="#0b5c48" />
      <path d="M16 7.5v9" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="16" cy="21.4" r="2" fill="#fff" />
    </svg>
  )
}

/** Shows what a customer sees. The buttons are drawn, not real, so nobody can answer it by mistake. */
function SamplePicture() {
  return (
    <figure className="picture">
      <figcaption><strong>Sample slip.</strong> What a customer sees.</figcaption>
      <div className="card" role="img" aria-label="A sample slip: a drawing of a loose timing chain, the warning “Not safe to drive”, and two buttons, “Approve” and “Don’t fix it”.">
        <div aria-hidden="true">
          <img className="photo" src={`data:image/jpeg;base64,${SAMPLE_PHOTOS[0]}`} alt="" />
          <WarningBox level={SAMPLE_SLIPS[0]!.warning} item={SAMPLE_JOB.itemType} />
          <span className="button">Approve {formatNaira(SAMPLE_SLIPS[0]!.partKobo + SAMPLE_SLIPS[0]!.labourKobo)}</span>
          <span className="button plain">Don’t fix it</span>
        </div>
      </div>
    </figure>
  )
}
