import localFont from 'next/font/local'
import { WarningBox } from '@/components/slip-view'
import { Logo, TimingChain, Trades } from './_home/art'
import css from './_home/home.module.css'
import { PhoneMenu } from './_home/menu'
import { Screen } from './_home/screens'
import { TryIt } from './try-it'

// Built ahead of time, so it opens even when the database can't be reached.
export const dynamic = 'force-static'

const body = localFont({
  src: [{ path: './fonts/barlow-400.woff2', weight: '400' }, { path: './fonts/barlow-600.woff2', weight: '600' }],
  variable: '--body', display: 'swap',
})
const heading = localFont({ src: './fonts/barlow-condensed-700.woff2', weight: '700', variable: '--heading', display: 'swap' })
// Holds ₦. Browsers fetch it only when a heading uses that sign.
const naira = localFont({
  src: './fonts/barlow-condensed-700-ext.woff2', weight: '700', variable: '--naira', display: 'swap', preload: false, adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+20A6' }],
})

const GITHUB = 'https://github.com/softalpha0/FaultSlip'

const links = (
  <>
    <a href="#how">How it works</a>
    <a href="#features">Features</a>
    <a href="#story">The story</a>
    <a href="#questions">Questions</a>
    <a href="/workshop">Log in</a>
  </>
)

