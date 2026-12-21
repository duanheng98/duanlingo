import { useEffect, useState } from 'react'
import {
  ArrowLeft, BarChart3, BookOpen, Brain, CalendarDays, ChevronLeft, ChevronRight, Clock3,
  Flame, Headphones, Keyboard, Languages, ListOrdered, Shield, Swords, Trophy, Zap,
} from 'lucide-react'
import { INTERVAL_DAYS } from '../domain/reviewSchedule.js'
import { dailyStats, mostMissed } from '../domain/studyStatistics.js'
import { dayKey, dayRange, reviewForecast, shiftDay, studyStreaks } from '../domain/studyCalendar.js'
import { MonsterArt } from './DefenseArt.jsx'
import './Statistics.css'

const formatDate = (key, options = { month: 'short', day: 'numeric' }) =>
  new Date(key + 'T12:00:00').toLocaleDateString('en-US', options)
const percent = (hits, total) => total ? Math.round(hits * 100 / total) + '%' : '—'
const duration = ms => ms < 60000 ? Math.round(ms / 1000) + 's' : Math.floor(ms / 60000) + 'm'
const dayLabel = count => count === 1 ? '1 day' : count + ' days'
const activity = day => day.answers + day.battles
const volume = day => day.learned + day.reviewed
const sumWords = rows => rows.reduce((total, row) => total + volume(row), 0)
const wordCount = count => count === 1 ? '1 word' : count + ' words'

