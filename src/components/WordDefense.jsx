import { memo, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { Castle, Crosshair, Flame, Heart, Pause, Play, Shield, Swords, Trophy } from 'lucide-react'
import {
  advanceBattle, createBattle, enemyClearance, enemyProgress, fireAt, needsBattleClock, nextWave,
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
  const time = battle.frozenAt ?? battle.time
  // Keep the entire moving tap target inside its lane, even in the six-enemy finale.
  const sway = laneWidth * (columns === 2 ? 0.18 : 0.12)
  const gap = 'calc(var(--mob) + var(--lane-gap))'
  const travel = 'calc(100% - var(--mob) - ' + gap + ')'
  return battle.enemies.map(enemy => {
    const progress = enemyProgress(enemy, time)
    const top = 'calc(' + gap + ' * ' + enemyClearance(enemy, time) + ' + ' + travel + ' * ' + progress + ')'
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
  const seconds = battle.hearts ? Math.ceil((enemy.bornAt + enemy.duration - battle.time) / 1000) : Infinity
  const warning = seconds <= 3 ? ' wd-danger' : seconds <= 5 ? ' wd-warn' : ''
  return (
    <button type="button" aria-label={'Monster: ' + label} data-spawn={enemy.spawn}
      aria-pressed={selected} disabled={disabled} onClick={onPick} style={style}
      className={'wd-monster' + warning + (correction ? ' wd-hint' : '')}>
      <span className="wd-figure">
        <MonsterArt variant={battle.words.indexOf(word)} />
        {seconds <= 5 && <b>{seconds}</b>}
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

export const WordDefense = ({ words, targetLanguage = 'German', onVictory, onExit }) => {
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
  const victory = battle.phase === 'victory'
  const selectedEnemy = battle.enemies.find(enemy => enemy.spawn === selection?.spawn)
  const selectedWeapon = battle.weapons.findIndex(word => word.id === selection?.weapon)
  const start = useCallback(() => setStarted(true), [])

  const musicWave = started && !paused && !victory ? battle.wave : 0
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

  const onHide = useEffectEvent(() => {
    if (document.hidden && !victory) pause()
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

  const tick = useEffectEvent(elapsed => {
    if (!playing || document.hidden) return
    const previous = simulation.current
    const next = advanceBattle(previous, elapsed)
    if (next === previous) return
    if (next.hearts < previous.hearts) {
      const missed = previous.enemies.find(enemy => !next.enemies.some(item => item.spawn === enemy.spawn))
      if (missed) setNotice({ breach: true, text: missed.word.german + ' · ' + missed.word.english })
      if (selectedEnemy && !next.enemies.some(enemy => enemy.spawn === selectedEnemy.spawn)) select(null)
      if (pointer.current && next.weapons[pointer.current.index]?.id !== pointer.current.wordId) cancelAim()
      playGameSound('breach')
    } else if (previous.hearts && previous.enemies.some(enemy => {
      const warning = enemy.bornAt + enemy.duration - 3000
      return previous.time < warning && next.time >= warning
    })) {
      playGameSound('warning')
    }
    setBattle(next)
  })

  const moving = playing && needsBattleClock(battle)
  useEffect(() => {
    if (!moving) return
    let previous = performance.now()
    const id = window.setInterval(() => {
      const now = performance.now()
      tick(now - previous)
      previous = now
    }, 1000 / 30)
    return () => window.clearInterval(id)
  }, [moving])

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
      playGameSound(next.misses ? 'cleared' : 'perfect')
      onVictory()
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
    : !battle.hearts ? 'Practice · No time limit' : battle.frenzy ? 'Frenzy time!'
    : selectedWeapon >= 0 ? 'Choose a monster' : selectedEnemy ? 'Choose a cannon' : 'Match a cannon to a monster'

  return (
    <section ref={root} aria-label="Word Defense" className={'wd-game' + (battle.frenzy ? ' wd-frenzy' : '') + (battle.combo >= 10 ? ' wd-gold' : '')}>
      <Hud hearts={battle.hearts} wave={battle.wave} hits={battle.hits} combo={battle.combo}
        paused={!started || paused || victory} onPause={pause} />
      <div className="wd-field">
        <BattlefieldArt />
        <div className="wd-lanes">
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
          <p>Leaving keeps all 10 words ready.<br />The battle will restart at wave 1.</p>
          <DefenseMusicControl compact />
          <button type="button" className="wd-primary" onClick={() => { primeGameSounds({ withMusic: true }); setPaused(false) }}><Play size={16} fill="currentColor" />Resume</button>
          <button type="button" className="wd-secondary" onClick={onExit}>Leave battle</button>
        </div>
      )}
      {victory && (
        <div className="wd-curtain wd-win" role="dialog" aria-label="Battle won">
          <DefenseScene />
          <div className="wd-emblem"><Trophy size={38} /></div>
          <div className="wd-kicker">Word Defense · 3 waves cleared</div>
          <h2>Victory!</h2>
          <strong>10 words · 30 hits</strong>
          <p>Best combo ×{battle.bestCombo} · {battle.misses} {battle.misses === 1 ? 'miss' : 'misses'}</p>
          <button type="button" className="wd-primary" onClick={onExit}>Continue</button>
        </div>
      )}
    </section>
  )
}