export default function Home() {
  return (
    <div className={`${css.home} ${body.variable} ${heading.variable} ${naira.variable}`}>
      <a className={css.skip} href="#start">Skip the menu</a>
      <header className={css.header}>
        <div className={css.headerRow}>
          <a className={css.brand} href="/"><Logo /> FaultSlip</a>
          <nav className={css.wideMenu} aria-label="Main">{links}</nav>
          <div className={css.headerTry}><TryIt /></div>
          <PhoneMenu>{links}</PhoneMenu>
        </div>
      </header>

      <section className={css.hero} id="start">
        <div className={css.heroArt}><TimingChain /></div>
        <div className={css.heroRow}>
          <div className={css.heroWords}>
            <h1 className={css.title}>You were told.</h1>
            <p className={css.lead}>FaultSlip records what the repairer warned, what the customer chose and the price they agreed, before the work starts.</p>
            <div className={css.actions}>
              <div className={css.bigTry}><TryIt /></div>
              <a className={css.second} href="#how">See how it works</a>
            </div>
            <p className={css.small}>You play the customer. No sign-up.</p>
          </div>
          <Screen name="slip" frame="phone" />
        </div>
      </section>

      <section className={css.problem}>
        <h2 className={css.quietTitle}>The problem</h2>
        <p>The repairer finds the real fault.</p>
        <p>The customer says no.</p>
        <p><mark>It breaks down later,</mark> and nothing shows what was said.</p>
      </section>

      <section className={css.how} id="how">
        <div className={css.wrap}>
          <h2 className={css.sectionTitle}>How it works</h2>
          <ol className={css.steps}>
            <li>
              <h3>The repairer sends the fault</h3>
              <p>A photo, a note, a warning and a price. One tap opens WhatsApp with the private link ready to send.</p>
              <Screen name="form" frame="phone" />
            </li>
            <li>
              <h3>The customer chooses</h3>
              <p>They open the link, read the warning, and approve the price or say don’t fix it.</p>
              <Screen name="choose" frame="phone" end />
            </li>
            <li>
              <h3>The answer is locked</h3>
              <p>The warning, the choice, the price and the time are saved together. Neither side can edit them later.</p>
              <Screen name="approved" frame="phone" />
            </li>
          </ol>
        </div>
      </section>

      <section className={css.features} id="features">
        <div className={css.wrap}>
          <h2 className={css.sectionTitle}>What FaultSlip does</h2>
          <div className={css.bench}>
            <article className={`${css.feature} ${css.wide} ${css.pale}`}>
              <div>
                <h3>A photo and a plain warning</h3>
                <p>The customer sees the part itself, and one of three warnings: can wait, fix soon, or not safe.</p>
              </div>
              <Screen name="warning" frame="pane" />
            </article>
            <article className={`${css.feature} ${css.amber}`}>
              <div>
                <h3>Approve or refuse, with no login</h3>
                <p>Refusing takes a second tap, after the warning is shown again.</p>
              </div>
              <Screen name="choices" frame="pane" end />
            </article>
            <article className={`${css.feature} ${css.pale}`}>
              <div>
                <h3>New price, new answer</h3>
                <p>If the price changes, the customer is asked again. What they agreed before stays saved.</p>
              </div>
              <Screen name="newPrice" frame="pane" />
            </article>
            <article className={`${css.feature} ${css.wide} ${css.amber}`}>
              <div>
                <h3>A final bill with only approved work</h3>
                <p>The repairer can take work off the bill, but can’t add to it. Refused warnings are listed and never charged.</p>
              </div>
              <Screen name="bill" frame="pane" />
            </article>
            <article className={`${css.feature} ${css.full} ${css.green}`}>
              <div>
                <h3>Records that stay as they were</h3>
                <p>Once a customer answers, the database refuses any edit. It keeps the exact warning they saw, the price and the time.</p>
              </div>
              <Screen name="refused" frame="pane" />
            </article>
          </div>
        </div>
      </section>

      <section className={css.story} id="story">
        <div className={css.storyRow}>
          <div>
            <h2 className={css.sectionTitle}>The engine that cost ₦1.2 million</h2>
            <p className={css.teller}>Told to us in December 2026 by the owner of <strong>Ogotech Automobile Engineering</strong>, who agreed to be named.</p>
          </div>
          <div className={css.jobCard}>
            <p>A customer came to change a camshaft part.</p>
            <p>The workshop found the real cause, the timing chain, and told the customer to change it.</p>
            <p>The customer insisted on the camshaft repair, so the workshop did it.</p>
            <p>Later the car broke down on the road, and the customer blamed the workshop.</p>
            <p><strong>Another engine cost ₦1.2 million, shared between the workshop and the customer.</strong></p>
          </div>
          <p className={css.honest}>We don’t claim FaultSlip would have saved the engine. It would have shown the customer a clear written warning, and kept a record of their choice.</p>
        </div>
      </section>

      <section className={css.any}>
        <div className={css.wrap}>
          <h2 className={css.sectionTitle}>For any repair</h2>
          <Trades />
          <div className={css.anyRow}>
            <p>The warning follows the item. A car is “not safe to drive”. Anything else is “not safe to use”.</p>
            <div className={css.warningSample}><p className={css.tag}>Sample</p><WarningBox level="not_safe" item="car" /></div>
            <div className={css.warningSample}><p className={css.tag}>Sample</p><WarningBox level="not_safe" item="generator" /></div>
          </div>
          <p className={css.note}>Our story comes from a car workshop. We think the same thing happens in other trades, but we have no story from them yet.</p>
        </div>
      </section>

      <section className={css.questions} id="questions">
        <h2 className={css.sectionTitle}>Questions</h2>
        <div>
          <details>
            <summary>Does the customer need an app?</summary>
            <p>No. The private link opens in the browser on their phone. There is no app to install and no login.</p>
          </details>
          <details>
            <summary>Can an answer be changed?</summary>
            <p>No. Once the customer answers, neither side can edit it. If the price or details change, the repairer sends a new version and the customer answers again. The earlier answer stays saved.</p>
            <p>One limit: whoever controls our AWS account could remove the database locks.</p>
          </details>
          <details>
            <summary>Is it a legal signature?</summary>
            <p>No. It is a record of what was said and agreed. It does not prove who tapped the button.</p>
          </details>
          <details>
            <summary>What happens to photos?</summary>
            <p>The repairer’s phone makes the photo smaller before sending it. Hidden details, such as where it was taken, are removed. The photo is then kept with the slip.</p>
          </details>
          <details>
            <summary>Who can see a slip?</summary>
            <p>The workshop’s signed-in staff, and anyone who has the private link, so it should go only to the customer. A link stops working after 90 days. Other workshops can’t see it, and the WhatsApp preview shows no name, fault, price or photo.</p>
          </details>
        </div>
      </section>

      <section className={css.last}>
        <div className={css.lastArt}><TimingChain /></div>
        <div className={css.wrap}>
          <h2 className={css.title}>Be the customer for a minute.</h2>
          <p className={css.lead}>Open a sample slip with two faults. Approve one, refuse the other, and see the bill.</p>
          <div className={css.lastTry}><TryIt /></div>
          <p className={css.small}>Everything in the sample is made up. Your copy is deleted after about a day.</p>
        </div>
      </section>

      <footer className={css.footer}>
        <div className={css.footerRow}>
          <span className={css.footerBrand}>FaultSlip</span>
          <nav aria-label="Footer">
            <a href="/workshop">Log in</a>
            <a href={GITHUB}>GitHub</a>
            <a href={`${GITHUB}/blob/main/LICENSE`}>MIT licence</a>
          </nav>
          <p>Customers: open the private link your workshop sent you.</p>
        </div>
      </footer>
    </div>
  )
}
