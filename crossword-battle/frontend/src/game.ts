import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { ClientMessage, Difficulty, GameState, ServerMessage } from '../../server/protocol'
import intro from './practice.json'
import training from './training.json'

export type Action = Extract<ClientMessage, { type: 'admin' }>['action']
export type Session = { code: string; name: string; token: string; hostOnly: boolean }
const duration = 600000
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export function newCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => alphabet[x % 32]).join('')
}

export function sessionFor(code: string): Session | null {
  const saved = sessionStorage.getItem(`battle:${code}`)
  return saved ? JSON.parse(saved) : null
}

function savedDifficulty(): Difficulty {
  const level = localStorage.getItem('practiceDifficulty')
  return level === 'beginner' || level === 'middle' ? level : 'advanced'
}

function puzzleFor(state: GameState) {
  if (state.board.id === intro.id) return intro
  return training[state.difficulty].find((board) => board.id === state.board.id)!
}

export function practice(
  round = 1,
  difficulty = savedDifficulty(),
  puzzle = difficulty === 'advanced' ? intro : training[difficulty][0],
): GameState {
  // The first sample is already in progress so the ownership rules are visible.
  const warmup: Record<string, string> =
    round === 1 && puzzle === intro ? { '3d': '1', '16a': '2', '19a': '3' } : {}
  return {
    round,
    difficulty,
    phase: 'playing',
    remainingMs: duration,
    endsAt: 0,
    code: '',
    players: ['You', 'Luna', 'Milo', 'Sunny'].map((name, seat) => ({
      id: String(seat),
      seat,
      name,
      online: true,
      selection: null,
      score: Object.values(warmup).filter((id) => id === String(seat)).length,
    })),
    board: {
      ...puzzle,
      entries: puzzle.entries.map((e) => ({
        ...e,
        direction: e.direction as 'across' | 'down',
        length: e.answer.length,
        owner: warmup[e.id],
        answer: warmup[e.id] ? e.answer : undefined,
      })),
    },
  }
}

function end(state: GameState): GameState {
  const puzzle = puzzleFor(state)
  return {
    ...state,
    phase: 'finished',
    board: {
      ...state.board,
      entries: state.board.entries.map((e, i) => ({ ...e, answer: puzzle.entries[i].answer })),
    },
  }
}

function award(state: GameState, id: string, player: string): GameState {
  const puzzle = puzzleFor(state)
  const entries = state.board.entries.map((e, i) =>
    e.id === id ? { ...e, owner: player, answer: puzzle.entries[i].answer } : e,
  )
  const updated = {
    ...state,
    board: { ...state.board, entries },
    players: state.players.map((p) => (p.id === player ? { ...p, score: p.score + 1 } : p)),
  }
  return entries.every((e) => e.owner) ? end(updated) : updated
}

let audio: AudioContext | undefined
export function sound(notes: number[]) {
  if (localStorage.getItem('muted') || !window.AudioContext) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume()
  notes.forEach((freq, i) => {
    const ctx = audio!
    const osc = ctx.createOscillator(),
      gain = ctx.createGain()
    const t = ctx.currentTime + i * 0.09
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.05, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + 0.3)
  })
}

