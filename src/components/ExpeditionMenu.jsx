import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BookOpen, Brain, CheckCircle, ChevronDown, ChevronRight, CircleDashed, Clock, Gamepad2, Grid2X2, Headphones, Keyboard,
  ListChecks, Plus, Shuffle, Skull, Swords, Trash2, TrendingDown, Trophy, VolumeX,
} from 'lucide-react'
import { DEFENSE_BATCH_SIZE } from '../domain/defenseQueue.js'
import { STATUS } from '../domain/reviewSchedule.js'
import { isSessionCandidate } from '../domain/sessionQueue.js'
import { getListeningClozeOptionCount } from '../domain/listeningCloze.js'
import { SUPPORTED_LANGUAGES } from '../domain/languages.js'
import { ProgressCard } from './Statistics.jsx'
import { SoundSettings } from './SoundSettings.jsx'
import { Rune, Vista } from './AncientMotifs.jsx'
import { RelicArt } from './RelicArt.jsx'
import './ExpeditionMenu.css'

const getLangInfo = code => SUPPORTED_LANGUAGES.find(item => item.code === code) || SUPPORTED_LANGUAGES[0]

const Account = ({ user, onLogin, onLogout }) => {
  if (!user || user.isAnonymous) {
    return <button type="button" className="temple-login" onClick={onLogin}>Login</button>
  }
  return (
    <button type="button" aria-label="Switch account or log out" className="temple-profile" onClick={onLogout}>
      <img alt="User" src={user.photoURL || 'https://api.dicebear.com/9.x/adventurer/svg?seed=' + user.uid} />
    </button>
  )
}

const DefenseMeter = ({ count }) => (
  <span className="gate-meter" title="Word Defense">
    <Swords size={15} aria-hidden="true" />
    <span className="sr-only">Word Defense</span>
    <span className="gate-runes" aria-hidden="true">
      {Array.from({ length: DEFENSE_BATCH_SIZE }, (_, index) => (
        <span key={index} data-lit={index < count}><Rune index={index} /></span>
      ))}
    </span>
    <b>{count}/{DEFENSE_BATCH_SIZE}</b>
  </span>
)

const actions = [
  ['learning', 'Learning'], ['review', 'Review'], ['hell', 'Hell Training'],
]

const collection = [
  [STATUS.NEW, 'New', CircleDashed], [STATUS.LEARNING, 'Learning', BookOpen],
  [STATUS.REVIEW, 'Short Term', CheckCircle], [STATUS.DRIFTING, 'Drifting', TrendingDown],
  [STATUS.MASTERED, 'Mastered', Trophy], ['nigate', 'NIGATE', Skull],
]

const arcade = [
  ['arcade-blitz', 'Blitz', Clock], ['arcade-reverse-blitz', 'Rev. Blitz', Shuffle],
  ['arcade-listening', 'Listening', Headphones], ['arcade-listening-cloze', 'Missing Word', VolumeX],
  ['arcade-memory', 'Memory', Grid2X2], ['arcade-sentence', 'Sentence', Brain],
  ['arcade-spelling', 'Spelling', Keyboard],
]

