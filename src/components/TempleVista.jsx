import { useId } from 'react'
import './TempleVista.css'

const pillars = [143, 160, 177, 213, 230, 247]
const stars = [[55, 76], [95, 43], [111, 87], [154, 26], [175, 65], [216, 50], [268, 32], [296, 79], [327, 59]]

export const TempleVista = () => {
  const id = useId()
  const paint = name => 'url(#' + id + '-' + name + ')'
  return (
    <svg aria-hidden="true" focusable="false" width="100%" height="100%"
      viewBox="0 0 390 245" preserveAspectRatio="xMidYMid slice" fill="none">
      <defs>
        <linearGradient id={id + '-sky'} x2="0" y2="1">
          <stop stopColor="var(--vista-zenith, #0c1930)" />
          <stop offset=".62" stopColor="var(--vista-horizon, #366575)" />
          <stop offset="1" stopColor="var(--ink, #091424)" />
        </linearGradient>
        <linearGradient id={id + '-dusk'} x2="0" y2="1">
          <stop stopColor="var(--ink, #091424)" stopOpacity="0" />
          <stop offset=".95" stopColor="var(--ink, #091424)" />
        </linearGradient>
        <radialGradient id={id + '-light'}>
          <stop stopColor="#ffdc8a" stopOpacity=".55" />
          <stop offset="1" stopColor="#ffbc60" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + '-corona'}>
          <stop offset=".12" stopColor="#fffef0" />
          <stop offset=".22" stopColor="#ffde88" stopOpacity=".93" />
          <stop offset=".53" stopColor="#fff6c9" stopOpacity=".66" />
          <stop offset="1" stopColor="#ffffe1" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + '-sandstone'}>
          <stop stopColor="#954725" />
          <stop offset=".33" stopColor="#c67137" />
          <stop offset=".37" stopColor="#ffd68a" />
          <stop offset=".83" stopColor="#ffedb9" />
          <stop offset="1" stopColor="#d4954d" />
        </linearGradient>
        <linearGradient id={id + '-sand'} x2="0" y2="1">
          <stop stopColor="#ffe199" />
          <stop offset="1" stopColor="#e99246" />
        </linearGradient>
      </defs>

      <path fill={paint('sky')} d="M0 0H390V245H0Z" />
      <g className="vista-night">
        {stars.map(([x, y]) => <circle key={x} cx={x} cy={y} r=".85" fill="#cadaeb" />)}
      </g>
      <g className="vista-day">
        <circle className="vista-corona" cx="195" cy="58" r="89" fill={paint('corona')} />
        <path fill="#fffbed" opacity=".58" d="M0 64L61 65 116 68H0ZM390 80L277 82 336 78H390ZM94 85L140 87H57Z" />
        <circle cx="195" cy="58" r="18" stroke="#ad7129" strokeWidth=".7" />
        <circle cx="195" cy="58" r="13" fill="#482c32" stroke="#fffce9" strokeWidth="2" />
        <path fill="#fff6c6" d="M195 39L197 55 223 58 197 61 195 74 193 61 167 58 193 55Z" />
        <path className="vista-glints" fill="#ffffec"
          d="M152 61l1 4 3 1-3 1-1 4-1-4-3-1 3-1Zm82-16 1 4 3 1-3 1-1 4-1-4-3-1 3-1Zm7 31 1 3 2 1-2 1-1 3-1-3-2-1 2-1Z" />
      </g>
      <g stroke="var(--vista-arc, #e4be7c)" strokeWidth="1.1">
        <circle cx="195" cy="104" r="78" />
        <path d="M195 19L199 26 195 33 191 26ZM131 53L131 61 139 61M259 53V61H251" fill="var(--vista-jewel, #132a41)" />
        <path d="M195 38V47M115 86L124 88M275 86L266 88" />
      </g>

      <g className="vista-night">
        <path fill="#244558" d="M0 92L44 77 103 118 130 101 174 132 224 128 275 93 296 104 349 68 390 91V245H0Z" />
        <path fill="#132d43" d="M0 84L70 122 95 112 149 143 242 142 288 121 302 125 361 97 390 105V245H0Z" />
        <path fill="#0b1c31" d="M0 128L68 147 95 141 137 149H252L308 137 331 142 390 123V245H0Z" />
      </g>
      <g className="vista-day">
        {/* The sun catches the east faces of two pyramids beyond the dunes. */}
        <path fill="#dc9151" d="M54 129 99 90 137 129ZM0 133 65 73 125 133Z" />
        <path fill="#ffda87" d="M99 90 137 129H112ZM65 73 125 133H85Z" />
        <path fill="#fff4be" d="M65 73 73 81H68ZM99 90 107 98H102Z" />
        <path fill="#df9452" d="M242 129L282 110 301 108 309 97 317 96 320 91 350 91 356 103 370 105 376 100 390 98V148Z" />
        <path fill="#bd663b" d="M339 91H350L356 103 370 105 375 117 343 113Z" />
        <path fill="#f3ae5a" d="M0 108C55 111 68 131 126 116S228 140 278 119 346 103 390 118V187H0Z" />
        <path fill="#a95632" d="M286 136L288 89 292 81 296 89 298 136ZM302 129L305 105 312 103 309 129Z" />
        <path fill="#ffdc8d" d="M292 81V136H298L296 89ZM309 104 312 103 309 129H306Z" />
        <path fill={paint('sand')} d="M0 95C57 96 85 146 159 131S239 150 304 126Q359 99 390 109V200H0Z" />
        <path fill="#ce6c34" d="M0 95C55 96 75 139 158 131 88 159 53 131 0 124ZM390 109C333 103 317 141 245 136Q307 162 390 132Z" />
        <path fill="#f6b85d" d="M0 134Q61 121 116 147L180 162H0ZM390 122Q360 120 265 153H390Z" />
        <path fill="#b75831" d="M0 137Q34 131 100 146L0 162ZM390 128Q344 130 293 147L390 161Z" />
        <path stroke="#fff0b0" strokeWidth="1.3" d="M0 95C49 96 80 134 132 132M260 136C316 135 335 102 390 109" />
      </g>

      <g fill="var(--vista-temple, #0b182c)" style={{ '--vista-sandstone': paint('sandstone') }}>
        <path d="M130 98L195 74 260 98V103H130Z" />
        <path d="M130 98L195 74 260 98M131 98H259" stroke="#e1be82" strokeWidth="1.6" />
        <path d="M195 81L198 88 195 94 192 88Z" fill="#f3ce88" />
        <path className="vista-day" d="M141 103H249V144H141Z" />
        <path d="M173 102H217V144H173Z" />
        {pillars.map(x => (
          <path className="vista-column" key={x} transform={'translate(' + x + ' 103)'} d="M-7 0H7V3H4L5 37H7V41H-7V37H-5L-4 3H-7Z" />
        ))}
        <path d="M132 143H258V147H265V154H125V147H132Z" />
      </g>
      <path fill="var(--vista-step, #274459)" d="M132 143H173V145H132ZM217 143H258V145H217ZM125 148H167V150H125ZM223 148H265V150H223Z" />
      <circle cx="195" cy="135" r="32" fill={paint('light')} />
      <path fill="#ffda8b" d="M188 116H202V144H188Z" />
      <path fill="#ffefb8" d="M192 119H198V144H192Z" />
      {[0, 1, 2, 3, 4].map(i => (
        <g key={i} transform={'translate(195 ' + (144 + i * 6) + ') scale(' + (1 + i * .29) + ' 1)'}>
          <path fill="var(--vista-step, #254154)" d="M-22 0H22V2H-22Z" />
          <path fill="#e7b770" d="M-7 0H7V2H-7Z" />
        </g>
      ))}
      <path fill={paint('dusk')} d="M0 146H390V197H0Z" />
      <path fill="var(--ink, #091424)" d="M0 195H390V245H0Z" />
    </svg>
  )
}