// Refresh at local midnight, including after a suspended mobile browser wakes.
const useToday = () => {
  const [today, setToday] = useState(() => dayKey(Date.now()))
  useEffect(() => {
    let timer
    const refresh = () => {
      window.clearTimeout(timer)
      const now = new Date()
      setToday(dayKey(now))
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = window.setTimeout(refresh, midnight - now)
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return today
}

const Streak = ({ count }) => (
  <span className="stats-streak"><Flame size={15} fill="currentColor" />{dayLabel(count)}</span>
)

const MainFigures = ({ day, id }) => (
  <span className="stats-figures" id={id}>
    <span><b>{day.learned}</b>New words</span>
    <span><b>{day.reviewed}</b>Reviewed</span>
    <span><b>{percent(day.correct, day.answers)}</b>Accuracy</span>
  </span>
)

export const ProgressCard = ({ stats, onOpen }) => {
  const today = useToday()
  const day = dailyStats(stats, today)
  const { current } = studyStreaks(stats?.days, today)
  const week = dayRange(today, 7).map(date => volume(dailyStats(stats, date)))
  const peak = Math.max(...week)
  return (
    <button className="stats-preview" type="button" onClick={onOpen} aria-label="View statistics" aria-describedby="today-figures">
      <span className="stats-inline">
        <BarChart3 size={17} /> Today’s progress
        {current > 0 && <Streak count={current} />}
        <span className="stats-push stats-spark" aria-hidden="true">
          {peak > 0 && week.map((count, i) => <i key={i} style={{ height: count * 100 / peak + '%' }} />)}
        </span>
        <ChevronRight size={18} />
      </span>
      <MainFigures day={day} id="today-figures" />
    </button>
  )
}

const DaySummary = ({ day, date, isToday }) => (
  <section className="stats-summary" aria-label={isToday ? 'Today’s progress' : 'Daily progress'}>
    <div className="stats-inline">
      <CalendarDays size={16} />
      <h2>{isToday && 'Today · '}{formatDate(date, { month: 'short', day: 'numeric', year: 'numeric' })}</h2>
      <span className="stats-push stats-inline"><Clock3 size={14} /> {duration(day.elapsedMs)}</span>
    </div>
    <MainFigures day={day} />
    <div className="stats-details">
      <span><Shield />{day.promoted} promoted</span>
      <span><Trophy />{day.mastered} mastered</span>
      <span><Flame />{day.rescued} rescued</span>
      <span><Zap />Best combo ×{day.bestCombo}</span>
    </div>
    {activity(day) > 0 && (
      <div className="stats-summary-line">
        {day.answers > 0 && <span>{day.correct}/{day.answers} correct</span>}
        {day.battles > 0 && <span>{day.wins}/{day.battles} battles won</span>}
      </div>
    )}
  </section>
)

const WordTrends = ({ stats, today }) => {
  const [period, setPeriod] = useState(7)
  const [selected, setSelected] = useState(null)
  const rows = dayRange(today, 2 * period).map(date => ({ date, ...dailyStats(stats, date) }))
  const current = rows.slice(period)
  const previous = rows.slice(0, period)
  const total = sumWords(current)
  const previousTotal = sumWords(previous)
  const max = Math.max(1, ...current.map(volume))
  const focus = current.find(row => row.date === selected) ?? current.at(-1)
  const describe = row => formatDate(row.date) + ' · ' + row.learned + ' new · ' + row.reviewed + ' reviewed'

  return (
    <section className="stats-panel" aria-label="Word trends">
      <div className="stats-inline">
        <h2>Word trends</h2>
        <div className="stats-period stats-push" role="group" aria-label="Trend range">
          {[7, 30, 90].map(days => (
            <button type="button" key={days} aria-label={days + ' days'} aria-pressed={period === days}
              onClick={() => { setPeriod(days); setSelected(null) }}>{days}d</button>
          ))}
        </div>
      </div>
      <div className="stats-period-total">
        <b>{total}</b> {total === 1 ? 'word' : 'words'} <span>vs {previousTotal} in the previous {period} days</span>
      </div>
      <div className="stats-bars" data-period={period}>
        {current.map(row => (
          <span key={row.date} className="stats-column" aria-hidden="true" data-focus={row === focus}>
            {period === 7 && volume(row) > 0 && <b>{volume(row)}</b>}
            {row.reviewed > 0 && <i className="stats-reviewed" style={{ height: row.reviewed * 100 / max + '%' }} />}
            {row.learned > 0 && <i style={{ height: row.learned * 100 / max + '%' }} />}
          </span>
        ))}
        {!total && <span className="stats-no-words">No words completed in this period</span>}
        <input type="range" min={0} max={period - 1} aria-label="Inspect a day" aria-valuetext={describe(focus)}
          style={{ '--bar-width': 100 / period + '%' }}
          value={current.indexOf(focus)} onChange={event => setSelected(current[event.target.value].date)} />
      </div>
      <div className="stats-axis" aria-hidden="true">
        {period === 7
          ? current.map(row => <span key={row.date}>{formatDate(row.date, { weekday: 'short' })}</span>)
          : [current[0], current[Math.floor(period / 2)], current.at(-1)].map(row => <span key={row.date}>{formatDate(row.date)}</span>)}
      </div>
      <div className="stats-legend" aria-live="polite">
        <b>{formatDate(focus.date)}</b>
        <span>{focus.learned} new</span><span>{focus.reviewed} reviewed</span>
      </div>
    </section>
  )
}

const heatLevel = day => {
  const count = volume(day)
  return !activity(day) ? 0 : count < 10 ? 1 : count < 20 ? 2 : count < 30 ? 3 : 4
}

const ActivityCalendar = ({ stats, today, streaks }) => {
  const [selection, select] = useState(null)
  const selected = selection ?? today
  const month = selected.slice(0, 7)
  const first = month + '-01'
  const start = new Date(first + 'T12:00:00')
  const count = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate()
  const next = shiftDay(first, count)
  const previous = shiftDay(first, -1)
  const earliest = Object.keys(stats?.days ?? {}).sort()[0] ?? today
  const selectedDay = dailyStats(stats, selected)
  const weekday = (new Date(today + 'T12:00:00').getDay() + 6) % 7
  const thisWeek = dayRange(today, weekday + 1)
  const lastWeek = dayRange(shiftDay(thisWeek[0], -1), 7)
  const weekTotal = dates => sumWords(dates.map(date => dailyStats(stats, date)))
  return (
    <section className="stats-panel" aria-label="Activity calendar">
      <h2>Study calendar</h2>
      <div className="stats-streaks">
        <span><b>{streaks.current}</b>Day streak</span>
        <span><b>{streaks.longest}</b>Best streak</span>
        <span><b>{streaks.thisMonth}</b>Days this month</span>
      </div>
      <div className="stats-weeks">
        <span>This week <b>{wordCount(weekTotal(thisWeek))}</b></span>
        <span>Last week <b>{wordCount(weekTotal(lastWeek))}</b></span>
      </div>
      <div className="stats-month">
        <button type="button" aria-label="Previous month" disabled={earliest >= first} onClick={() => select(previous)}><ChevronLeft size={18} /></button>
        <b>{formatDate(first, { month: 'long', year: 'numeric' })}</b>
        <button type="button" aria-label="Next month" disabled={next > today}
          onClick={() => select(next.slice(0, 7) === today.slice(0, 7) ? null : next)}><ChevronRight size={18} /></button>
      </div>
      <div className="stats-grid">
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => <span key={d}>{d}</span>)}
        {Array.from({ length: count }, (_, i) => {
          const date = shiftDay(first, i)
          const day = dailyStats(stats, date)
          return (
            <button type="button" key={date} data-heat={heatLevel(day)} disabled={date > today}
              aria-pressed={selected === date} aria-current={date === today ? 'date' : undefined}
              aria-label={formatDate(date, { month: 'long', day: 'numeric', year: 'numeric' })}
              style={i === 0 ? { gridColumnStart: (start.getDay() + 6) % 7 + 1 } : undefined}
              onClick={() => select(date === today ? null : date)}>{i + 1}</button>
          )
        })}
      </div>
      <div className="stats-key">Less {[0, 1, 2, 3, 4].map(level => <i key={level} data-heat={level} />)} More</div>
      <div aria-live="polite">
        {activity(selectedDay)
          ? <DaySummary day={selectedDay} date={selected} />
          : <p>{formatDate(selected)} · No study recorded.</p>}
      </div>
    </section>
  )
}

const Forecast = ({ words, today }) => {
  const next = reviewForecast(words, new Date(today + 'T12:00:00'))
  const high = Math.max(1, ...next.map(entry => entry.count))
  return (
    <section className="stats-panel" aria-label="Review forecast">
      <h2>Review forecast</h2>
      <p>Words scheduled to come due over the next 7 days.</p>
      <div className="stats-forecast">
        {next.map(({ date, count }) => (
          <div key={date}>
            <span>{formatDate(date, { weekday: 'short' })}</span>
            <span>{formatDate(date)}</span>
            <div className="stats-track"><i style={{ width: count * 100 / high + '%' }} /></div>
            <b>{count}</b>
          </div>
        ))}
      </div>
    </section>
  )
}

const AccuracyRow = ({ label, record, icon: Icon }) => {
  const correct = record?.correct ?? 0
  const total = record?.total ?? 0
  return (
    <div className="stats-accuracy">
      <div className="stats-inline">
        {Icon && <Icon size={16} />}
        <span>{label}</span>
        <small className="stats-push">{total > 0 && (correct + '/' + total)}</small>
        <b>{percent(correct, total)}</b>
      </div>
      <div className="stats-track"><i style={{ width: total ? percent(correct, total) : 0 }} /></div>
    </div>
  )
}

const Memory = ({ stats, language }) => (
  <>
    <section className="stats-panel">
      <h2>Accuracy by skill</h2>
      <p>All answers in Learning, Review and Hell Training, including retries and timeouts.</p>
      {[
        ['reverseSelect', language + ' → English', Languages],
        ['select', 'English → ' + language, BookOpen],
        ['listening', 'Listening', Headphones],
        ['sentence', 'Sentence building', ListOrdered],
        ['spelling', 'Spelling', Keyboard],
      ].map(([task, label, icon]) => (
        <AccuracyRow key={task} label={label} record={stats?.tasks?.[task]} icon={icon} />
      ))}
    </section>
    <section className="stats-panel stats-intervals">
      <h2>First try by review interval</h2>
      <p>Only the first question for each word in a review counts. Late reviews use their scheduled interval.</p>
      {INTERVAL_DAYS.map(days => (
        <AccuracyRow key={days} label={dayLabel(days)} record={stats?.intervals?.[days]} />
      ))}
    </section>
  </>
)

const Defense = ({ stats, words }) => {
  const { battles = 0, wins = 0, perfect = 0, passed = 0, bestCombo = 0 } = stats?.defense ?? {}
  const missed = mostMissed(stats, words)
  return (
    <>
      <section className="stats-defense">
        <div className="stats-creature"><MonsterArt variant={0} /></div>
        <h2>Word Defense</h2>
        <div><b>{percent(wins, battles)}</b> win rate</div>
        <span>{wins} wins in {battles} {battles === 1 ? 'battle' : 'battles'}</span>
        <div className="stats-streaks">
          <span><b>{perfect}</b>Perfect wins</span>
          <span><b>{battles ? (passed / battles).toFixed(1) : '—'}</b>Passed / battle</span>
          <span><b>×{bestCombo}</b>Best combo</span>
        </div>
      </section>
      <section className="stats-panel">
        <h2>Most missed words</h2>
        <p>Up to 10 words with the most wrong matches and breaches across completed battles.</p>
        <ol className="stats-missed">
          {missed.map((word, i) => (
            <li key={typeof word.id + word.id}>
              <small>{i + 1}</small><div><b>{word.german}</b><span>{word.english}</span></div>
              <strong>{word.misses} {word.misses === 1 ? 'miss' : 'misses'}</strong>
            </li>
          ))}
        </ol>
        {!missed.length && <div className="stats-empty">No misses recorded yet.</div>}
      </section>
      <p>Each victory or defeat counts as one battle. Leaving early doesn’t count. A perfect win has no wrong matches or breaches.</p>
    </>
  )
}

const tabs = [['Activity', <BarChart3 size={16} />], ['Memory', <Brain size={16} />], ['Defense', <Swords size={16} />]]

export const Statistics = ({ deck, onBack }) => {
  const [tab, setTab] = useState('Activity')
  const today = useToday()
  const stats = deck.statistics
  const day = dailyStats(stats, today)
  const streaks = studyStreaks(stats?.days, today)
  return (
    <div className="study-statistics">
      <header>
        <div className="stats-inline">
          <button type="button" aria-label="Back to dashboard" onClick={onBack}><ArrowLeft size={21} /></button>
          <div className="stats-heading"><h1>Statistics</h1><span>{deck.title || deck.language}</span></div>
          <Streak count={streaks.current} />
        </div>
        <nav aria-label="Statistics sections">
          {tabs.map(([name, icon]) => (
            <button type="button" key={name} onClick={() => setTab(name)} aria-pressed={tab === name}>
              {icon}{name}
            </button>
          ))}
        </nav>
      </header>
      <main key={tab}>
        {tab === 'Activity' && (
          <>
            <DaySummary day={day} date={today} isToday />
            {!activity(day) && <p>Finish a word’s basic exercises to count it here. Word Defense promotions count on the day you win.</p>}
            <WordTrends stats={stats} today={today} />
            <ActivityCalendar today={today} stats={stats} streaks={streaks} />
            <Forecast words={deck.words} today={today} />
            <p>New and reviewed words count once after basic exercises. Study time includes active practice and completed battles. Arcade games are separate.</p>
          </>
        )}
        {tab === 'Memory' && <Memory stats={stats} language={deck.language || 'German'} />}
        {tab === 'Defense' && <Defense stats={stats} words={deck.words} />}
      </main>
    </div>
  )
}