type Connection = { session: Session; create: boolean; difficulty?: Difficulty }
export function useGame() {
  const [state, setState] = useState(() => practice())
  const [you, setYou] = useState<string | null>('0')
  const [admin, setAdmin] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [penalty, setPenalty] = useState(0)
  const [now, setNow] = useState(Date.now)
  const [connection, connect] = useState<Connection | null>(() => {
    const session = sessionFor(new URLSearchParams(location.search).get('room') || '')
    return session ? { session, create: false } : null
  })
  const socket = useRef<WebSocket | null>(null)
  // One handshake only. Never put the password into the saved room session.
  const hostPassword = useRef<string | undefined>(undefined)
  const botStep = useRef(0)
  const tick = useEffectEvent(() => {
    const time = Date.now()
    setNow(time)
    if (connection || !state.endsAt || state.phase !== 'playing') return
    const leftMs = state.endsAt - time
    if (leftMs <= 0) {
      setState(end(state))
      return
    }
    const step = Math.floor((duration - leftMs) / 42000)
    if (step <= botStep.current) return
    botStep.current = step
    const left = state.board.entries.filter((e) => !e.answer)
    if (left.length) setState(award(state, left[(step * 7) % left.length].id, String((step % 3) + 1)))
  })
  useEffect(() => {
    const timer = setInterval(tick, 250)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => setError(''), 4800)
    return () => clearTimeout(timer)
  }, [error])

  const remaining =
    state.phase === 'playing' && state.endsAt
      ? Math.min(duration, Math.max(0, state.endsAt - now))
      : state.remainingMs

  function leave() {
    hostPassword.current = undefined
    connect(null)
    history.replaceState(null, '', location.pathname)
    setState(practice())
    setAdmin(true)
    setYou('0')
    setBusy(false)
    setPenalty(0)
    botStep.current = 0
  }
  useEffect(() => {
    if (!connection) return
    const { session, difficulty } = connection
    let create = connection.create,
      disposed = false,
      retries = 0
    let round = 0,
      clockOffset = 0
    let retry: ReturnType<typeof setTimeout>
    function open() {
      setBusy(true)
      const base = import.meta.env.VITE_GAME_SERVER || location.origin.replace(/^http/, 'ws')
      const ws = new WebSocket(`${base}/ws/${session.code}`)
      socket.current = ws
      const timeout = setTimeout(() => ws.close(), 8000)
      ws.onopen = () => {
        if (disposed) return
        ws.send(
          JSON.stringify({
            type: 'join',
            ...session,
            create,
            difficulty: create ? difficulty : undefined,
            adminPassword: create ? hostPassword.current : undefined,
          }),
        )
      }
      ws.onmessage = (ev) => {
        if (disposed) return
        const msg: ServerMessage = JSON.parse(ev.data)
        if (msg.type === 'state') {
          hostPassword.current = undefined
          clearTimeout(timeout)
          if (create || location.search !== `?room=${session.code}`)
            history.replaceState(null, '', `?room=${session.code}`)
          sessionStorage.setItem(`battle:${session.code}`, JSON.stringify(session))
          create = false
          retries = 0
          // Use the room's remaining duration even if a device's clock is wrong.
          const received = Date.now()
          if (round !== msg.state.round) setPenalty(0)
          round = msg.state.round
          if (msg.state.phase === 'playing') {
            clockOffset = received + msg.state.remainingMs - msg.state.endsAt
            msg.state.endsAt += clockOffset
          }
          setNow(received)
          setBusy(false)
          setState(msg.state)
          setAdmin(msg.admin)
          setYou(msg.you)
        } else if (msg.type === 'error') {
          setError(msg.message)
          if (msg.fatal) {
            disposed = true
            sessionStorage.removeItem(`battle:${session.code}`)
            leave()
          }
        } else {
          setPenalty(msg.until + clockOffset)
          sound([220, 165])
        }
      }
      ws.onclose = () => {
        clearTimeout(timeout)
        if (disposed) return
        setBusy(true)
        if (++retries > 4) {
          setError('Could not connect. Check your connection and rejoin the room.')
          leave()
        } else retry = setTimeout(open, 600 * retries)
      }
    }
    open()
    return () => {
      disposed = true
      clearTimeout(retry)
      socket.current?.close()
    }
  }, [connection])

  function send(message: ClientMessage) {
    if (connection) {
      if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message))
      return
    }
    const time = Date.now()
    if (message.type === 'admin') {
      switch (message.action) {
        case 'pause':
          setState({
            ...state,
            phase: 'paused',
            remainingMs: state.endsAt ? Math.max(0, state.endsAt - time) : duration,
          })
          break
        case 'resume':
          setState({ ...state, phase: 'playing', endsAt: time + state.remainingMs })
          break
        case 'new':
        case 'restart': {
          const difficulty = message.difficulty ?? state.difficulty
          const pack = training[difficulty]
          const index = pack.findIndex((board) => board.id === state.board.id)
          const puzzle = message.action === 'restart' ? puzzleFor(state) : pack[(index + 1) % pack.length]
          botStep.current = 0
          setPenalty(0)
          localStorage.setItem('practiceDifficulty', difficulty)
          setState(practice(state.round + 1, difficulty, puzzle))
          break
        }
        case 'reveal':
        case 'end':
          setState(end(state))
          break
      }
    } else if (state.phase === 'playing') {
      const playing = state.endsAt ? state : { ...state, endsAt: time + duration }
      if (message.type === 'guess' && time >= penalty) {
        if (state.board.entries.some((e) => e.id === message.id && e.owner)) return
        if (puzzleFor(state).entries.some((e) => e.id === message.id && e.answer === message.answer)) {
          setState(award(playing, message.id, '0'))
          return
        }
        setPenalty(time + 3000)
        sound([220, 165])
      }
      if (!state.endsAt) setState(playing)
    }
  }
  function join(
    code: string,
    name: string,
    create: boolean,
    hostOnly: boolean,
    password?: string,
    difficulty?: Difficulty,
  ) {
    hostPassword.current = create ? password : undefined
    setError('')
    setPenalty(0)
    const token = crypto.randomUUID().replaceAll('-', '')
    connect({ session: (!create && sessionFor(code)) || { code, token, name, hostOnly }, create, difficulty })
  }
  return {
    state,
    you,
    admin,
    send,
    error,
    busy,
    leave,
    join,
    seconds: Math.ceil(remaining / 1000),
    cooldown: Math.max(0, Math.min(3, Math.ceil((penalty - now) / 1000))),
  }
}
export type Game = ReturnType<typeof useGame>
