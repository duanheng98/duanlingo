import { memo, useId } from 'react'

const ink = '#150f1c'
const bone = '#fff9ee'
const shade = '#b4c3db'
const ice = '#8ffaff'

// The barrel, hands and beam share an axis, so the shot stays aligned at any size.
const sight = 'translate(64 127) rotate(-20.5)'

export const DefenseGunner = memo(function DefenseGunner() {
  const glow = useId()
  return (
    <svg aria-hidden="true" viewBox="0 0 390 185" width="100%" className="pointer-events-none block"
      stroke={ink} strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <radialGradient id={glow}>
          <stop stopColor="#fff" stopOpacity=".95" />
          <stop offset=".48" stopColor="#81edff" stopOpacity=".5" />
          <stop offset="1" stopColor="#50dfff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="88" cy="176" rx="83" ry="7" fill="#260e1d" opacity=".52" stroke="none" />

      {/* Two torn tails of the scarf catching the recoil. */}
      <g fill="#211929">
        <path d="M75 78C42 88 39 61 4 74Q22 76 25 86L12 87C35 107 49 85 61 95Q74 99 75 78Z" />
        <path d="M67 83Q46 82 36 104C30 117 20 112 6 124L23 123 16 132C46 131 42 100 74 97Z" />
        <path fill="#594159" stroke="none" d="M20 74Q32 76 40 85L57 86C40 89 35 81 20 74ZM19 122Q36 115 45 100Q39 118 19 122" />
      </g>

      {/* Planted boots, bent knees and the far arm behind the receiver. */}
      <path d="M72 120L47 143 37 154 47 166 81 145Q107 143 111 166L125 160Q129 130 99 125Z" fill="#292438" />
      <path d="M89 142L104 141M64 143L51 154" stroke="#656481" strokeWidth="3" />
      <g fill={bone}>
        <path d="M46 141Q53 146 55 155L44 163Q44 172 34 177L13 176C8 174 10 166 17 158L32 146Q36 135 46 141Z" />
        <path d="M106 159L122 151Q129 149 134 159C147 158 155 167 151 175Q145 181 121 179L109 177Z" />
      </g>
      <path fill={shade} stroke="none" d="M14 173Q25 169 35 156L47 147 52 154 41 162Q40 172 33 175ZM110 165Q121 171 129 164Q130 176 149 173Q144 179 112 175Z" />
      <path d="M29 149Q37 152 39 158M112 164L124 160" fill="none" strokeWidth="2.5" />
      <path d="M61 79Q45 101 62 126Q81 143 102 132L101 113C117 140 136 128 149 112L137 101Q124 117 104 90L94 78Z" fill="#2c253b" />
      <path d="M137 118Q122 132 108 115" fill="none" stroke="#688db7" strokeWidth="3" />
      <path fill="#191523" d="M48 75Q61 91 103 77L106 89Q73 105 53 89Z" />
      <path d="M57 83Q73 94 93 86" fill="none" stroke="#655374" strokeWidth="2.5" />

      {/* Asymmetric bone visor with a swept cheek guard. */}
      <g transform="rotate(-7 81 55)">
        <path d="M52 74Q31 55 46 32Q53 22 67 21L53 11Q75 8 88 20Q107 22 115 41L105 73 76 83Z" fill="#302b41" />
        <path d="M49 38Q55 23 82 23L67 15Q79 15 90 23" fill="#66617d" stroke="none" />
        <path fill={bone} d="M55 49C54 28 76 21 91 24C110 26 121 39 118 60Q117 68 111 70L109 80Q98 88 78 83L74 76Q55 75 55 49Z" />
        <path fill={shade} stroke="none" d="M61 38C56 63 77 73 91 68L83 75 91 82 79 81 75 74Q56 74 57 49Z" />
        <path d="M90 27Q112 29 115 49L110 42 104 43Q102 34 90 27Z" fill={ice} stroke="none" />
        <path d="M59 44Q46 47 43 58L39 49Q30 69 57 78L68 76Q56 64 59 44Z" fill="#bac5dc" />
        <path d="M45 60Q46 69 55 71" stroke={bone} strokeWidth="3" fill="none" />
        <g fill={ink} strokeWidth="2.2">
          <path d="M70 46Q79 51 92 52C93 72 68 70 70 46Z" />
          <path d="M102 52L114 46C116 64 102 69 102 52Z" />
          <path d="M96 62L93 68 100 67Z" />
          <path d="M85 83L84 77M96 83V78M104 81V77" />
        </g>
        <path d="M83 56L89 56 85 61 82 60ZM108 55L112 53 110 58 108 59Z" fill={ice} stroke="none" />
        <path d="M70 33L77 36 74 40 80 43" stroke="#706c80" strokeWidth="2" fill="none" />
      </g>

      <g transform={sight}>
        <g stroke="none">
          <circle cx="158" r="79" fill={'url(#' + glow + ')'} />
          <path d="M126-19L380-40V45L126 21Z" fill="#7dedff" opacity=".22" />
          <path d="M128-13L380-29V32L128 15Z" fill="#77ebff" />
          <path d="M128-9L380-24V26L128 10Z" fill="white" />
        </g>

        {/* Chunky steel barrel and black pump grip. */}
        <path d="M-14-10H67L74-16H124V13H53L43 8H32L21 29H8L10 8L-11 13Z" fill="#45405c" />
        <path d="M-13-10L4-12H50L57-17H124V1H45L29 6H2Z" fill="#a0bdd7" />
        <path d="M2-8H50L57-14H123V-8H57L51-4H11Z" fill="#e1fcff" stroke="none" />
        <path d="M61 0H107L104 15H60Q55 10 61 0Z" fill="#2c395a" />
        <path d="M64 5V11M70 5V11M76 5V11" stroke="#7296bd" strokeWidth="2" />
        <path d="M114-19H133V16H114Z" fill="#344764" />
        <path d="M123-16V13" stroke={ice} strokeWidth="5" />
        <path d="M32-5H44M53-3L60-9H106" fill="none" stroke="#287397" strokeWidth="2.2" />
        <path d="M72-9H105" stroke={ice} strokeWidth="3.5" />
        <path d="M-17-12H-8V15H-17Z" fill="#272337" />

        <g fill={bone}>
          <path d="M11 7Q5-1 13-4Q20-7 26 1L35 2C42 4 39 12 35 15Q36 25 22 25Q9 25 11 7Z" />
          <path d="M79 14Q77 8 84 7Q86 3 92 5Q97 1 101 5Q111 10 102 18L96 24Q86 31 79 14Z" />
        </g>
        <path fill={shade} stroke="none" d="M13 8Q18 19 33 16Q30 24 20 23Q12 21 13 8ZM82 13Q89 22 103 13Q89 34 82 13Z" />
        <path d="M27 8L36 10M32 10L32 15M84 8L87 12M92 6L94 10" fill="none" strokeWidth="2.2" />

        {/* White-hot muzzle flash and thin strips of light around the beam. */}
        <g stroke="none">
          <path d="M129 0L119-31 137-19 146-47 151-29 181-42 171-20 217-23 181-6 202 24 172 20 177 40 152 25 136 37Z" fill="#94f6ff" />
          <path d="M130-4L126-21 143-11 146-35 152-21 171-32 160-13 202-17 182-1 192 16 162 12 169 32 148 15 137 26Z" fill="white" />
          <path fill="#b0fbff" d="M168 24L331 33 237 31ZM211-27L373-40 294-31Z" />
          <path fill="white" d="M155 46L199 34 177 43ZM142-49L162-68 153-52ZM196 36L274 40 224 40Z" />
          <g fill="white">
            <circle cx="110" cy="-28" r="3" />
            <circle cx="168" cy="-45" r="3.5" />
            <circle cx="205" cy="-27" r="5" />
            <circle cx="217" cy="35" r="3" />
            <circle cx="258" cy="28" r="5" />
            <circle cx="289" cy="41" r="2" />
            <circle cx="330" cy="33" r="3.5" />
          </g>
        </g>
      </g>
      <path d="M62 95Q40 95 40 119C39 132 52 143 74 145L80 130Q60 126 60 118Z" fill="#211d2d" />
      <path d="M66 110C63 88 40 89 38 114L44 122Q54 111 66 110Z" fill={bone} />
      <path d="M42 113Q44 101 54 97L49 109 60 109 44 118Z" fill={shade} stroke="none" />
      <path d="M65 127L74 127 72 145 61 144Z" fill="#7297b9" />
    </svg>
  )
})
