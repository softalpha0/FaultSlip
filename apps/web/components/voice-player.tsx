'use client'
import { useEffect, useRef, useState } from 'react'

/** The message tapped last. One that finishes downloading after another was tapped must not talk over it. */
let latest: HTMLAudioElement | null = null

/**
 * Plays only when tapped, and nothing is downloaded before that.
 *
 * A saved message is downloaded whole, kept, and played from memory. Given its web address, an iPhone asks for parts
 * and needs the total size, which the live site leaves out of its replies, so it would play nothing.
 */
export function VoicePlayer({ src, label }: { src: string; label: string }) {
  const audio = useRef<HTMLAudioElement>(null)
  const download = useRef<AbortController | null>(null)
  const url = useRef<string | null>(null) // what the player holds now
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'playing' | 'failed'>('idle')

  function forget(player: HTMLAudioElement) {
    if (!url.current) return
    if (url.current !== src) URL.revokeObjectURL(url.current) // the form frees an unsaved recording itself
    url.current = null
    player.removeAttribute('src')
    player.load()
  }

  // Leaving the page stops the download and the sound, and frees the memory.
  useEffect(() => {
    const player = audio.current!
    const leave = () => {
      download.current?.abort()
      download.current = null
      player.pause()
      forget(player)
      if (latest === player) latest = null
      setState('idle')
    }
    addEventListener('pagehide', leave)
    return () => {
      removeEventListener('pagehide', leave)
      leave()
    }
  }, [src])

  const stopped = () => setState((now) => (now === 'playing' ? 'idle' : now)) // a late pause must not clear a message

  function fail(player: HTMLAudioElement) {
    forget(player) // so the next tap starts again
    setState('failed')
  }

  function hold(player: HTMLAudioElement, address: string) {
    url.current = address
    player.src = address
  }

  function play(player: HTMLAudioElement) {
    for (const other of document.querySelectorAll('audio')) if (other !== player) other.pause()
    player.play().catch((error: Error) => {
      if (error.name === 'AbortError') return // paused, or the page was left
      // An iPhone can refuse when the download took too long after the tap. The next tap plays at once.
      if (error.name === 'NotAllowedError') setState('ready')
      else fail(player)
    })
  }

  async function tap() {
    const player = audio.current!
    if (download.current) return
    if (state === 'playing') return player.pause()
    latest = player
    // An unsaved recording is in memory already, and the site's security rules don't let it be fetched.
    if (!url.current && src.startsWith('blob:')) hold(player, src)
    if (url.current) return play(player) // nothing may wait between the tap and this

    for (const other of document.querySelectorAll('audio')) other.pause()
    const current = new AbortController()
    download.current = current
    setState('loading')
    try {
      const response = await fetch(src, { signal: current.signal })
      if (!response.ok) throw new Error(`The voice message answered ${response.status}`)
      const bytes = await response.arrayBuffer()
      if (current.signal.aborted) return
      hold(player, URL.createObjectURL(new Blob([bytes], { type: 'audio/mp4' })))
    } catch {
      if (current.signal.aborted) return
      download.current = null
      return setState('failed')
    }
    download.current = null
    if (latest === player) play(player)
    else setState('idle')
  }

  const word = state === 'playing' ? 'Pause' : state === 'loading' ? 'Loading' : 'Play'
  return (
    <>
      <audio
        ref={audio} preload="none" onPlay={() => setState('playing')} onPause={stopped} onEnded={stopped}
        onError={() => { if (url.current) fail(audio.current!) }}
      />
      <button type="button" className="plain small" onClick={tap} aria-disabled={state === 'loading'} aria-label={`${word}: ${label}`}>
        {state === 'loading' ? 'Loading…' : <><span aria-hidden="true">{state === 'playing' ? '❚❚' : '▶'}</span> {word}</>}
      </button>
      {state === 'ready' && <p className="soft" role="status">Ready. Tap Play again.</p>}
      {state === 'failed' && <p className="error" role="alert">This voice message could not play here. Please read the written note.</p>}
    </>
  )
}
