'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { TextField } from '@/components/fields'
import { post } from '@/lib/post'
import { useForm } from '@/lib/use-form'

export function SignIn() {
  const router = useRouter()
  const [joining, setJoining] = useState(false)
  const { busy, blocked, errors, error, onSubmit } = useForm(
    (form) => post(joining ? '/api/session/join' : '/api/session', Object.fromEntries(form)),
    () => router.refresh(),
  )
  return (
    <form method="post" onSubmit={onSubmit} noValidate key={joining ? 'join' : 'in'}>
      <h1>{joining ? 'Set up your login' : 'Workshop sign in'}</h1>
      {joining && (
        <>
          <p>You need the workshop code once, to show that you work here.</p>
          <TextField id="code" label="Workshop code" type="password" autoComplete="off" errors={errors} />
        </>
      )}
      <TextField id="email" label="Email" type="email" autoComplete="username" errors={errors} />
      <TextField id="password" label={joining ? 'Choose a password (10 characters or more)' : 'Password'} type="password" autoComplete={joining ? 'new-password' : 'current-password'} errors={errors} />
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={blocked}>{busy ? 'Please wait…' : joining ? 'Create my login' : 'Sign in'}</button>
      <button type="button" className="plain" onClick={() => setJoining(!joining)}>
        {joining ? 'I already have a login' : 'First time here? Set up your login'}
      </button>
    </form>
  )
}

export function SignOut() {
  const router = useRouter()
  return <button className="plain small" onClick={async () => { await post('/api/session/end', {}); router.refresh() }}>Sign out</button>
}
