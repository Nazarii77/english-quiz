import { useState } from 'react'
import { ChevronDown, Gamepad2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DialogTitle } from '@/components/ui/dialog'
import type { Difficulty } from '../../server/protocol'
import type { Game } from './game'

const levels = ['beginner', 'middle', 'advanced'] as const
const labels = { beginner: 'Beginner', middle: 'Middle', advanced: 'Advanced' }
const descriptions = {
  beginner: 'Everyday words and simple clues about familiar things.',
  middle: 'Intermediate vocabulary for work, travel and conversation.',
  advanced: 'Challenging vocabulary, abstract ideas and subtle meanings.',
}

export function LevelPicker({ value, choose }: { value: Difficulty; choose: (level: Difficulty) => void }) {
  return (
    <fieldset className="levels">
      <legend>Difficulty</legend>
      <div className="tabs">
        {levels.map((level) => (
          <Button type="button" key={level} aria-pressed={level === value} onClick={() => choose(level)}>
            {labels[level]}
          </Button>
        ))}
      </div>
    </fieldset>
  )
}

export function Mode({ game, open }: { game: Game; open: () => void }) {
  const { code, round, difficulty } = game.state
  const summary = (
    <>
      <Gamepad2 />
      <span>
        <small>{code ? `Round ${round}` : 'Practice'}</small>
        {labels[difficulty]}
      </span>
    </>
  )
  return (
    <div className="mode">
      {game.admin ? (
        <Button variant="ghost" aria-label={`Difficulty: ${labels[difficulty]}`} onClick={open}>
          {summary}
          <ChevronDown className="level-arrow" />
        </Button>
      ) : (
        summary
      )}
    </div>
  )
}

export function ChangeLevel({ game, close }: { game: Game; close: () => void }) {
  const { difficulty, code, phase } = game.state
  const [level, setLevel] = useState(difficulty)
  return (
    <>
      <DialogTitle>New crossword</DialogTitle>
      <LevelPicker value={level} choose={setLevel} />
      <p>{descriptions[level]}</p>
      {phase !== 'lobby' && phase !== 'finished' && (
        <p>
          {code
            ? 'Everyone will return to the lobby with a fresh board and zero points.'
            : 'Starting a new puzzle clears your current practice board and scores.'}
        </p>
      )}
      <Button
        className="main-btn"
        onClick={() => {
          game.send({ type: 'admin', action: 'new', difficulty: level })
          close()
        }}
      >
        {code ? 'Open lobby' : 'Start practice'}
      </Button>
    </>
  )
}
