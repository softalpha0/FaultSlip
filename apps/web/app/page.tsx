import { TryIt } from './try-it'

export default function Home() {
  return (
    <>
      <h1>You were told.</h1>
      <p className="lead">
        A repairer finds the real fault. The customer says no. It breaks down later, and nothing shows what the repairer warned.
      </p>
      <p>
        For any repair, FaultSlip records what the repairer warned, what the customer chose, and the price they agreed,
        before the work starts.
      </p>
      <TryIt />
      <p className="soft">
        You play the customer. A workshop has found two faults, and you choose what to fix. No sign-up. Everything in the
        sample is made up, and your copy is deleted after about a day.
      </p>
      <hr />
      <a className="button plain" href="/workshop">I work at the workshop</a>
      <p className="soft">Customers: open the private link your workshop sent you.</p>
    </>
  )
}
