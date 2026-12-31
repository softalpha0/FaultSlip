'use client'
import { VOICE_BITS_PER_SECOND, VOICE_MAX_BYTES, VOICE_MAX_SECONDS, voiceSecondsAt } from '@faultslip/core'
import { useEffect, useRef, useState } from 'react'
import { type Errors, Problem } from './fields'
import { VoicePlayer } from './voice-player'

// AAC in MP4 plays on every phone, so it comes first. Opus in MP4 is for a phone that can't make AAC.
const TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4;codecs=opus', 'audio/mp4']
const WITHOUT = 'You can still save the fault without a voice message.'
const clock = (seconds: number) => `0:${String(Math.floor(seconds)).padStart(2, '0')}`

function supportedType() {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return undefined
  return TYPES.find((type) => MediaRecorder.isTypeSupported(type))
}

/** One optional voice message in a form. `saved` is the address of the one a draft already has. */
export function useVoice(saved?: string) {
  const [state, setState] = useState<'idle' | 'asking' | 'recording'>('idle')
  const [made, setMade] = useState<{ blob: Blob; url: string } | null>(null)
  const [removed, setRemoved] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [limit, setLimit] = useState(VOICE_MAX_SECONDS)
  const [problem, setProblem] = useState('')
  const here = useRef(true)
  const end = useRef(() => {})

  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url) }, [made])

  // Leaving the page, or switching to another app, turns the microphone off.
  useEffect(() => {
    here.current = true
    const leave = () => end.current()
    const hide = () => { if (document.hidden) leave() }
    addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', hide)
    return () => {
      here.current = false
      leave()
      removeEventListener('pagehide', leave)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])

  async function record() {
    setProblem('')
    const mimeType = supportedType()
    if (!mimeType) return setProblem(`This phone can’t record here. ${WITHOUT}`)
    setState('asking')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
    } catch (error) {
      setState('idle')
      const refused = (error as Error).name === 'NotAllowedError'
      return setProblem(`${refused ? 'The microphone was not allowed.' : 'No microphone could be used.'} ${WITHOUT}`)
    }
    const release = () => { for (const track of stream.getTracks()) track.stop() }
    // The page may have been left while the phone was asking.
    if (!here.current || document.hidden) {
      release()
      return setState('idle')
    }
    try {
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: VOICE_BITS_PER_SECOND })
      const parts: Blob[] = []
      const started = performance.now()
      const length = () => (performance.now() - started) / 1000
      let lasted = 0
      const timer = setInterval(() => {
        // Known only once it is recording: before that, Chrome repeats the rate it was asked for.
        const most = voiceSecondsAt(recorder.audioBitsPerSecond)
        setLimit(most)
        setSeconds(Math.min(most, length()))
        if (length() >= most) end.current()
      }, 100)
      end.current = () => {
        end.current = () => {}
        clearInterval(timer)
        lasted = length()
        if (recorder.state !== 'inactive') recorder.stop()
        release()
      }
      recorder.ondataavailable = ({ data }) => parts.push(data)
      recorder.onstop = () => {
        end.current() // the phone can stop it too, for example for a call
        if (!here.current) return
        setState('idle')
        const blob = new Blob(parts, { type: 'audio/mp4' })
        if (lasted < 1 || blob.size === 0) setProblem('That was too short. Record it again.')
        else if (blob.size > VOICE_MAX_BYTES) setProblem('That voice message is too big. Record a shorter one.')
        else setMade({ blob, url: URL.createObjectURL(blob) })
      }
      recorder.start()
      setLimit(voiceSecondsAt(recorder.audioBitsPerSecond))
      setSeconds(0)
      setState('recording')
    } catch {
      end.current()
      release()
      setState('idle')
      setProblem(`Recording did not start. ${WITHOUT}`)
    }
  }
  return {
    state, seconds, limit, problem, record,
    stop: () => end.current(),
    /** Saving waits until the recording is finished. */
    busy: state !== 'idle',
    playing: made?.url ?? (removed ? undefined : saved),
    remove: () => { setMade(null); setRemoved(true) },
    addTo(form: FormData) {
      if (made) form.set('voice', made.blob, 'voice.mp4')
      else if (saved && removed) form.set('voice', 'none')
    },
  }
}

export function VoiceField({ voice, errors }: { voice: ReturnType<typeof useVoice>; errors: Errors }) {
  const { state, seconds, limit, problem, playing } = voice
  return (
    <div role="group" aria-labelledby="voice-label" className="voice-field">
      <strong id="voice-label">Record a voice message (optional)</strong>
      {playing ? (
        <div>
          <VoicePlayer key={playing} src={playing} label="your voice message" />
          <button type="button" className="plain small" onClick={voice.remove}>Delete</button>
        </div>
      ) : (
        <div>
          <button
            type="button" className={`small ${state === 'recording' ? 'stop' : 'plain'}`} disabled={state === 'asking'}
            onClick={state === 'recording' ? voice.stop : voice.record}
          >
            {state === 'recording' ? 'Stop' : state === 'asking' ? 'Waiting for the microphone…' : 'Record'}
          </button>
          {state === 'recording' && <span role="timer">{clock(seconds)} of {clock(limit)}</span>}
        </div>
      )}
      <p className="soft">{state === 'recording' ? 'Recording. Speak now.' : 'It never replaces the photo, the note or the price.'}</p>
      {problem && <p className="error" role="alert">{problem}</p>}
      <Problem id="voice" errors={errors} />
    </div>
  )
}
