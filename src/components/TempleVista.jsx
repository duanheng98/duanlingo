import { useId } from 'react'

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
          <stop stopColor="#0c1930" />
          <stop offset=".62" stopColor="#366575" />
          <stop offset="1" stopColor="#091424" />
        </linearGradient>
        <linearGradient id={id + '-dusk'} x2="0" y2="1">
          <stop stopColor="#091424" stopOpacity="0" />
          <stop offset=".95" stopColor="#091424" />
        </linearGradient>
        <radialGradient id={id + '-light'}>
          <stop stopColor="#ffdc8a" stopOpacity=".55" />
          <stop offset="1" stopColor="#ffbc60" stopOpacity="0" />
        </radialGradient>
      </defs>

      <path fill={paint('sky')} d="M0 0H390V245H0Z" />
      {stars.map(([x, y]) => <circle key={x} cx={x} cy={y} r=".85" fill="#cadaeb" />)}
      <g stroke="#e4be7c" strokeWidth="1.1">
        <circle cx="195" cy="104" r="78" />
        <path d="M195 19L199 26 195 33 191 26ZM131 53L131 61 139 61M259 53V61H251" fill="#132a41" />
        <path d="M195 38V47M115 86L124 88M275 86L266 88" />
      </g>

      <path fill="#244558" d="M0 92L44 77 103 118 130 101 174 132 224 128 275 93 296 104 349 68 390 91V245H0Z" />
      <path fill="#132d43" d="M0 84L70 122 95 112 149 143 242 142 288 121 302 125 361 97 390 105V245H0Z" />
      <path fill="#0b1c31" d="M0 128L68 147 95 141 137 149H252L308 137 331 142 390 123V245H0Z" />

      <g fill="#0b182c">
        <path d="M130 98L195 74 260 98V103H130Z" />
        <path d="M130 98L195 74 260 98M131 98H259" stroke="#e1be82" strokeWidth="1.6" />
        <path d="M195 81L198 88 195 94 192 88Z" fill="#f3ce88" />
        <path d="M173 102H217V144H173Z" />
        {pillars.map(x => (
          <path key={x} transform={'translate(' + x + ' 103)'} d="M-7 0H7V3H4L5 37H7V41H-7V37H-5L-4 3H-7Z" />
        ))}
        <path d="M132 143H258V147H265V154H125V147H132Z" />
      </g>
      <path fill="#274459" d="M132 143H173V145H132ZM217 143H258V145H217ZM125 148H167V150H125ZM223 148H265V150H223Z" />
      <circle cx="195" cy="135" r="32" fill={paint('light')} />
      <path fill="#ffda8b" d="M188 116H202V144H188Z" />
      <path fill="#ffefb8" d="M192 119H198V144H192Z" />
      {[0, 1, 2, 3, 4].map(i => (
        <g key={i} transform={'translate(195 ' + (144 + i * 6) + ') scale(' + (1 + i * .29) + ' 1)'}>
          <path fill="#254154" d="M-22 0H22V2H-22Z" />
          <path fill="#e7b770" d="M-7 0H7V2H-7Z" />
        </g>
      ))}
      <path fill={paint('dusk')} d="M0 146H390V197H0Z" />
      <path fill="#091424" d="M0 195H390V245H0Z" />
    </svg>
  )
}
