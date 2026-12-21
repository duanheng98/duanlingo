import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { STATUS } from '../domain/reviewSchedule.js'
import { Dashboard, DeckLibrary } from './ExpeditionMenu.jsx'

const button = name => screen.getByRole('button', { name })
const click = name => fireEvent.click(button(name))
const emptyQueues = { learning: [], review: [] }

describe('expedition library', () => {
  it('separates selecting a deck from deleting it and excludes deleted cards from the totals', () => {
    const select = vi.fn()
    const remove = vi.fn()
    const deck = {
      id: 'travel', language: 'German', title: 'Reisen',
      words: [{ status: STATUS.NEW }, { status: STATUS.MASTERED }, { status: STATUS.MASTERED, isDeleted: true }],
    }
    render(<DeckLibrary decks={{ travel: deck }} onSelectDeck={select} onDeleteDeck={remove} />)
    click(/Reisen.*2 words.*1 mastered/)
    expect(remove).not.toHaveBeenCalled()
    click('Delete Reisen')
    expect(select).toHaveBeenCalledExactlyOnceWith('travel')
    expect(remove).toHaveBeenCalledExactlyOnceWith('travel')
  })

  it.each([true, false])('creates a Spanish deck with starter vocabulary set to %s', loadStarter => {
    const add = vi.fn()
    render(<DeckLibrary decks={{}} onAddDeck={add} />)
    click('Create New Deck')
    click('Create Deck')
    expect(screen.getByRole('alert')).toHaveTextContent('Deck name is required')
    fireEvent.click(screen.getByRole('radio', { name: /Spanish/ }))
    const starter = screen.getByRole('checkbox', { name: /Load starter vocabulary/ })
    expect(starter).toBeChecked()
    if (!loadStarter) fireEvent.click(starter)
    fireEvent.change(screen.getByLabelText('Deck Name'), { target: { value: '  Viajes  ' } })
    click('Create Deck')
    expect(add).toHaveBeenCalledExactlyOnceWith('Viajes', 'Spanish', loadStarter)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('expedition dashboard', () => {
  it('shows only the requested tools and lets players close them again', () => {
    render(<Dashboard vocabList={[{ status: STATUS.NEW }]} defenseQueues={emptyQueues} />)
    expect(button('Vocabulary')).toHaveAttribute('aria-expanded', 'false')
    expect(button('Arcade')).toHaveAttribute('aria-expanded', 'false')
    click('Vocabulary')
    expect(button('Vocabulary Manager')).toBeVisible()
    click('Arcade')
    expect(button('Vocabulary')).toHaveAttribute('aria-expanded', 'false')
    expect(button('Spelling')).toBeVisible()
    click('Arcade')
    expect(screen.queryByRole('button', { name: 'Spelling' })).not.toBeInTheDocument()
  })

  it('opens the corresponding vocabulary filter from each collection counter', () => {
    const open = vi.fn()
    const words = Object.values(STATUS).map(status => ({ status, isNigate: status === STATUS.DRIFTING }))
    words.push({ status: STATUS.NEW, isNigate: true, isDeleted: true })
    render(<Dashboard vocabList={words} defenseQueues={emptyQueues} onOpenVocab={open} />)
    click('Vocabulary')
    for (const label of ['New', 'Learning', 'Short Term', 'Drifting', 'Mastered', 'NIGATE']) {
      click(new RegExp('^1\\s*' + label + '$'))
    }
    expect(open.mock.calls.flat()).toEqual(['status-0', 'status-1', 'status-2', 'status-3', 'status-4', 'nigate'])
    expect(button(/Hell Training/)).toBeEnabled()
  })

  it.each(['learning', 'review'])('unlocks only the full %s defense queue even with no basic tasks', mode => {
    const start = vi.fn()
    const other = mode === 'learning' ? 'review' : 'learning'
    const words = Array.from({ length: 10 }, (_, id) => ({
      id, status: mode === 'learning' ? STATUS.LEARNING : STATUS.DRIFTING, pendingDefense: mode,
    }))
    const queues = { [mode]: words, [other]: Array(9) }
    render(<Dashboard vocabList={words} defenseQueues={queues} onStartMode={start} />)
    expect(button(/Learning Mode/)).toBeDisabled()
    expect(button(/Review Mode/)).toBeDisabled()
    expect(screen.getByText('9/10')).toBeInTheDocument()
    click(/^Start .* Word Defense$/)
    expect(start).toHaveBeenCalledExactlyOnceWith('defense-' + mode)
  })

  it('offers vocabulary setup when all cards have been deleted', () => {
    const start = vi.fn()
    const words = [{ status: STATUS.NEW, isDeleted: true, isNigate: true }]
    render(<Dashboard vocabList={words} defenseQueues={emptyQueues} onStartMode={start} />)
    expect(screen.queryByRole('button', { name: /Hell Training/ })).not.toBeInTheDocument()
    click('Arcade')
    expect(button('Blitz')).toBeDisabled()
    expect(button('Missing Word')).toBeDisabled()
    click('Open Vocabulary Manager')
    expect(start).toHaveBeenCalledExactlyOnceWith('vocab')
  })
})
