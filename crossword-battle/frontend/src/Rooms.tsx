import { useState } from 'react'
import {
  Check,
  Copy,
  DoorOpen,
  Flag,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Trophy,
  UserMinus,
  Users,
  LoaderCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DialogTitle } from '@/components/ui/dialog'
import { Avatar } from './Avatars'
import { LevelPicker } from './Difficulty'
import { type Game, type Action, newCode } from './game'

export function JoinRoom({ game, invite, close }: { game: Game; invite: string; close: () => void }) {
  const [create, setCreate] = useState(!invite)
  const [name, setName] = useState(localStorage.getItem('name') || '')
  const [code, setCode] = useState(invite)
  const [hostOnly, setHostOnly] = useState(false)
  const [difficulty, setDifficulty] = useState(game.state.difficulty)
  return (
    <>
      <DialogTitle>Play with friends</DialogTitle>
      <div className="tabs">
        <Button aria-pressed={create} onClick={() => setCreate(true)}>
          Create room
        </Button>
        <Button aria-pressed={!create} onClick={() => setCreate(false)}>
          Join room
        </Button>
      </div>
      <form
        className="grid gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim() || (!create && code.length !== 6)) return
          localStorage.setItem('name', name.trim())
          const password = create
            ? String(new FormData(e.currentTarget).get('adminPassword') ?? '')
            : undefined
          game.join(create ? newCode() : code, name.trim(), create, create && hostOnly, password, difficulty)
          close()
        }}
      >
        <label>
          Your name
          <Input
            placeholder="Enter a nickname"
            autoComplete="username"
            required
            maxLength={18}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {create ? (
          <>
            <LevelPicker value={difficulty} choose={setDifficulty} />
            <label>
              Admin password
              <Input
                name="adminPassword"
                type="password"
                autoComplete="current-password"
                placeholder="Required to create a room"
                required
                maxLength={128}
              />
            </label>
            <label className="check">
              <input type="checkbox" checked={hostOnly} onChange={(e) => setHostOnly(e.target.checked)} />{' '}
              Host only, without playing
            </label>
          </>
        ) : (
          <label>
            Room code
            <Input
              required
              placeholder="6 characters"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            />
          </label>
        )}
        {create && (
          <p>Share a link and start when 2–4 players are ready. Keep this tab open to manage the room.</p>
        )}
        <Button type="submit" className="main-btn" disabled={!name.trim() || (!create && code.length !== 6)}>
          <Users /> {create ? 'Create room' : 'Join room'}
        </Button>
      </form>
    </>
  )
}

export function Lobby({ game }: { game: Game }) {
  const [copied, setCopied] = useState(false)
  const [fallback, setFallback] = useState('')
  const { code, players, difficulty } = game.state
  return (
    <section className="center-panel lobby">
      <Users size={32} />
      <h2>Waiting for players</h2>
      <p>Invite friends with this room code or link.</p>
      <strong>{code}</strong>
      <Button
        className="secondary-btn"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(location.href)
            setCopied(true)
            setTimeout(() => setCopied(false), 2200)
          } catch {
            setFallback(location.href)
          }
        }}
      >
        {copied ? <Check /> : <Copy />}
        {copied ? 'Link copied' : 'Copy invite link'}
      </Button>
      {fallback && (
        <Input value={fallback} readOnly onFocus={(e) => e.target.select()} aria-label="Invite link" />
      )}
      {game.admin ? (
        <LevelPicker
          value={difficulty}
          choose={(level) => {
            if (level !== difficulty) game.send({ type: 'admin', action: 'new', difficulty: level })
          }}
        />
      ) : (
        <p>
          Difficulty: <b className="capitalize">{difficulty}</b>
        </p>
      )}
      <p>{players.filter((p) => p.online).length} / 4 online · 2 players minimum</p>
      {game.admin ? (
        <Button
          className="main-btn"
          disabled={players.filter((p) => p.online).length < 2}
          onClick={() => game.send({ type: 'admin', action: 'start' })}
        >
          <Play />
          Start game
        </Button>
      ) : (
        <p>Waiting for the host to start…</p>
      )}
    </section>
  )
}

export function Connection({ game }: { game: Game }) {
  return (
    <section className="center-panel">
      <LoaderCircle className="animate-spin" />
      <h2>Connecting…</h2>
      <Button className="secondary-btn" onClick={game.leave}>
        Cancel
      </Button>
    </section>
  )
}