export const Dashboard = ({
  vocabList, statistics, onStatistics, defenseQueues, onStartMode, onOpenVocab,
  user, currentLanguage, onSwitchDeck, onLogin, onLogout, deckTitle,
}) => {
  const [panel, setPanel] = useState(null)
  const toolsRef = useRef(null)
  const togglePanel = name => setPanel(previous => previous === name ? null : name)
  useEffect(() => {
    if (panel) toolsRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [panel])

  const words = vocabList.filter(word => !word.isDeleted)
  const nigate = words.filter(word => word.isNigate).length
  const canPlayCloze = getListeningClozeOptionCount(words) >= 4
  return (
    <div className="expedition temple-home">
      <header className="temple-hero">
        <Vista />
        <div className="temple-toolbar">
          <button type="button" onClick={onSwitchDeck} className="temple-switch" title={deckTitle}>
            <span aria-hidden="true">{getLangInfo(currentLanguage).flag}</span>
            <span>{currentLanguage || 'German'}<span className="sr-only"> Switch</span></span>
            <ChevronDown size={14} />
          </button>
          <SoundSettings />
          <Account user={user} onLogin={onLogin} onLogout={onLogout} />
        </div>
        <h1 className="temple-title">DuanLingo</h1>
      </header>
      <main className="temple-content">
        <ProgressCard stats={statistics} onOpen={onStatistics} />
        {!words.length && (
          <div className="relic-panel empty-collection">
            <h3>Add your first word</h3>
            <button type="button" className="gold-action" aria-label="Open Vocabulary Manager" onClick={() => onStartMode('vocab')}>Vocabulary</button>
          </div>
        )}
        <div className="temple-path">
          {actions.map(([mode, name]) => {
            const hell = mode === 'hell'
            if (hell && !nigate) return null
            const count = hell ? 0 : defenseQueues[mode].length
            const ready = count >= DEFENSE_BATCH_SIZE
            const available = hell || words.some(word => isSessionCandidate(word, mode))
            return (
              <article key={mode} className="relic-panel path-card" data-mode={mode}>
                <button type="button" onClick={() => onStartMode(mode)} disabled={!available} className="path-main"
                  aria-label={hell ? name : name + ' Mode'} aria-describedby={hell || ready ? undefined : mode + '-meter'}>
                  <span className="path-relic"><RelicArt kind={mode} /></span>
                  <span className="path-text">
                    <span className="path-name">{name}</span>
                    {!hell && !ready && <span id={mode + '-meter'}><DefenseMeter count={count} /></span>}
                  </span>
                  <ChevronRight className="path-arrow" aria-hidden="true" size={21} />
                </button>
                {ready && (
                  <button type="button" aria-label={'Start ' + name + ' Word Defense'}
                    onClick={() => onStartMode('defense-' + mode)} className="gate-ready">
                    <Swords size={18} /> Word Defense <ChevronRight size={18} />
                  </button>
                )}
              </article>
            )
          })}
        </div>
        <div className="temple-tools" ref={toolsRef}>
          <div className="tool-buttons">
            <button type="button" aria-expanded={panel === 'words'} aria-controls="word-tools" onClick={() => togglePanel('words')}>
              <BookOpen size={18} /> Vocabulary <ChevronDown size={15} />
            </button>
            <button type="button" aria-expanded={panel === 'arcade'} aria-controls="arcade-tools" onClick={() => togglePanel('arcade')}>
              <Gamepad2 size={20} /> Arcade <ChevronDown size={15} />
            </button>
          </div>
          <div hidden={panel !== 'words'} id="word-tools" className="collection-panel">
            <div className="collection-grid">
              {collection.map(([status, name, icon]) => {
                const Icon = icon
                const isNigate = status === 'nigate'
                const count = isNigate ? nigate : words.filter(word => word.status === status).length
                return (
                  <button type="button" key={status} onClick={() => onOpenVocab(isNigate ? 'nigate' : 'status-' + status)}>
                    <span><Icon size={15} />{count}</span>{name}
                  </button>
                )
              })}
            </div>
            <button type="button" className="open-collection" onClick={() => onStartMode('vocab')}>
              <ListChecks size={17} />Vocabulary Manager<ChevronRight size={16} />
            </button>
          </div>
          <div hidden={panel !== 'arcade'} id="arcade-tools">
            <div className="arcade-list">
              {arcade.map(([mode, name, icon]) => {
                const Icon = icon
                return (
                  <button type="button" key={mode} disabled={mode === 'arcade-listening-cloze' ? !canPlayCloze : !words.length}
                    onClick={() => onStartMode(mode)}>
                    <Icon size={18} />{name}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

const DeckTablet = ({ deck, onDeleteDeck, onSelectDeck }) => {
  const language = getLangInfo(deck.language)
  const words = deck.words.filter(word => !word.isDeleted)
  const mastered = words.filter(word => word.status === STATUS.MASTERED).length
  return (
    <article className="relic-panel deck-tablet">
      <button type="button" className="open-tablet" onClick={() => onSelectDeck(deck.id)}>
        <span className="deck-seal" aria-hidden="true">{language.flag}</span>
        <span className="deck-caption">
          <span className="deck-language">{language.code}</span>
          <span className="deck-name">{deck.title}</span>
          <span className="deck-counts">
            <span>{words.length} words</span>
            <span><Trophy size={12} />{mastered} mastered</span>
          </span>
          <span className="inscribed-rail"><i style={{ width: words.length ? 100 * mastered / words.length + '%' : 0 }} /></span>
        </span>
        <ChevronRight className="tablet-arrow" size={20} />
      </button>
      <button type="button" aria-label={'Delete ' + deck.title} onClick={() => onDeleteDeck(deck.id)}
        className="delete-tablet" title="Delete Deck"><Trash2 size={15} /></button>
    </article>
  )
}

export const DeckLibrary = ({ decks, onSelectDeck, onAddDeck, onDeleteDeck, user, onLogin, onLogout }) => {
  const [isCreating, setIsCreating] = useState(false);
  const [newDeckData, setNewDeckData] = useState({ title: '', language: 'German' });
  const [loadDefault, setLoadDefault] = useState(true);
  const [createError, setCreateError] = useState('');
  const createTriggerRef = useRef(null);

  const closeCreateDialog = useCallback(() => {
    setIsCreating(false);
    setCreateError('');
    window.requestAnimationFrame(() => createTriggerRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!isCreating) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') closeCreateDialog();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closeCreateDialog, isCreating]);

  const handleCreate = () => {
    const title = newDeckData.title.trim();
    if (!title) {
      setCreateError('Deck name is required.');
      return;
    }
    onAddDeck(title, newDeckData.language, loadDefault);
    closeCreateDialog();
    setNewDeckData({ title: '', language: 'German' });
    setLoadDefault(true);
  };

  const library = Object.values(decks)
  return (
    <div className="expedition temple-library">
      <header className="temple-hero">
        <Vista />
        <div className="temple-toolbar">
          <img className="library-brand" src="/duanlingo.svg" alt="DuanLingo" />
          <Account user={user} onLogin={onLogin} onLogout={onLogout} />
        </div>
        <h1 className="temple-title">Your Library</h1>
      </header>
      <main className="temple-content">
        {library.map(deck => (
          <DeckTablet key={deck.id} deck={deck} onSelectDeck={onSelectDeck} onDeleteDeck={onDeleteDeck} />
        ))}
        <button type="button" ref={createTriggerRef} className={'create-tablet' + (library.length ? '' : ' gold-action')}
          aria-label="Create New Deck" onClick={() => setIsCreating(true)}><Plus size={19} />New Deck</button>
      </main>
      {isCreating && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" role="presentation">
          <div role="dialog" aria-modal="true" aria-labelledby="new-deck-title" className="bg-white text-slate-800 p-5 rounded-3xl shadow-2xl w-full max-w-sm max-h-[90dvh] overflow-y-auto">
            <h3 id="new-deck-title" className="text-xl font-bold mb-4">New Deck</h3>

            <fieldset>
              <legend className="sr-only">Language</legend>
              <div className="grid grid-cols-3 gap-1 mb-4" role="radiogroup">
                  {SUPPORTED_LANGUAGES.map(lang => (
                      <button
                          key={lang.code}
                          type="button"
                          role="radio"
                          aria-checked={newDeckData.language === lang.code}
                          onClick={() => setNewDeckData({...newDeckData, language: lang.code})}
                          className={`px-1 rounded-xl border text-center transition-colors ${newDeckData.language === lang.code ? 'border-indigo-500 bg-indigo-50' : 'border-slate-100 hover:border-indigo-200'}`}
                      >
                          <div className="text-xl mb-1">{lang.flag}</div>
                          <div className={`text-xs font-bold ${newDeckData.language === lang.code ? 'text-indigo-700' : 'text-slate-600'}`}>{lang.code}</div>
                      </button>
                  ))}
              </div>
            </fieldset>

            <label htmlFor="deck-name" className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2 ml-1">Deck Name</label>
            <input
              id="deck-name"
              autoFocus
              required
              aria-invalid={Boolean(createError)}
              className="w-full p-3 bg-slate-50 rounded-xl mb-4 border-2 border-transparent focus:bg-white focus:border-indigo-500 outline-none transition-all font-bold text-slate-700"
              placeholder="Travel Basics"
              value={newDeckData.title}
              onChange={e => setNewDeckData({...newDeckData, title: e.target.value})}
            />
            {createError && <p role="alert" className="-mt-4 mb-5 text-sm font-bold text-red-600">{createError}</p>}

            <label className="flex items-center gap-3 mb-4 ml-1 cursor-pointer text-sm font-bold text-slate-700">
                <input type="checkbox" checked={loadDefault} onChange={event => setLoadDefault(event.target.checked)} className="h-5 w-5 accent-indigo-600" />
                Load starter vocabulary (15 words)
            </label>

            <div className="flex gap-3">
              <button onClick={closeCreateDialog} className="flex-1 py-3 text-slate-500 font-bold hover:bg-slate-50 rounded-xl transition-colors">Cancel</button>
              <button onClick={handleCreate} className="flex-1 py-3 bg-slate-900 text-white font-bold rounded-xl shadow-lg hover:bg-slate-800 transition-all transform active:scale-95">Create Deck</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
