import { useEffect, useState } from 'react'
import {
  CircleHelp,
  Clock3,
  Crown,
  Pause,
  Play,
  Settings,
  UserRoundPlus,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useGame, sessionFor, sound, type Game } from './game'
import { Connection, Controls, Help, JoinRoom, Lobby, Results } from './Rooms'
import { Crossword } from './Crossword'
import { ChangeLevel, Mode } from './Difficulty'
import { Avatar } from './Avatars'
import { Night } from './Night'
import './arena.css'

type Panel = 'join' | 'help' | 'settings' | 'results' | 'level' | number | null
const invite = new URLSearchParams(location.search).get('room')?.toUpperCase() || ''

function Card({ game, seat, onClick }: { game: Game; seat: number; onClick: () => void }) {
  const {
    state: { players, board, code },
    you,
  } = game
  const player = players.find((p) => p.seat === seat)
  if (!player)
    return (
      <div className="player empty" data-seat={seat}>
        <UserRoundPlus /> {game.state.phase === 'lobby' ? 'Open seat' : 'Not playing'}
      </div>
    )
  const mine = player.id === you
  const words = board.entries.filter((e) => e.owner === player.id)
  const leader = players.every((p) => p === player || p.score < player.score) && player.score > 0
  return (
    <button
      className={`player ${mine ? 'mine' : ''}`}
      data-seat={seat}
      onClick={onClick}
      title={`${player.name} · View words`}
    >
      {leader && <Crown className="crown" fill="#ffcd44" />}
      <div className="identity">
        <div className="portrait">
          <Avatar seat={seat} />
          <i className={player.online ? 'online' : ''} />
        </div>
        <div className="player-text">
          <div className="name">
            <strong>{player.name}</strong>
            {((!code && !mine) || (code && mine)) && <small>{code ? 'YOU' : 'BOT'}</small>}
          </div>
          <div className="score">
            <b>{player.score}</b> {player.score === 1 ? 'word' : 'words'}
          </div>
        </div>
      </div>
      <div className="claimed-words">
        {words.length ? (
          <>
            <span>{words[words.length - 1].answer}</span>
            {words.length > 1 && <b>+{words.length - 1}</b>}
          </>
        ) : (
          <em>No words yet</em>
        )}
      </div>
    </button>
  )
}

function App() {
  const game = useGame()
  const {
    state: { code, phase, round, players, board },
    admin,
    seconds,
    send,
  } = game
  const [activePanel, setPanel] = useState<Panel>(() => (invite && !sessionFor(invite) ? 'join' : null))
  const [reviewed, setReviewed] = useState('')
  const roundKey = `${code}:${round}`
  const panel = phase === 'finished' && reviewed !== roundKey ? 'results' : activePanel
  const [muted, setMuted] = useState(!!localStorage.getItem('muted'))
  const player = players.find((p) => p.seat === panel)
  const solved = board.entries.filter((e) => e.owner).length
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  useEffect(() => {
    if (phase === 'finished') sound([392, 523, 659, 784])
  }, [phase])
  function close() {
    if (panel === 'results') setReviewed(roundKey)
    if (!code && panel === 'join') history.replaceState(null, '', location.pathname)
    setPanel(null)
  }
  function toggleSound() {
    if (muted) {
      localStorage.removeItem('muted')
      sound([523, 659])
    } else localStorage.setItem('muted', '1')
    setMuted(!muted)
  }
  return (
    <main>
      <Night />
      <header>
        <h1>
          <img src="/favicon.svg" alt="" />
          Crossword<span>Battle</span>
        </h1>
        <div className="tools">
          <Button
            variant="ghost"
            size="icon"
            aria-label={muted ? 'Turn sound on' : 'Mute sound'}
            title={muted ? 'Turn sound on' : 'Mute sound'}
            onClick={toggleSound}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="How to play"
            title="How to play"
            onClick={() => setPanel('help')}
          >
            <CircleHelp />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Game settings"
            title="Game settings"
            onClick={() => setPanel('settings')}
          >
            <Settings />
          </Button>
          <Button
            className="main-btn invite"
            aria-label={code ? `Room ${code}` : 'Play with friends'}
            onClick={() => setPanel(code ? 'settings' : 'join')}
          >
            <Users />{' '}
            {code ? (
              <span className="room-code">{code}</span>
            ) : (
              <>
                <span>Play with friends</span>
                <small>Play</small>
              </>
            )}
          </Button>
        </div>
      </header>
      <section className="arena">
        {[0, 1, 2, 3].map((seat) => (
          <Card key={seat} seat={seat} game={game} onClick={() => setPanel(seat)} />
        ))}
        <div className="center">
          {game.busy ? (
            <Connection game={game} />
          ) : phase === 'lobby' ? (
            <Lobby game={game} />
          ) : (
            <>
              <div className="status">
                <Mode game={game} open={() => setPanel('level')} />
                <div className={'clock' + (seconds <= 30 ? ' hurry' : '')}>
                  <Clock3 />
                  {time}
                  {admin && phase !== 'finished' && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={phase === 'paused' ? 'Resume' : 'Pause'}
                      onClick={() => send({ type: 'admin', action: phase === 'paused' ? 'resume' : 'pause' })}
                    >
                      {phase === 'paused' ? <Play fill="currentColor" /> : <Pause fill="currentColor" />}
                    </Button>
                  )}
                </div>
                <div className="progress">
                  {phase === 'finished' ? (
                    <Button className="main-btn results-btn" onClick={() => setReviewed('')}>
                      <Crown /> Results
                    </Button>
                  ) : (
                    <>
                      <b>{solved}</b> / {board.entries.length} words
                    </>
                  )}
                </div>
              </div>
              <Crossword
                key={`${code}:${round}`}
                game={game}
                blocked={panel !== null || phase === 'paused'}
              />
              {phase === 'paused' && (
                <div className="pause-overlay">
                  <div className="center-panel">
                    <Pause fill="currentColor" />
                    <h2>Game paused</h2>
                    {admin ? (
                      <Button className="main-btn" onClick={() => send({ type: 'admin', action: 'resume' })}>
                        <Play />
                        Resume
                      </Button>
                    ) : (
                      <p>Waiting for the host…</p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>
      {game.error && (
        <div className="notice" role="alert">
          {game.error}
        </div>
      )}
      <Dialog
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open) close()
        }}
      >
        <DialogContent className="modal">
          {panel === 'help' && <Help />}
          {panel === 'join' && <JoinRoom invite={location.search ? invite : ''} game={game} close={close} />}
          {panel === 'settings' && (
            <Controls game={game} close={close} changeLevel={() => setPanel('level')} />
          )}
          {panel === 'level' && admin && <ChangeLevel game={game} close={close} />}
          {panel === 'results' && <Results game={game} close={close} />}
          {typeof panel === 'number' && (
            <>
              <DialogTitle>{player?.name || 'Player left'}</DialogTitle>
              {player && (
                <>
                  <p>
                    {player.score} points · {player.online ? 'Online' : 'Offline'}
                  </p>
                  {!board.entries.some((e) => e.owner === player.id) && <p>No words claimed yet.</p>}
                  {board.entries
                    .filter((e) => e.owner === player.id)
                    .map((e) => (
                      <article key={e.id}>
                        <b style={{ color: `var(--p${player.seat})` }}>{e.answer}</b>
                        <p>{e.clue}</p>
                      </article>
                    ))}
                </>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </main>
  )
}
export default App
