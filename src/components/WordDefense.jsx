import { memo, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { Castle, ChevronDown, Crosshair, Flame, Heart, HeartCrack, Pause, Play, RotateCcw, Shield, Swords, Trophy } from 'lucide-react'
import { MASTERY_LEVEL, reviewLevel } from '../domain/reviewSchedule.js'
import {
  advanceBattle, battleResult, createBattle, enemyProgress, fireAt, MONSTER_SPACING, nextWave, passedWordIds,
} from '../domain/wordDefense.js'
import {
  getSoundSettings, playCannonShot, playGameSound, primeGameSounds, setDefenseMusic, stopGameSounds,
} from '../services/gameSounds.js'
import { CannonArt, DefenseScene, MonsterArt } from './DefenseArt.jsx'
import { BattlefieldArt } from './DefenseLandscape.jsx'
import { DefenseMusicControl } from './DefenseMusicControl.jsx'
import './WordDefense.css'

const Countdown = ({ onStart }) => {
  const [number, setNumber] = useState(3)
  useEffect(() => {
    const beat = value => {
      setNumber(value)
      playGameSound(value ? 'countdown' : 'charge')
    }
    beat(3)
    const timers = [1, 2, 3].map(step => window.setTimeout(() => beat(3 - step), step * 1000))
    timers.push(window.setTimeout(onStart, 3600))
    return () => timers.forEach(timer => window.clearTimeout(timer))
  }, [onStart])

  return (
    <div className="wd-curtain wd-intro" role="status">
      <DefenseScene />
      <h2>Word <em>Defense</em></h2>
      <div className="wd-kicker">10 words · 3 waves</div>
      <div className="wd-dial">
        <div key={number} className="wd-beat">
          <div className="wd-ripple" />
          <b className={!number ? 'wd-go' : ''}>{number || 'GO!'}</b>
          {Array.from({ length: 10 }, (_, i) => <i key={i} style={{ '--angle': i * 36 + 'deg' }} />)}
        </div>
      </div>
      <strong>Match a cannon to a monster.</strong>
      <span>Tap in either order or drag to fire.</span>
      <span>Wrong match or breach? That word stays.</span>
    </div>
  )
}

const Hud = memo(function Hud({ hearts, wave, hits, combo, paused, onPause }) {
  return (
    <header className="wd-hud">
      <div className="wd-top">
        <div className="wd-lives" aria-label={hearts + ' hearts left'}>
          {[1, 2, 3, 4, 5].map(i => <Heart key={i} fill="currentColor" className={i <= hearts ? 'wd-alive' : ''} />)}
        </div>
        <div className="wd-wave">Wave {wave} <span>/ 3</span></div>
        <div className="wd-actions">
          <strong key={combo} className={combo >= 5 ? 'wd-hot' : ''}><Flame size={17} fill="currentColor" />×{combo}</strong>
          <button type="button" aria-label="Pause" disabled={paused} onClick={onPause}><Pause fill="currentColor" size={16} /></button>
        </div>
      </div>
      <div className="wd-score">
        <Swords size={16} />
        <div role="progressbar" aria-label="Battle progress" aria-valuemin={0} aria-valuemax={30} aria-valuenow={hits}>
          <div style={{ width: hits / 30 * 100 + '%' }} />
        </div>
        <span>{hits} / 30</span>
      </div>
    </header>
  )
})

const positions = battle => {
  const columns = battle.wave === 1 ? 2 : 3
  const laneWidth = 100 / columns
  // Keep the entire moving tap target inside its lane, even in the six-enemy finale.
  const sway = laneWidth * (columns === 2 ? 0.18 : 0.12)
  return battle.enemies.map(enemy => {
    const progress = enemyProgress(enemy, battle.time)
    const top = 'calc((100% - var(--mob)) * ' + progress + ')'
    // Both axes depend on this spawn's clock, never its index among survivors.
    const cycles = 2.5 + (enemy.spawn % 3) * 0.25
    const drift = Math.sin(progress * cycles * 2 * Math.PI + enemy.spawn * 2.4)
    const center = (enemy.lane % 3 + 0.5) * laneWidth
    return { enemy, style: {
      top, left: center + drift * sway + '%', width: laneWidth - 2 * sway + '%',
      '--lane-center': center + '%', '--hover-delay': enemy.spawn % 2 ? '0s' : '-.8s',
    } }
  })
}

const wordSize = text => text.length > 23 ? 'wd-long' : text.length > 13 ? 'wd-medium' : ''

const Enemy = ({ enemy, style, battle, selected, correction, disabled, onPick }) => {
  const word = enemy.word
  const label = battle.wave === 1 ? word.german : word.english
  const remainingMs = enemy.bornAt + enemy.duration - battle.time
  const warning = remainingMs <= 3000 ? ' wd-danger' : remainingMs <= 5000 ? ' wd-warn' : ''
  return (
    <button type="button" aria-label={'Monster: ' + label} data-spawn={enemy.spawn}
      aria-pressed={selected} disabled={disabled} onClick={onPick} style={style}
      className={'wd-monster' + warning + (correction ? ' wd-hint' : '')}>
      <span className="wd-figure">
        <MonsterArt variant={battle.words.indexOf(word)} />
        {selected && <Crosshair className="wd-lock" strokeWidth={1.6} />}
      </span>
      <span className={'wd-name ' + wordSize(label)}>{label}</span>
      <span className="wd-health" aria-hidden="true">
        {[1, 2, 3].map(i => <i key={i} className={i <= 4 - battle.wave ? 'wd-full' : ''} />)}
      </span>
    </button>
  )
}

const Shot = ({ shot }) => (
  <div aria-hidden="true" className={'wd-shot' + (shot.correct ? '' : ' wd-miss') + (shot.combo >= 5 ? ' wd-fire' : '')}
    style={{ left: shot.x, top: shot.y, '--dx': shot.dx + 'px', '--dy': shot.dy + 'px',
      '--distance': Math.hypot(shot.dx, shot.dy) + 'px', '--angle': shot.angle + 'deg' }}>
    <i className="wd-beam" />
    {shot.correct && (
      <div className="wd-impact">
        <div className="wd-knockback"><MonsterArt variant={shot.variant} /></div>
        <div className="wd-explosion" />
        <strong>{shot.last ? 'KO!' : '−1'}</strong>
      </div>
    )}
  </div>
)

const center = (node, bounds) => {
  const rect = node.getBoundingClientRect()
  return { x: rect.left + rect.width / 2 - bounds.left, y: rect.top + rect.height / 2 - bounds.top }
}

const bearing = (dx, dy) => Math.atan2(dx, -dy) * 180 / Math.PI

const masteryCount = (battle, mode, passed) => mode === 'review'
  ? battle.words.filter(word =>
    passed.includes(word.id) && word.pendingDefense === 'review' && reviewLevel(word) + 1 === MASTERY_LEVEL
  ).length : 0

const SessionRecap = ({ mode, session }) => {
  const { correctCount, total, bestCombo, perfect, completedWords, retainedWords, queue } = session
  const label = mode === 'learning' ? 'Learning session' : 'Review session'
  return (
    <section className="wd-session" aria-label={label}>
      <details onToggle={({ currentTarget }) => {
        if (currentTarget.open) currentTarget.scrollIntoView?.({ block: 'nearest' })
      }}>
        <summary>
          <span className="wd-session-title">{label}{perfect && ' · Perfect!'}</span>
          <span>{correctCount}/{total} correct · Best combo ×{bestCombo}</span>
          <ChevronDown size={20} aria-hidden="true" />
        </summary>
        {completedWords.length > 0 && (
          <>
            <h3>Exercises complete ({completedWords.length})</h3>
            <ul>
              {completedWords.map(word => (
                <li key={word.id}>
                  <span>{word.german}</span>
                  {queue.some(item => item.id === word.id) && <small>Queued</small>}
                </li>
              ))}
            </ul>
          </>
        )}
        {retainedWords.length > 0 && (
          <>
            <h3>Retained ({retainedWords.length})</h3>
            <ul>{retainedWords.map(word => <li key={word.id}>{word.german}</li>)}</ul>
          </>
        )}
      </details>
    </section>
  )
}

const Victory = ({ battle, mode }) => {
  const passed = passedWordIds(battle)
  const kept = battle.words.filter(word => battle.missedIds.includes(word.id))
  const mastered = masteryCount(battle, mode, passed)
  return (
    <>
      <div className="wd-emblem"><Trophy size={38} /></div>
      <div className="wd-kicker">Word Defense · 3 waves cleared</div>
      <h2>Victory!</h2>
      <div className="wd-tally">
        <strong>{passed.length} passed</strong>
        <strong>{kept.length} kept</strong>
      </div>
      {mastered > 0 && <span className="wd-mastery">{mastered} newly mastered</span>}
      {kept.length > 0 && (
        <>
          <div className="wd-kicker">Next battle</div>
          <ul className="wd-kept" aria-label="Words kept for the next battle" tabIndex={0}>
            {kept.map(word => <li key={word.id}>{word.german}</li>)}
          </ul>
        </>
      )}
      <p>Best combo ×{battle.bestCombo} · {battle.misses} {battle.misses === 1 ? 'miss' : 'misses'}</p>
    </>
  )
}

const BattleResult = ({ battle, mode, session, onRetry, onExit }) => {
  const won = battle.phase === 'victory'
  return (
    <div className={'wd-curtain wd-result ' + (won ? 'wd-win' : 'wd-defeat') + (session ? ' wd-combined' : '')}
      role="dialog" aria-label={won ? 'Battle won' : 'Battle lost'}>
      <DefenseScene />
      <div className="wd-report">
        {won ? <Victory battle={battle} mode={mode} /> : (
          <>
            <div className="wd-emblem"><HeartCrack size={38} /></div>
            <div className="wd-kicker">Wave {battle.wave} · {battle.hits} / 30 hits</div>
            <h2>Game Over</h2>
            <strong>All 10 words stay in your queue.</strong>
            <p>Try the same words again from wave 1.</p>
          </>
        )}
        {session && <SessionRecap mode={mode} session={session} />}
      </div>
      {won ? (
        <button type="button" className="wd-primary" onClick={onExit}>Continue</button>
      ) : (
        <>
          <button type="button" className="wd-primary" onClick={onRetry}><RotateCcw size={18} />Try again</button>
          <button type="button" className="wd-secondary" onClick={onExit}>Leave battle</button>
        </>
      )}
    </div>
  )
}

export const WordDefense = ({ words, mode, session, targetLanguage = 'German', onResult, onVictory, onExit }) => {
  const [battle, renderBattle] = useState(() => createBattle(words))
  // React may batch several clock ticks and touch events into one render.
  // Advance from the last simulation result, never from an older frame.
  const simulation = useRef(battle)
  const setBattle = useCallback(next => {
    simulation.current = next
    renderBattle(next)
  }, [])
  const [started, setStarted] = useState(false)
  const [paused, setPaused] = useState(() => document.hidden)
  const [selection, select] = useState(null)
  const [aim, setAim] = useState(null)
  const [notice, setNotice] = useState(null)
  const [shots, setShots] = useState([])
  const root = useRef(null)
  const pointer = useRef(null)
  const shotId = useRef(0)
  const suppressClick = useRef(false)
  const playing = started && !paused && battle.phase === 'playing'
  const ended = battle.phase === 'victory' || battle.phase === 'defeat'
  const selectedEnemy = battle.enemies.find(enemy => enemy.spawn === selection?.spawn)
  const selectedWeapon = battle.weapons.findIndex(word => word.id === selection?.weapon)
  const start = useCallback(() => setStarted(true), [])

  const musicWave = started && !paused && !ended ? battle.wave : 0
  useEffect(() => {
    setDefenseMusic(musicWave, battle.frenzy)
  }, [musicWave, battle.frenzy])

  const cancelAim = useCallback(() => {
    pointer.current = null
    setAim(null)
  }, [])

  const pause = useCallback(() => {
    cancelAim()
    select(null)
    setPaused(true)
    stopGameSounds()
  }, [cancelAim])

  const retry = () => {
    primeGameSounds({ withMusic: true })
    cancelAim()
    suppressClick.current = false
    select(null)
    setNotice(null)
    setShots([])
    setStarted(false)
    setBattle(createBattle(battle.words))
  }

  const onHide = useEffectEvent(() => {
    if (document.hidden && !ended) pause()
  })
  useEffect(() => {
    const hide = () => onHide()
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      stopGameSounds()
    }
  }, [])

  useEffect(() => {
    if (!notice) return
    const id = window.setTimeout(() => setNotice(null), notice.correction ? 1550 : 1100)
    return () => window.clearTimeout(id)
  }, [notice])

  useEffect(() => {
    if (!shots.length) return
    const id = window.setTimeout(() => setShots([]), 750)
    return () => window.clearTimeout(id)
  }, [shots])

  useEffect(() => {
    if (paused || battle.phase !== 'intermission') return
    const id = window.setTimeout(() => {
      setBattle(nextWave(battle))
      playGameSound('charge')
    }, 1550)
    return () => window.clearTimeout(id)
  }, [paused, battle, setBattle])

  // Only the transition into a terminal phase reports an attempt. By then the
  // simulation rejects further input, even before React paints the result.
  const finishAttempt = next => {
    const result = battleResult(next)
    if (result.won) {
      playGameSound(masteryCount(next, mode, result.passedIds) ? 'mastered' : next.misses ? 'cleared' : 'perfect')
    }
    if (onResult) onResult(result)
    else if (result.won) onVictory?.(result.passedIds)
  }

  const tick = useEffectEvent(elapsed => {
    if (!playing || document.hidden) return
    const previous = simulation.current
    const next = advanceBattle(previous, elapsed)
    if (next === previous) return
    if (next.hearts < previous.hearts) {
      const missed = previous.enemies.find(enemy => !next.enemies.some(item => item.spawn === enemy.spawn))
      if (missed) setNotice({ breach: true, text: missed.word.german + ' · ' + missed.word.english })
      if (selectedEnemy && !next.enemies.some(enemy => enemy.spawn === selectedEnemy.spawn)) select(null)
      if (next.phase === 'defeat' || (pointer.current && next.weapons[pointer.current.index]?.id !== pointer.current.wordId)) cancelAim()
      playGameSound('breach')
    } else if (previous.enemies.some(enemy => {
      const warning = enemy.bornAt + enemy.duration - 3000
      return previous.time < warning && next.time >= warning
    })) {
      playGameSound('warning')
    }
    setBattle(next)
    if (next.phase === 'defeat') finishAttempt(next)
  })

  useEffect(() => {
    if (!playing) return
    let previous = performance.now()
    const id = window.setInterval(() => {
      const now = performance.now()
      tick(now - previous)
      previous = now
    }, 1000 / 30)
    return () => window.clearInterval(id)
  }, [playing])

  const shoot = (index, enemy) => {
    if (!playing || !enemy || index < 0) return
    const previous = simulation.current
    if (previous.weapons[index] !== battle.weapons[index] || !previous.enemies.includes(enemy)) return
    const next = fireAt(previous, index, enemy.id)
    if (next === previous) return
    const correct = next.hits > previous.hits
    const bounds = root.current.getBoundingClientRect()
    const muzzle = center(root.current.querySelector('[data-cannon="' + index + '"] .wd-barrel'), bounds)
    const target = center(root.current.querySelector('[data-spawn="' + enemy.spawn + '"] .wd-figure'), bounds)
    const dx = target.x - muzzle.x + (correct ? 0 : 36)
    const dy = target.y - muzzle.y
    const shot = {
      ...muzzle, id: ++shotId.current, index, correct, dx, dy, angle: bearing(dx, dy),
      variant: battle.words.indexOf(enemy.word), combo: next.combo, last: battle.wave === 3,
    }
    setShots(previous => [...previous.slice(-5), shot])
    select(null)
    setBattle(next)
    playCannonShot(correct, next.combo)
    if (!correct) {
      setNotice({ text: enemy.word.german + ' · ' + enemy.word.english, correction: enemy.id })
      playGameSound('wrong')
      return
    }
    setNotice(null)
    if (next.phase === 'victory') {
      finishAttempt(next)
    } else if (next.phase === 'intermission') {
      playGameSound('promoted')
    } else if (getSoundSettings().combo && next.combo % 5 === 0) {
      playGameSound('correct', next.combo)
    }
  }

  const pickEnemy = enemy => {
    if (selectedWeapon >= 0) shoot(selectedWeapon, enemy)
    else {
      select(selectedEnemy === enemy ? null : { spawn: enemy.spawn })
      playGameSound('load')
    }
  }

  const pickWeapon = (event, index) => {
    if (suppressClick.current && event.detail) return
    if (selectedEnemy) shoot(index, selectedEnemy)
    else {
      select(selectedWeapon === index ? null : { weapon: battle.weapons[index].id })
      playGameSound('load')
    }
  }

  const beginDrag = (event, index) => {
    if (!playing || event.button !== 0 || event.isPrimary === false) return
    suppressClick.current = false
    const bounds = root.current.getBoundingClientRect()
    pointer.current = {
      index, wordId: battle.weapons[index].id, id: event.pointerId, bounds,
      x: event.clientX, y: event.clientY,
      origin: center(event.currentTarget.querySelector('.wd-barrel'), bounds),
    }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const aimAt = (event, released) => {
    const drag = pointer.current
    if (!drag || drag.id !== event.pointerId) return
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 9) {
      if (released) cancelAim()
      return
    }
    if (!drag.moved) {
      drag.moved = true
      suppressClick.current = true
      select({ weapon: drag.wordId })
      playGameSound('load')
    }
    const node = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-spawn]')
    const enemy = battle.enemies.find(item => item.spawn === Number(node?.dataset.spawn))
    if (released) {
      cancelAim()
      if (enemy && battle.weapons[drag.index].id === drag.wordId) shoot(drag.index, enemy)
      else select(null)
    } else {
      const x = event.clientX - drag.bounds.left
      const y = event.clientY - drag.bounds.top
      setAim({ ...drag.origin, x2: x, y2: y, spawn: enemy?.spawn, angle: bearing(x - drag.origin.x, y - drag.origin.y) })
    }
  }

  const shot = shots.at(-1)
  const hint = !battle.enemies.length && battle.waiting.length ? 'More monsters incoming!'
    : battle.frenzy ? 'Frenzy time!'
    : selectedWeapon >= 0 ? 'Choose a monster' : selectedEnemy ? 'Choose a cannon' : 'Match a cannon to a monster'

  return (
    <section ref={root} aria-label="Word Defense" className={'wd-game' + (battle.frenzy ? ' wd-frenzy' : '') + (battle.combo >= 10 ? ' wd-gold' : '')}>
      <Hud hearts={battle.hearts} wave={battle.wave} hits={battle.hits} combo={battle.combo}
        paused={!started || paused || ended} onPause={pause} />
      <div className="wd-field">
        <BattlefieldArt />
        <div className="wd-lanes" style={{ '--monster-spacing': MONSTER_SPACING }}>
          {positions(battle).map(({ enemy, style }) => (
            <Enemy key={enemy.spawn} enemy={enemy} battle={battle} style={style}
              selected={aim ? aim.spawn === enemy.spawn : selectedEnemy === enemy}
              correction={notice?.correction === enemy.id} disabled={!playing} onPick={() => pickEnemy(enemy)} />
          ))}
        </div>
        {notice?.breach && <div className="wd-breach" />}
      </div>
      <div className={'wd-instruction' + (notice ? ' wd-feedback' : '')} role="status">
        {notice?.breach ? <Castle size={16} /> : battle.frenzy ? <Flame size={16} /> : <Crosshair size={15} />}
        <span>{notice?.text || hint}</span>
      </div>
      <div className="wd-battery">
        {battle.weapons.map((word, i) => {
          const label = battle.wave === 1 ? word.english : word.german
          const active = selectedWeapon === i
          const fired = shot?.index === i
          return (
            <button type="button" key={i} data-cannon={i} disabled={!playing}
              aria-pressed={active} aria-label={'Cannon: ' + label}
              className={'wd-cannon' + (notice?.correction === word.id ? ' wd-hint' : '')}
              onClick={event => pickWeapon(event, i)}
              onPointerDown={event => beginDrag(event, i)}
              onPointerMove={event => aimAt(event, false)}
              onPointerUp={event => aimAt(event, true)}
              onPointerCancel={cancelAim}>
              <span className="wd-barrel" key={'barrel-' + (fired ? shot.id : 0)}
                style={{ '--angle': (fired ? shot.angle : 0) + 'deg', transform: active && aim ? 'rotate(' + aim.angle + 'deg)' : undefined }}
                data-fired={fired && !active}>
                <CannonArt active={active || battle.combo >= 10} />
              </span>
              <span key={'word-' + word.id} className={'wd-ammo ' + wordSize(label)}>{label}</span>
            </button>
          )
        })}
      </div>
      {aim && <svg className="wd-aim" aria-hidden="true" width="100%" height="100%">
        <line x1={aim.x} y1={aim.y} x2={aim.x2} y2={aim.y2} strokeDasharray="10 7" strokeLinecap="round" strokeWidth="3" stroke="#bafcff" />
        <circle cx={aim.x2} cy={aim.y2} r="13" stroke="#bafcff" strokeWidth="2" fill="none" />
      </svg>}
      {shots.map(item => <Shot key={item.id} shot={item} />)}
      {!started && !paused && <Countdown onStart={start} />}
      {battle.phase === 'intermission' && !paused && (
        <div className="wd-curtain wd-between" role="status">
          <div className="wd-emblem"><Shield size={31} /></div>
          <div className="wd-kicker">Wave {battle.wave} cleared</div>
          <h2>Wave {battle.wave + 1}</h2>
          <strong>English → {targetLanguage}</strong>
          <span>{battle.wave === 1 ? 'Five monsters at a time' : 'Final wave · Faster enemies'}</span>
        </div>
      )}
      {paused && (
        <div className="wd-curtain" role="dialog" aria-label="Battle paused">
          <div className="wd-emblem"><Castle size={30} /></div>
          <h2>Paused</h2>
          <p className="wd-rules">
            A wrong match or a breach keeps that word in your queue, even if you hit it later.
            <br />If you leave, all 10 restart at wave 1.
          </p>
          <DefenseMusicControl compact />
          <button type="button" className="wd-primary" onClick={() => { primeGameSounds({ withMusic: true }); setPaused(false) }}><Play size={16} fill="currentColor" />Resume</button>
          <button type="button" className="wd-secondary" onClick={onExit}>Leave battle</button>
        </div>
      )}
      {ended && <BattleResult battle={battle} mode={mode} session={session} onRetry={retry} onExit={onExit} />}
    </section>
  )
}
