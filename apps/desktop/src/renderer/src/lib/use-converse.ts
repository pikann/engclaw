import { useLearningLanguage } from '@/lib/learning-language'
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type {
  AgentConversation,
  AgentEvent,
  PronunciationFinding,
  SpeechSummary,
} from '@engclaw/ipc-contract'
import { classifyMicError, micGuidance, playPcm, Recorder, type MicErrorReason } from '@/lib/audio'
import { converseReducer, initialConverse, localId, worthGrammarCheck } from '@/lib/converse'
import { visibleUserText } from '@/lib/ask-agent'
import { textMatchesAudio } from '@engclaw/pronounce'
import { checkPronunciation, tellFailureOnce } from '@/lib/pronunciation-check'

const MIN_SPEECH_SECONDS = 0.4
const MAX_SPOKEN_CHARS = 1000

export type ConverseNotice = 'noSpeech' | 'speakFailed' | null

/** The recording behind the last thing said. Held in memory only, and only until the next one. */
export interface Spoken {
  /** The message on screen. */
  id: string
  samples: Float32Array
  /** What the speech model first wrote. */
  transcript: string
  /** How well the first transcript fitted the audio (phone error rate), when it was analysed. */
  transcriptRate?: number
}

export interface Editing {
  id: string
  /** The word the learner said was not theirs, chosen from the start. */
  position?: number
  status: 'writing' | 'checking' | 'mismatch' | 'failed'
}

interface Sending {
  text: string
  speech?: SpeechSummary
  unchecked?: boolean
  recording?: Omit<Spoken, 'id'>
  replace?: { id: string; messageId: number }
  /** The learner did not write it (an "Ask the agent" template), so its grammar is not checked. */
  noGrammar?: boolean
}

