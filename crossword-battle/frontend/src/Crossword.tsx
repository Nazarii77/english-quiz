import { useEffect, useEffectEvent, useRef, useState, type CSSProperties } from 'react'
import { ArrowDown, ArrowRight, ChevronLeft, ChevronRight, CornerDownLeft, List } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import type { Board, Entry } from '../../server/protocol'
import { type Game, sound } from './game'

type Tile = {
  entries: Entry[]
  number?: number
  letter?: string
  owners: string[]
}
function coordinates(entry: Entry) {
  return Array.from({ length: entry.length }, (_, i) =>
    [
      entry.row + (entry.direction === 'down' ? i : 0),
      entry.col + (entry.direction === 'across' ? i : 0),
    ].join(':'),
  )
}
function tiles(board: Board) {
  const cells = new Map<string, Tile>()
  for (const entry of board.entries) {
    coordinates(entry).forEach((key, i) => {
      const tile: Tile = cells.get(key) || { entries: [], owners: [] }
      tile.entries.push(entry)
      if (!i) tile.number = entry.number
      if (entry.answer) tile.letter = entry.answer[i]
      if (entry.owner) tile.owners.push(entry.owner)
      cells.set(key, tile)
    })
  }
  return cells
}

export function Crossword({ game, blocked }: { game: Game; blocked: boolean }) {
  const {
    state: { board, players, phase, round, code },
    send,
    cooldown,
    you,
  } = game
  const { entries } = board
  const [selected, setSelected] = useState(
    !code && round === 1 && board.id === '1' ? '11a' : (entries.find((e) => !e.answer) || entries[0]).id,
  )
  const [pos, setPos] = useState(0)
  const [drafts, setDrafts] = useState<Record<string, string[]>>({})
  const [list, setList] = useState(false)
  const [hint, setHint] = useState('')
  const keyboard = useRef<HTMLInputElement>(null)
  const cells = tiles(board)
  const current = entries.find((e) => e.id === selected) || entries[0]
  const path = coordinates(current)
  const draft = drafts[selected] || []
  const letters = path.map((key, i) => cells.get(key)?.letter || draft[i] || '')
  const canPlay = phase === 'playing' && you !== null
  const seat = (id: string) => players.find((p) => p.id === id)?.seat
  const solved = !!current.answer
  const complete = letters.every(Boolean)
  const owner = players.find((p) => p.id === current.owner)

  function focus() {
    if (canPlay) keyboard.current?.focus({ preventScroll: true })
  }
  function select(entry: Entry, at?: number) {
    // Start before a filled prefix: accept both a whole word and just its blanks.
    setPos(at ?? 0)
    setSelected(entry.id)
    setHint('')
    if (canPlay && !entry.answer) send({ type: 'select', id: entry.id })
  }
  function next(delta: number) {
    const index = entries.indexOf(current)
    for (let i = 1; i <= entries.length; i++) {
      const entry = entries[(index + delta * i + entries.length) % entries.length]
      if (!entry.answer || phase === 'finished') {
        select(entry)
        break
      }
    }
  }
  function click(key: string, toggle = false) {
    const options = cells.get(key)?.entries
    if (!options) return
    const other = options.find((e) => e.id !== selected)
    const entry =
      options.includes(current) && !current.answer
        ? (toggle || path[pos] === key) && other
          ? other
          : current
        : options.find((e) => !e.answer) || options[0]
    select(entry, entry === current || toggle ? coordinates(entry).indexOf(key) : 0)
    focus()
  }
  function type(text: string) {
    if (!canPlay || solved || cooldown) return
    const input = text.toUpperCase().replace(/[^A-Z]/g, '')
    if (!input) return
    const updated = [...draft]
    let offset = input.length === path.length ? 0 : pos
    for (const ch of input) {
      while (
        offset < path.length &&
        cells.get(path[offset])?.letter &&
        cells.get(path[offset])?.letter !== ch
      )
        offset++
      if (offset >= path.length) break
      updated[offset++] = ch
    }
    setDrafts({ ...drafts, [selected]: updated })
    setPos(Math.min(path.length - 1, offset))
    setHint('')
    if ((!code && !game.state.endsAt) || (code && players.find((p) => p.id === you)?.selection !== selected))
      send({ type: 'select', id: selected })
    if (document.activeElement instanceof HTMLButtonElement) focus()
  }
  function submit() {
    if (!canPlay || cooldown || solved) return
    if (!complete) {
      setPos(letters.findIndex((l) => !l))
      setHint('Fill in every letter first')
      return
    }
    setHint('')
    send({ type: 'guess', id: selected, answer: letters.join(''), round })
    setDrafts((previous) => ({ ...previous, [selected]: [] }))
    setPos(0)
  }
  const previousSolved = useRef(entries.filter((e) => e.owner).length)
  const onSolve = useEffectEvent(() => {
    if (current.owner === you) sound([523, 659, 784])
    if (current.owner && canPlay) next(1)
  })
  useEffect(() => {
    const count = entries.filter((e) => e.owner).length
    if (count > previousSolved.current) onSolve()
    previousSolved.current = count
  }, [entries])
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        blocked ||
        list ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        document.querySelector('[role="dialog"]')
      )
        return
      if (event.target instanceof HTMLButtonElement && ['Enter', ' '].includes(event.key)) return
      const key = event.key
      if (
        key === 'Tab' &&
        (document.activeElement === keyboard.current || document.activeElement === document.body)
      )
        next(event.shiftKey ? -1 : 1)
      else if (key === 'Enter') submit()
      else if (key === ' ') click(path[pos], true)
      else if (key === 'Backspace' || key === 'Delete') {
        let i = pos
        if ((!draft[i] || cells.get(path[i])?.letter) && key === 'Backspace') i--
        while (i >= 0 && cells.get(path[i])?.letter) i--
        if (i >= 0) {
          const updated = [...draft]
          updated[i] = ''
          setDrafts({ ...drafts, [selected]: updated })
          setPos(i)
        }
      } else if (/^Arrow(Left|Right|Up|Down)$/.test(key)) {
        const horizontal = key === 'ArrowLeft' || key === 'ArrowRight'
        const direction = horizontal ? 'across' : 'down'
        const delta = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1
        const same = cells.get(path[pos])?.entries.find((e) => e.direction === direction)
        if (same)
          select(same, Math.max(0, Math.min(same.length - 1, coordinates(same).indexOf(path[pos]) + delta)))
        else next(delta)
      } else if (/^[a-z]$/i.test(key)) type(key)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const Direction = current.direction === 'across' ? ArrowRight : ArrowDown
  return (
    <>
      <div className="board-slot" inert={blocked}>
        <div className="board" style={{ '--rows': board.rows, '--cols': board.cols } as CSSProperties}>
          <input
            ref={keyboard}
            className="keyboard"
            aria-label="Type your answer"
            autoComplete="off"
            autoCapitalize="characters"
            enterKeyHint="done"
            spellCheck={false}
            value=""
            onChange={(e) => type(e.target.value)}
            onBeforeInput={(e) => {
              if ((e.nativeEvent as InputEvent).inputType === 'deleteContentBackward') {
                e.preventDefault()
                window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace' }))
              }
            }}
          />
          {Array.from(cells, ([key, cell]) => {
            const [row, col] = key.split(':').map(Number)
            const index = path.indexOf(key)
            const active = index !== -1
            const cursor = active && index === pos && !solved && canPlay
            const colors = cell.owners.map((id) => `var(--p${seat(id)}, #c5bedb)`)
            const rival = players.find(
              (p) => p.online && p.id !== you && cell.entries.some((e) => e.id === p.selection && !e.owner),
            )
            const style: CSSProperties = {
              gridArea: `${row + 1} / ${col + 1}`,
              background:
                colors.length > 1 ? `linear-gradient(135deg,${colors[0]} 50%,${colors[1]} 50%)` : colors[0],
              outlineColor: rival && !active ? `var(--p${rival.seat})` : undefined,
            }
            return (
              <button
                key={key}
                style={style}
                tabIndex={-1}
                className={`tile ${active ? 'active' : ''} ${cursor ? 'cursor' : ''} ${rival ? 'rival' : ''} ${cell.owners.length ? 'claimed' : ''}`}
                aria-label={`${cell.entries.map((e) => `${e.number} ${e.direction}`).join(', ')}: ${cell.letter || 'blank'}`}
                onClick={() => click(key)}
              >
                {cell.number && <small>{cell.number}</small>}
                <span>{cell.letter || (active ? draft[index] : '')}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div className={'clue' + (cooldown ? ' wrong' : '')}>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Previous clue"
          onClick={() => {
            next(-1)
            focus()
          }}
        >
          <ChevronLeft />
        </Button>
        <button className="prompt" onClick={focus}>
          <strong>
            {current.number} {current.direction} <Direction /> <i /> {current.length} letters
          </strong>
          <span aria-live="polite">
            {cooldown ? `Not quite! Try again in ${cooldown}s` : hint || current.clue}
          </span>
        </button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Next clue"
          onClick={() => {
            next(1)
            focus()
          }}
        >
          <ChevronRight />
        </Button>
      </div>
      <div className="hints">
        <Button variant="ghost" onClick={() => setList(true)}>
          <List /> All clues
        </Button>
        <span className="desktop-keys">
          <kbd>Tab</kbd> Next clue <kbd>Space</kbd> Switch direction
        </span>
        {owner ? (
          <b style={{ color: `var(--p${owner.seat})` }}>{owner.name} solved it</b>
        ) : (
          canPlay && (
            <Button
              variant="ghost"
              className={complete ? 'ready' : ''}
              onClick={() => {
                submit()
                focus()
              }}
            >
              <kbd>
                <CornerDownLeft />
              </kbd>{' '}
              Submit
            </Button>
          )
        )}
      </div>
      <Dialog open={list} onOpenChange={setList}>
        <DialogContent className="modal">
          <DialogTitle>All clues</DialogTitle>
          {['across', 'down'].map((dir) => (
            <div key={dir}>
              <h3>{dir}</h3>
              {entries
                .filter((e) => e.direction === dir)
                .map((e) => (
                  <button
                    className="clue-option"
                    key={e.id}
                    onClick={() => {
                      select(e)
                      setList(false)
                    }}
                  >
                    <b>{e.number}</b>
                    <span>
                      {e.clue} ({e.length})
                    </span>
                    <strong style={{ color: `var(--p${seat(e.owner || '')})` }}>{e.answer}</strong>
                  </button>
                ))}
            </div>
          ))}
        </DialogContent>
      </Dialog>
    </>
  )
}