export function Controls({
  game,
  close,
  changeLevel,
}: {
  game: Game
  close: () => void
  changeLevel: () => void
}) {
  const {
    state: { code, round, phase, players },
    you,
    admin,
  } = game
  const [confirm, setConfirm] = useState<{ text: string; action: Action | 'leave'; id?: string }>()
  function act(action: Action | 'leave', playerId?: string) {
    if (action === 'leave') game.leave()
    else game.send({ type: 'admin', action, playerId })
    close()
  }
  if (confirm)
    return (
      <>
        <DialogTitle>{confirm.text}?</DialogTitle>
        <p>
          {confirm.action === 'leave'
            ? 'You’ll return to practice mode. Keep the room code to rejoin from this tab.'
            : 'This will affect the current game for everyone.'}
        </p>
        <Button className="main-btn" onClick={() => act(confirm.action, confirm.id)}>
          Confirm
        </Button>
        <Button className="secondary-btn" onClick={() => setConfirm(undefined)}>
          Cancel
        </Button>
      </>
    )
  return (
    <>
      <DialogTitle>{code ? (admin ? 'Host controls' : 'Game room') : 'Practice game'}</DialogTitle>
      <p>
        {code
          ? `Room ${code} · Round ${round}`
          : 'Play against three bots. Restart to clear the board or pick a new crossword to change difficulty.'}
      </p>
      {admin && (
        <div className="controls">
          {phase === 'playing' && (
            <Button onClick={() => act('pause')}>
              <Pause /> Pause game
            </Button>
          )}
          {phase === 'paused' && (
            <Button onClick={() => act('resume')}>
              <Play /> Resume game
            </Button>
          )}
          {phase !== 'lobby' && (
            <Button onClick={() => setConfirm({ text: 'Restart this crossword', action: 'restart' })}>
              <RotateCcw /> Restart game
            </Button>
          )}
          <Button onClick={changeLevel}>
            <RefreshCw /> New crossword · Difficulty
          </Button>
          {code && phase !== 'lobby' && (
            <Button
              onClick={() => setConfirm({ text: 'Reset scores and keep solved words', action: 'reset' })}
            >
              <Trophy /> Reset scores
            </Button>
          )}
          {['playing', 'paused'].includes(phase) && (
            <Button onClick={() => setConfirm({ text: 'End the game and reveal answers', action: 'reveal' })}>
              <Flag /> End & reveal answers
            </Button>
          )}
        </div>
      )}
      {code && (
        <>
          {admin && players.some((p) => p.id !== you) && (
            <div>
              <h3>Manage players</h3>
              {players
                .filter((p) => p.id !== you)
                .map((p) => (
                  <div className="row" key={p.id}>
                    <Avatar seat={p.seat} />
                    <span>{p.name}</span>
                    <Button
                      variant="ghost"
                      title="Remove player"
                      aria-label={`Remove ${p.name}`}
                      onClick={() => setConfirm({ text: `Remove ${p.name}`, action: 'kick', id: p.id })}
                    >
                      <UserMinus />
                    </Button>
                  </div>
                ))}
            </div>
          )}
          <Button
            className="secondary-btn"
            onClick={() => setConfirm({ text: 'Leave room', action: 'leave' })}
          >
            <DoorOpen /> Leave room
          </Button>
        </>
      )}
    </>
  )
}

export function Results({ game, close }: { game: Game; close: () => void }) {
  const { players, board, code } = game.state
  const [difficulty, setDifficulty] = useState(game.state.difficulty)
  const sorted = [...players].sort((a, b) => b.score - a.score)
  const winners = sorted.filter((p) => p.score === sorted[0].score)
  return (
    <>
      <DialogTitle>
        {!sorted[0]?.score
          ? 'Round complete'
          : winners.length > 1
            ? 'It’s a tie!'
            : sorted[0].id === game.you
              ? 'You win!'
              : `${sorted[0].name} wins!`}
      </DialogTitle>
      <div>
        {sorted.map((p) => (
          <div key={p.id} className="row" style={{ color: `var(--p${p.seat})` }}>
            <Avatar seat={p.seat} />
            <span>{p.name}</span> {p.score} {p.score === 1 ? 'word' : 'words'}
          </div>
        ))}
      </div>
      {game.admin && <LevelPicker value={difficulty} choose={setDifficulty} />}
      {game.admin && (
        <Button
          className="main-btn"
          onClick={() => {
            game.send({ type: 'admin', action: 'new', difficulty })
            close()
          }}
        >
          {code ? 'New crossword' : 'Play again'}
        </Button>
      )}
      <Button className="secondary-btn" onClick={close}>
        View solved board
      </Button>
      <h3>Review vocabulary</h3>
      {board.entries.map((e) => (
        <article key={e.id}>
          <b>{e.answer}</b> · {e.translation}
          <p>{e.example}</p>
        </article>
      ))}
    </>
  )
}

export function Help() {
  return (
    <>
      <DialogTitle>How to play</DialogTitle>
      <p>
        Race to solve English clues. Each correct word earns one point. Most points after 10 minutes or a full
        board wins.
      </p>
      <h3>Difficulty</h3>
      <p>
        Choose Beginner, Middle or Advanced above the board. Each level has its own vocabulary. In a room,
        only the host can change the level.
      </p>
      <h3>Choose a clue</h3>
      <p>
        Tap a square or use the arrows under the board. Tap an intersection twice or press Space to change
        direction.
      </p>
      <h3>Claim the word</h3>
      <p>
        Type your answer and press Enter or Submit. Only you see your draft. A wrong answer locks guesses for
        three seconds.
      </p>
      <h3>Play together</h3>
      <p>
        The first correct answer received by the room wins the word. Two colors on a square mean two players
        share that crossing. Tap a player card to review their words.
      </p>
      <p>
        Practice with bots, or choose Play with friends for a private room. The room creator can manage the
        game from the settings menu.
      </p>
    </>
  )
}
