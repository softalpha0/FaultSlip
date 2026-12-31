'use client'
import { useEffect, useRef, useState } from 'react'

/** Plays only when tapped, and nothing is downloaded before that. */
export function VoicePlayer({ src, label }: { src: string; label: string }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const player = audio.current
    return () => player?.pause()
  }, [])

  function toggle() {
    const player = audio.current!
    if (playing) return player.pause()
    for (const other of document.querySelectorAll('audio')) if (other !== player) other.pause()
    if (failed) player.load()
    setFailed(false)
    player.play().catch((error: Error) => { if (error.name !== 'AbortError') setFailed(true) })
  }
  return (
    <>
      <audio
        ref={audio} src={src} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)} onError={() => { setPlaying(false); setFailed(true) }}
      />
      <button type="button" className="plain small" onClick={toggle} aria-label={`${playing ? 'Pause' : 'Play'}: ${label}`}>
        <span aria-hidden="true">{playing ? '❚❚' : '▶'}</span> {playing ? 'Pause' : 'Play'}
      </button>
      {failed && <p className="error" role="alert">This voice message could not play here. Please read the written note.</p>}
    </>
  )
}
