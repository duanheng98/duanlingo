import { memo, useId } from 'react'
import { BattlefieldArt } from './DefenseLandscape.jsx'
import { DefenseGunner } from './DefenseGunner.jsx'

const ink = '#190f18'

const Pair = ({ children }) => (
  <>{children}<g transform="translate(120 0) scale(-1 1)">{children}</g></>
)

// Two layers of hand-drawn flame surround an almost white core. The outline
// leans into the wind while the eyes stay level enough to read at 48 px.
const Fireball = ({ wild }) => (
  <>
    <path d="M56 102C21 103 7 76 19 51Q24 38 18 27Q27 29 32 40C38 16 70 27 66 5Q83 12 74 28Q93 24 96 10Q105 28 88 42Q99 44 108 34Q107 49 95 59C99 79 82 100 56 102Z" fill="#dc2518" />
    <path d="M19 72Q13 59 28 48L30 58C40 29 68 43 84 23Q83 35 71 44Q84 47 94 37Q89 52 79 55Q89 62 91 56C92 83 73 99 47 97Z" fill="#ff8121" stroke="none" />
    <path d="M23 66C26 49 49 41 59 33Q59 41 54 46Q82 42 86 31Q87 44 74 56Q81 60 89 53Q91 75 78 87Q64 103 42 97C25 93 19 79 23 66Z" fill="#ffdd4b" stroke="none" />
    <path d="M24 70C27 52 42 52 52 44L50 51Q67 54 80 46L71 60Q78 62 84 59C87 74 71 96 52 96C33 97 20 85 24 70Z" fill="#fffacc" stroke="none" />
    <path d="M41 33Q45 26 60 23M80 34L88 29" stroke="#351017" strokeWidth="2.6" fill="none" />
    <g fill={ink} stroke="none" transform="rotate(10 51 71)">
      {wild ? <path d="M30 63L46 71Q33 78 30 63M71 63L55 71Q68 78 71 63" /> : (
        <><ellipse cx="36" cy="69" rx="4.3" ry="5.6" /><ellipse cx="65" cy="68" rx="4.3" ry="5.6" /></>
      )}
    </g>
    <path d="M31 19Q28 9 40 6Q42 18 31 19Z" fill="#ff8834" strokeWidth="2.6" />
  </>
)

const Frost = ({ fierce }) => (
  <>
    <path d="M84 76C76 103 28 112 15 83Q6 66 21 50Q18 40 28 28Q25 37 35 37C44 18 70 31 80 14L78 25Q96 17 107 4C112 27 96 29 93 40Q105 42 114 28C113 50 89 55 84 76Z" fill="#519aea" stroke="#122038" />
    <path d="M26 50C18 23 61 46 90 23Q86 37 69 44Q95 37 102 26Q103 43 77 54Q87 53 89 47C89 73 76 91 52 98Q9 99 15 67Z" fill="#9becff" stroke="none" />
    <path d="M58 93C29 108 3 82 21 56Q10 51 16 38Q21 50 33 42Q36 35 55 36Q77 34 87 28Q84 41 64 48Q74 53 87 42C78 59 66 55 71 66Q79 67 83 61Q80 82 58 93Z" fill="#eaffff" stroke="#204978" strokeWidth="2.4" />
    <path d="M26 52Q34 43 54 44M87 31Q102 24 103 16" stroke="white" fill="none" />
    <g fill="#a5eaff" stroke="#1b2b49" strokeWidth="3.3" transform="rotate(8 47 71)">
      <path d="M20 60Q28 66 39 68Q39 76 30 76Q21 75 20 60ZM48 69Q61 66 69 57C68 75 54 81 48 69Z" />
      {fierce && <path d="M33 84L40 81 45 84 52 81 56 84" fill="none" />}
    </g>
    <path d="M93 70Q96 62 103 59Q101 69 93 70Z" fill="#cdfaff" strokeWidth="2.4" />
  </>
)

const Imp = ({ shade, mood }) => (
  <g transform="rotate(-5 60 61)">
    <path d="M42 67C54 78 19 86 38 101L44 96Q57 102 65 96L80 99C61 82 88 80 77 63Z" fill={shade} />
    <path d="M52 76Q65 82 56 92L68 95Q60 89 71 74Z" fill="#711e22" opacity=".65" stroke="none" />
    <path d="M18 45Q14 30 32 23Q62 7 89 23Q108 26 105 48C102 67 78 79 63 77Q35 76 18 45Z" fill={shade} />
    <path d="M22 44Q28 36 42 37C35 30 41 25 51 19Q29 23 22 32ZM58 75Q86 66 89 42L101 38Q107 62 75 73Z" fill="#75202a" opacity=".6" stroke="none" />
    <Pair>
      <path d="M32 36C25 33 12 28 15 10Q-1 29 15 41Q27 50 32 36Z" fill="#9c341a" />
      <path d="M13 21Q11 33 25 36" stroke="#ffba59" strokeWidth="3" fill="none" />
    </Pair>
    <g fill="#271016" strokeWidth="3.4">
      {mood === 0 && <><path d="M36 43L46 47Q37 53 36 43M80 43L70 47Q79 53 80 43" /><path d="M42 60Q48 66 56 57Q64 66 71 59" fill="none" /></>}
      {mood === 1 && <><circle cx="42" cy="46" r="3" /><circle cx="76" cy="46" r="3" /><path d="M49 61L57 57 65 61" fill="none" /></>}
      {mood === 2 && <><path d="M36 44L47 50M79 44L68 50M39 59Q60 63 75 57Q56 75 39 59" /><path d="M46 60L50 65 53 61M62 61L66 65 69 60" fill="white" stroke="none" /></>}
    </g>
  </g>
)