/** The Converse turn loop: mic -> local ASR -> agent -> local TTS, with barge-in and cancel. */
export function useConverse(platform: string) {
  const language = useLearningLanguage()
  const [state, dispatch] = useReducer(converseReducer, initialConverse)
  const [mic, setMic] = useState<{ reason: MicErrorReason; guidance: string } | null>(null)
  const [needsModels, setNeedsModels] = useState(false)
  const [feedbackOff, setFeedbackOff] = useState(false)
  const [notice, setNotice] = useState<ConverseNotice>(null)
  const [level, setLevel] = useState(0)
  const [conversations, setConversations] = useState<AgentConversation[]>([])
  const [spoken, setSpoken] = useState<Spoken | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const editingRef = useRef(editing)
  editingRef.current = editing
  /** Changes whenever an edit ends, so a check still running is ignored. */
  const editToken = useRef<string | null>(null)
  const mine = useRef<{ stop: () => void } | null>(null)

  const stateRef = useRef(state)
  stateRef.current = state
  const recorder = useRef<Recorder | null>(null)
  const [starting, setStarting] = useState(false)
  const asrId = useRef<string | null>(null)
  const playback = useRef<{ stop: () => void } | null>(null)
  const turnToken = useRef(0)
  const sending = useRef(false)
  const early = useRef<Exclude<AgentEvent, { type: 'tool' }>[]>([])
  /** Grammar checks still running, so they can be stopped with the conversation. */
  const grammarRuns = useRef(new Set<string>())

  const refreshList = useCallback(() => window.engclaw.agent.list().then(setConversations), [])

  const stopSpeaking = useCallback(() => {
    turnToken.current++
    playback.current?.stop()
    playback.current = null
  }, [])

  const speak = useCallback(
    async (text: string) => {
      const mine = ++turnToken.current
      try {
        const res = await window.engclaw.tts.speak({
          text: text.slice(0, MAX_SPOKEN_CHARS),
          language,
        })
        if (turnToken.current !== mine) return
        if (!res.ok) {
          setNotice('speakFailed')
          if (res.code === 'MODEL_MISSING') setNeedsModels(true)
          return dispatch({ type: 'spoken' })
        }
        const h = playPcm(res.samples, res.sampleRate)
        playback.current = h
        await h.done
      } catch {
        if (turnToken.current === mine) setNotice('speakFailed')
      } finally {
        if (turnToken.current === mine) {
          playback.current = null
          dispatch({ type: 'spoken' })
        }
      }
    },
    [language],
  )

  const handleEvent = useCallback(
    (e: Exclude<AgentEvent, { type: 'tool' }>) => {
      dispatch(e)
      if (e.type === 'done') {
        // The learner is correcting what this answers: reading it out would only get in the way.
        if (editingRef.current) dispatch({ type: 'spoken' })
        else void speak(e.text)
        void refreshList()
      }
    },
    [refreshList, speak],
  )

  /**
   * Grammar and wording feedback on a learner message (ENGC-278). Runs beside the reply, never in
   * front of it, and a failure is shown on the message rather than dropped.
   */
  const checkGrammar = useCallback(
    async (id: string, text: string, conversationId: string, messageId?: number) => {
      const said = visibleUserText(text)
      const { grammarFeedback } = await window.engclaw.app.getSettings()
      if (!grammarFeedback || !worthGrammarCheck(said, language)) return
      const requestId = crypto.randomUUID()
      grammarRuns.current.add(requestId)
      dispatch({ type: 'grammar', id, status: 'checking' })
      const res = await window.engclaw.agent
        .grammar({
          requestId,
          text: said,
          language,
          conversationId,
          ...(messageId !== undefined ? { messageId } : {}),
        })
        .catch(() => ({ ok: false as const, code: 'FAILED' as const }))
      grammarRuns.current.delete(requestId)
      if (res.ok) dispatch({ type: 'grammar', id, feedback: res.feedback })
      else if (res.code !== 'CANCELLED')
        dispatch({ type: 'grammar', id, status: 'failed', code: res.code })
    },
    [language],
  )

  const stopGrammar = useCallback(() => {
    for (const requestId of grammarRuns.current) void window.engclaw.agent.grammarCancel(requestId)
    grammarRuns.current.clear()
  }, [])

  const retryGrammar = useCallback(
    (id: string) => {
      const { conversationId, messages } = stateRef.current
      const message = messages.find((m) => m.id === id)
      if (message && conversationId)
        void checkGrammar(id, message.text, conversationId, message.serverId)
    },
    [checkGrammar],
  )

  const closeEdit = useCallback(() => {
    if (editToken.current) void window.engclaw.inference.cancel({ requestId: editToken.current })
    editToken.current = null
    setEditing(null)
  }, [])

  /** Forgets the last recording, when what it belongs to is no longer the latest thing said. */
  /** Releases the microphone, whether it is listening or still opening. */
  const releaseMic = useCallback(() => {
    const rec = recorder.current
    if (!rec) return
    recorder.current = null
    setStarting(false)
    setLevel(0)
    void rec.stop()
    if (stateRef.current.turn === 'listening') dispatch({ type: 'stop-listening' })
  }, [])

  const forget = useCallback(() => {
    releaseMic()
    closeEdit()
    mine.current?.stop()
    setSpoken(null)
  }, [closeEdit, releaseMic])

  useEffect(
    () =>
      window.engclaw.agent.onEvent((e) => {
        if (e.type === 'tool') return
        if (sending.current) early.current.push(e)
        else handleEvent(e)
      }),
    [handleEvent],
  )

  useEffect(() => {
    void refreshList()
    return () => {
      stopSpeaking()
      stopGrammar()
      mine.current?.stop()
      if (editToken.current) void window.engclaw.inference.cancel({ requestId: editToken.current })
      const rec = recorder.current
      recorder.current = null
      void rec?.stop().catch(() => undefined)
      if (asrId.current) void window.engclaw.inference.cancel({ requestId: asrId.current })
      if (stateRef.current.requestId)
        void window.engclaw.agent.cancel({ requestId: stateRef.current.requestId })
    }
  }, [refreshList, stopSpeaking, stopGrammar])

  /**
   * Sends a learner message. A correction changes nothing on screen until it has been accepted,
   * so a refusal leaves the original as it was.
   */
  const deliver = useCallback(
    async ({
      text,
      speech,
      unchecked,
      recording,
      replace,
      noGrammar,
    }: Sending): Promise<boolean> => {
      // A message typed while the microphone was opening replaces what was about to be said.
      releaseMic()
      const id = localId()
      const heard = {
        type: 'heard' as const,
        id,
        text,
        unchecked,
        findings: speech?.findings,
        ...(replace ? { replaces: replace.id, edited: true } : {}),
      }
      if (!replace) {
        forget()
        dispatch(heard)
      }
      sending.current = true
      early.current = []
      const res = await window.engclaw.agent.send({
        ...(stateRef.current.conversationId
          ? { conversationId: stateRef.current.conversationId }
          : {}),
        text,
        ...(speech ? { speech } : {}),
        ...(replace ? { replaceMessageId: replace.messageId } : {}),
      })
      if (!res.ok) {
        sending.current = false
        if (!replace) dispatch({ type: 'send-failed', code: res.code })
        return false
      }
      if (replace) {
        closeEdit()
        mine.current?.stop()
        dispatch(heard)
      }
      setSpoken(recording ? { id, ...recording } : null)
      dispatch({
        type: 'sent',
        conversationId: res.conversationId,
        requestId: res.requestId,
        messageId: res.messageId,
      })
      sending.current = false
      const buffered = early.current
      early.current = []
      for (const e of buffered) handleEvent(e)
      if (!noGrammar) void checkGrammar(id, text, res.conversationId, res.messageId)
      return true
    },
    [handleEvent, forget, closeEdit, checkGrammar, releaseMic],
  )

  const submit = useCallback(
    (text: string, opts: { learnerWrote?: boolean } = {}) =>
      deliver({ text, noGrammar: opts.learnerWrote === false }),
    [deliver],
  )

  const finishListening = useCallback(async () => {
    const rec = recorder.current
    recorder.current = null
    setLevel(0)
    if (!rec) return
    const clip = await rec.stop()
    if (clip.seconds < MIN_SPEECH_SECONDS) {
      setNotice('noSpeech')
      return dispatch({ type: 'stop-listening' })
    }
    const id = crypto.randomUUID()
    asrId.current = id
    dispatch({ type: 'transcribing' })
    const res = await window.engclaw.inference
      .transcribe({ requestId: id, audio: clip.samples, language })
      .catch(() => null)
    if (asrId.current !== id) return
    if (!res || !res.ok) {
      asrId.current = null
      if (res && res.code === 'MODEL_MISSING') setNeedsModels(true)
      return dispatch({ type: 'send-failed', code: 'FAILED' })
    }
    const text = res.value.text.trim()
    if (text === '') {
      asrId.current = null
      setNotice('noSpeech')
      return dispatch({ type: 'stop-listening' })
    }
    // Mandarin is scored from its transcript alone, so there is nothing to analyse here.
    let check = null
    if (language === 'en') {
      const { pronunciationFeedback } = await window.engclaw.app.getSettings()
      check = await checkPronunciation(
        () =>
          window.engclaw.inference.analyze({
            requestId: id,
            audio: clip.samples,
            text,
            language,
            soundScores: true,
          }),
        { level: pronunciationFeedback },
      )
    }
    // Cancelled while analysing: nothing is sent.
    if (asrId.current !== id) return
    asrId.current = null
    if (check) setFeedbackOff(check.problem === 'models')
    await deliver({
      text,
      speech: check?.speech,
      unchecked: check?.problem === 'failed' && tellFailureOnce(),
      recording: {
        samples: clip.samples,
        transcript: text,
        transcriptRate: check?.result?.differences.phoneme_error_rate,
      },
    })
  }, [deliver, language])

  const startListening = useCallback(async () => {
    closeEdit()
    mine.current?.stop()
    stopSpeaking()
    if (stateRef.current.turn === 'speaking') dispatch({ type: 'interrupt' })
    setMic(null)
    setNotice(null)
    const { silenceAutoStop } = await window.engclaw.app.getSettings()
    const rec = new Recorder({
      silenceAutoStop,
      onLevel: setLevel,
      onAutoStop: () => void finishListening(),
    })
    // One microphone at a time: a second press while it is still opening does nothing.
    if (recorder.current) return
    recorder.current = rec
    setStarting(true)
    try {
      await rec.start()
    } catch (err) {
      if (recorder.current !== rec) return
      recorder.current = null
      setStarting(false)
      const reason = classifyMicError(err)
      setMic({ reason, guidance: micGuidance(reason, platform) })
      return dispatch({ type: 'stop-listening' })
    }
    if (recorder.current !== rec) return
    setStarting(false)
    dispatch({ type: 'listen' })
  }, [finishListening, platform, stopSpeaking, closeEdit])

  const cancel = useCallback(() => {
    const s = stateRef.current
    releaseMic()
    if (s.turn === 'listening') return
    if (s.requestId) void window.engclaw.agent.cancel({ requestId: s.requestId })
    else if (asrId.current) {
      void window.engclaw.inference.cancel({ requestId: asrId.current })
      asrId.current = null
      dispatch({ type: 'stop-listening' })
    }
  }, [releaseMic])

  const interrupt = useCallback(() => {
    stopSpeaking()
    dispatch({ type: 'interrupt' })
  }, [stopSpeaking])

  /** Opens the editor on the last thing said; the reply being spoken falls silent. */
  const startEdit = useCallback(
    (id: string, position?: number) => {
      releaseMic()
      mine.current?.stop()
      if (stateRef.current.turn === 'speaking') interrupt()
      setEditing({ id, position, status: 'writing' })
    },
    [interrupt, releaseMic],
  )

  /** Replaces the message being edited, after stopping any reply to it. */
  const replaceWith = useCallback(
    async (text: string, speech?: SpeechSummary): Promise<void> => {
      const target = editingRef.current
      const message = stateRef.current.messages.find((m) => m.id === target?.id)
      if (!target || message?.serverId === undefined || !spoken) return
      const requestId = stateRef.current.requestId
      if (requestId) await window.engclaw.agent.cancel({ requestId })
      if (editingRef.current?.id !== target.id) return
      stopSpeaking()
      const sent = await deliver({
        text,
        speech,
        recording: {
          samples: spoken.samples,
          transcript: spoken.transcript,
          transcriptRate: spoken.transcriptRate,
        },
        replace: { id: target.id, messageId: message.serverId },
      })
      if (!sent) setEditing({ ...target, status: 'failed' })
    },
    [spoken, deliver, stopSpeaking],
  )

  /** Checks the same recording against what the learner says they meant, then replaces. */
  const applyEdit = useCallback(
    async (text: string): Promise<void> => {
      const target = editingRef.current
      const message = stateRef.current.messages.find((m) => m.id === target?.id)
      if (!target || !message || !spoken) return
      if (text === message.text) return closeEdit()
      const id = crypto.randomUUID()
      editToken.current = id
      setEditing({ ...target, status: 'checking' })
      // Mandarin has nothing to check against: only the text changes.
      if (language !== 'en') return replaceWith(text)
      const { pronunciationFeedback } = await window.engclaw.app.getSettings()
      const check = await checkPronunciation(
        () =>
          window.engclaw.inference.analyze({
            requestId: id,
            audio: spoken.samples,
            text,
            language,
            soundScores: true,
          }),
        {
          level: pronunciationFeedback,
          corrected: { transcriptRate: spoken.transcriptRate, transcript: spoken.transcript },
        },
      )
      if (editToken.current !== id) return
      editToken.current = null
      setFeedbackOff(check.problem === 'models')
      if (check.problem === 'failed') return setEditing({ ...target, status: 'failed' })
      if (
        check.result &&
        !textMatchesAudio(check.result.differences.phoneme_error_rate, spoken.transcriptRate)
      )
        return setEditing({ ...target, status: 'mismatch' })
      await replaceWith(text, check.speech)
    },
    [spoken, language, closeEdit, replaceWith],
  )

  const editText = useCallback(() => {
    setEditing((e) => (e ? { ...e, status: 'writing' } : e))
  }, [])

  /** Saves what the learner answered about the marked words of a message. */
  const setFindings = useCallback((id: string, findings: PronunciationFinding[]) => {
    const { conversationId, messages } = stateRef.current
    const messageId = messages.find((m) => m.id === id)?.serverId
    dispatch({ type: 'findings', id, findings })
    if (conversationId && messageId !== undefined)
      void window.engclaw.agent.findings({ conversationId, messageId, findings })
  }, [])

  /** Stops the playback of the learner's own recording. */
  const stopMine = useCallback(() => mine.current?.stop(), [])

  const playMine = useCallback(() => {
    if (!spoken) return
    mine.current?.stop()
    stopSpeaking()
    if (stateRef.current.turn === 'speaking') dispatch({ type: 'interrupt' })
    mine.current = playPcm(spoken.samples, 16000)
  }, [spoken, stopSpeaking])

  const open = useCallback(
    async (conversationId: string) => {
      stopSpeaking()
      stopGrammar()
      forget()
      const messages = await window.engclaw.agent.messages({ conversationId })
      dispatch({ type: 'load', conversationId, messages })
    },
    [stopSpeaking, stopGrammar, forget],
  )

  const reset = useCallback(() => {
    stopSpeaking()
    stopGrammar()
    forget()
    dispatch({ type: 'reset' })
    setNotice(null)
  }, [stopSpeaking, stopGrammar, forget])

  return {
    state,
    mic,
    notice,
    level,
    needsModels,
    setNeedsModels,
    feedbackOff,
    setFeedbackOff,
    conversations,
    sendText: submit,
    starting,
    startListening,
    finishListening,
    cancel,
    interrupt,
    open,
    reset,
    spoken,
    editing,
    startEdit,
    closeEdit,
    editText,
    applyEdit,
    sendEditPlain: replaceWith,
    setFindings,
    retryGrammar,
    playMine,
    stopMine,
    stopSpeaking,
  }
}
