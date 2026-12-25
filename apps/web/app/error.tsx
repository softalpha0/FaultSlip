'use client'
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <>
      <h1>We can’t open this right now</h1>
      <p>Nothing was changed. Wait a moment, then try again.</p>
      <button onClick={reset}>Try again</button>
    </>
  )
}