const EmberBat = () => (
  <>
    <Pair>
      <path d="M47 54Q28 22 4 25Q9 36 5 64Q17 50 26 68L45 80Z" fill="#5b3048" />
      <path d="M42 62Q23 39 12 35L12 50L26 48L33 60Z" fill="#cd4f36" stroke="none" />
    </Pair>
    <path d="M37 74Q23 52 37 23L52 38Q60 35 68 38L84 21Q96 51 83 77Q69 97 60 100Q43 89 37 74Z" fill="#301f35" />
    <Pair>
      <path d="M40 52L55 61Q43 71 40 52Z" fill="#ffbe40" stroke="#ff7731" strokeWidth="2.3" />
      <path d="M49 73L55 74 53 81Z" stroke="none" fill="#fff9cc" />
    </Pair>
  </>
)

const creatures = [
  <Fireball key="spark" />, <Imp key="imp" shade="#f77229" mood={0} />, <Frost key="ice" />,
  <Fireball key="blaze" wild />, <Imp key="devil" shade="#ee5431" mood={2} />, <EmberBat key="bat" />,
  <Frost key="storm" fierce />, <Imp key="cinder" shade="#ff9535" mood={1} />,
  <Fireball key="flare" />, <Frost key="chill" />,
]

export const MonsterArt = memo(function MonsterArt({ variant = 0 }) {
  const index = variant % creatures.length
  const flipped = [3, 6, 8, 9].includes(index)
  return (
    <svg aria-hidden="true" viewBox="0 0 120 108" width="100%" height="100%"
      className="wd-sprite pointer-events-none block" stroke={ink} strokeWidth="4"
      strokeLinecap="round" strokeLinejoin="round">
      <g transform={flipped ? 'translate(120 0) scale(-1 1)' : undefined}>
        {creatures[index]}
      </g>
    </svg>
  )
})

export const CannonArt = memo(function CannonArt({ active = false }) {
  const id = useId()
  const light = active ? '#fff29f' : '#acffff'
  const plate = active ? '#ffbc55' : '#bdd8ec'
  const steel = active ? '#b76529' : '#5a7b9b'
  return (
    <svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 120 98"
      className="pointer-events-none block" stroke="#0f0c16" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
      <defs>
        <linearGradient id={id} x2="1" y2="0">
          <stop stopColor={steel} /><stop offset=".29" stopColor={plate} />
          <stop offset=".67" stopColor={plate} /><stop offset=".68" stopColor={steel} />
        </linearGradient>
      </defs>
      <path fill="#42384a" d="M9 85L20 65 46 57H80L98 65 111 85 105 92H15Z" />
      <path fill={steel} d="M22 76L34 54H86L98 76 84 92H36Z" />
      <path fill={'url(#' + id + ')'} d="M37 18H83L88 67Q82 81 60 81Q38 81 32 67Z" />
      <path d="M34 52Q60 63 86 52L88 65Q60 79 32 65Z" fill="#263148" strokeWidth="3.5" />
      <path d="M40 59L51 62M61 63L68 62M78 61L82 60" stroke={light} strokeWidth="4" />
      <path fill={'url(#' + id + ')'} d="M31 16V31C33 48 87 48 89 31V16Z" />
      <ellipse cx="60" cy="17" rx="29" ry="12.5" fill={plate} />
      <ellipse cx="60" cy="17" rx="21" ry="8" fill="#132135" stroke="none" />
      <ellipse cx="60" cy="18" rx="16.5" ry="5.5" fill={light} stroke="none" />
      <Pair>
        <path d="M18 65L26 58H37L44 83 34 90H18Z" fill={steel} strokeWidth="4" />
        <path d="M22 65L30 64 36 82H22Z" stroke="none" fill={plate} />
      </Pair>
      <path d="M48 38L61 39M42 45L51 47" fill="none" stroke="#fff" strokeWidth="3" />
      {active && <path d="M11 19L23 22M17 7L24 12M109 19L97 22M103 7L96 12" stroke={light} />}
    </svg>
  )
})

// The intro, demo and victory screen all share the same illustrated scene.
export const DefenseScene = memo(function DefenseScene() {
  return (
    <>
      <BattlefieldArt />
      <div className="wd-cast" aria-hidden="true">
        <div className="wd-gunner"><DefenseGunner /></div>
        <div className="wd-invader wd-distant"><MonsterArt variant={8} /></div>
        <div className="wd-invader wd-spark"><MonsterArt variant={0} /></div>
        <div className="wd-invader wd-imp"><MonsterArt variant={1} /></div>
        <div className="wd-invader wd-frost"><MonsterArt variant={2} /></div>
      </div>
    </>
  )
})
