const book = (
  <>
    <path d="M17 7h30a4 4 0 0 1 4 4v38H18a6 6 0 0 0-6 6V12a5 5 0 0 1 5-5" fill="var(--cover, #59c9bc)" />
    <path d="M17 7h4v42h-4a5 5 0 0 0-5 5V12a5 5 0 0 1 5-5" fill="var(--spine, #2c9188)" />
    <path d="M51 46v10H17a5 5 0 0 1 0-10Z" fill="var(--binding, #217572)" />
    <path d="M49 48v6H18a3 3 0 0 1 0-6Z" fill="#f3eed5" />
    <path d="M38 49h7v11l-3.5-2.6L38 60Z" fill="#efb761" />
    <path d="m36 13 3.5 9.5L47 26l-7.5 3.5L36 39l-3.5-9.5L25 26l7.5-3.5Z" fill="#fff3d4" />
  </>
)

const hourglass = (
  <>
    <path d="M16 11h32c0 12-6 16-12 21 6 5 12 9 12 21H16c0-12 6-16 12-21-6-5-12-9-12-21" fill="#fff0ca" />
    <path d="M21 19h22c-2 5-7 9-11 12-4-3-9-7-11-12m0 32c3-5 6-7 11-10 5 3 8 5 11 10" fill="#e79c3f" />
    <circle cx="32" cy="36" r="1.7" fill="#e79c3f" />
    <path d="M15 10h34M15 54h34" stroke="#f6bf66" strokeWidth="7" strokeLinecap="round" />
  </>
)

const skull = (
  <>
    <path d="M9 10Q6 29 20 30l4-8Q14 20 9 10m46 0q3 19-11 20l-4-8q10-2 15-12" fill="#f8c38b" />
    <path d="M12 32c0-12 9-20 20-20s20 8 20 20q0 11-10 13v6q0 4-4 4H26q-4 0-4-4v-6Q12 43 12 32" fill="#ff9078" />
    <path d="M18 29q0 13 11 6zm28 0q0 13-11 6zM32 38l3 5h-6Z" fill="#451e2b" />
    <path d="M29 51v5m6-5v5" stroke="#321f29" strokeWidth="2.8" strokeLinecap="round" />
  </>
)

const relics = { learning: book, review: hourglass, hell: skull }

export const RelicArt = ({ kind }) => (
  <svg aria-hidden="true" viewBox="0 0 64 64">{relics[kind]}</svg>
)
