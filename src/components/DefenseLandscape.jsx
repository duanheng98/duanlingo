import { memo, useId } from 'react'

// Each course is a little wider and deeper than the one behind it. Build the
// silhouettes and bevels once so combat ticks never recompute the stonework.
const depths = [0, 9, 22, 39, 62]
const courses = depths.slice(1).map((bottom, row) => {
  const top = depths[row]
  const project = (column, depth) => Math.round(200 + (column + (row % 2) * 0.5) * (31 + depth * 0.4))
  const rise = x => Math.round((x - 200) ** 2 / 4100)
  let stones = ''
  let light = ''
  let shade = ''
  for (let column = -8; column <= 7; column++) {
    const a = project(column, top)
    const b = project(column + 1, top)
    if (b < 0 || a > 400) continue
    const c = project(column + 1, bottom)
    const d = project(column, bottom)
    const wobble = (column + 8 + row) % 3 - 1
    const y = 444 + top + wobble
    const ya = y + rise(a)
    const yb = y + rise(b)
    const yc = 444 + bottom + rise(c)
    const yd = 444 + bottom + rise(d)
    stones += `M${a + 3} ${ya}L${b - 3} ${yb}l3 2L${c - 1} ${yc - 2}l-3 2L${d + 4} ${yd}l-3 -2L${a} ${ya + 3}Z`
    light += `M${a + 4} ${ya + 1}L${b - 3} ${yb + 1}l-5 2L${a + 3} ${ya + 3}Z`
    shade += `M${d + 4} ${yd - 1}L${c - 4} ${yc - 1}l2 -3L${d + 9} ${yd - 3 - row}Z`
  }
  return { stones, light, shade }
})

const embers = [
  [24, 51], [42, 87], [161, 29], [294, 91], [382, 66], [331, 141],
  [91, 187], [12, 208], [202, 165], [263, 225], [365, 237], [389, 218],
  [114, 281], [44, 315], [52, 303], [323, 289], [374, 332], [184, 337],
]

export const BattlefieldArt = memo(function BattlefieldArt() {
  const id = useId()
  const paint = name => `url(#${id}-${name})`
  return (
    <svg aria-hidden="true" width="100%" height="100%" className="wd-landscape pointer-events-none absolute inset-0"
      viewBox="0 0 400 500" preserveAspectRatio="none" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <linearGradient id={id + '-sky'} x2="0" y2="1">
          <stop stopColor="#3a100e" />
          <stop offset=".23" stopColor="#61180f" />
          <stop offset=".51" stopColor="#bc3d26" />
          <stop offset=".72" stopColor="#ff8851" />
          <stop offset="1" stopColor="#ffbd79" />
        </linearGradient>
        <radialGradient id={id + '-heat'}>
          <stop stopColor="var(--sand-dust, #ffcf89)" stopOpacity=".84" />
          <stop offset=".5" stopColor="var(--sand-dust, #ff8344)" stopOpacity=".48" />
          <stop offset="1" stopColor="var(--sand-dust, #ff6829)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + '-road'} gradientUnits="userSpaceOnUse" x1="0" x2="400">
          <stop stopColor="var(--road-edge, #663636)" />
          <stop offset=".22" stopColor="var(--road-stone, #a05d55)" />
          <stop offset=".45" stopColor="var(--road-sun, #e9a485)" />
          <stop offset=".56" stopColor="var(--road-glow, #fbc4a7)" />
          <stop offset=".83" stopColor="var(--road-stone, #9b5652)" />
          <stop offset="1" stopColor="var(--road-edge, #633134)" />
        </linearGradient>
      </defs>
      <g className="wd-night">
        <rect width="400" height="500" fill={paint('sky')} />
        <ellipse cx="204" cy="369" rx="283" ry="187" fill={paint('heat')} />
      </g>
      <g className="wd-desert" fill="#fff3c8">
        <path opacity=".36" d="M0 94L36 91 61 98 133 102 83 105 0 102ZM400 62L369 63 351 72 287 79 400 74Z" />
        <path opacity=".58" d="M0 174L69 186 52 187 107 194 0 189ZM400 251L334 254 310 263 249 269 400 263Z" />
        <path opacity=".48" d="M0 297L94 306 77 310 169 313 0 312ZM400 150L324 160 343 160 277 167 400 159Z" />
      </g>
      <path fill="var(--sand-dust, #ffb361)" opacity=".14" d="M-5 257Q47 245 115 246L72 249 84 250 0 260Z
        M289 182Q354 170 407 152V161L363 170 371 168Z M247 318Q296 309 344 309L313 312 316 313Z" />
      {embers.map(([x, y], i) => (
        <g key={x} transform={`translate(${x} ${y}) rotate(${i % 2 ? 19 : -21})`} opacity={i % 3 ? 0.6 : 0.95}>
          <circle r="6" fill={paint('heat')} />
          <path fill="var(--sand-dust, #ffc068)" d={i % 3 ? 'M0 -2L1 0 0 2 -1 1Z' : 'M1 -4Q2 3 0 3T1 -4'} />
        </g>
      ))}
      <g className="wd-desert">
        <path fill="#d98944" d="M0 254H30L35 269 49 273 53 302 76 312 123 330H0ZM400 221H371L366 237 351 239 348 275 329 287 318 303 264 322H400Z" />
        <path fill="#b96638" d="M0 257H16L21 296 58 322H0ZM400 225H385L380 274 368 280 363 300 317 323H400Z" />
        <path fill="#ffe4a0" opacity=".56" d="M0 294Q92 308 153 312L0 308ZM400 282Q365 290 288 298L400 292Z" />
        <path fill="#f3ae4c" d="M0 314C62 294 114 349 187 329S315 279 400 316V459H0Z" />
        <path fill="#c86425" d="M400 316C319 279 251 341 172 348Q286 324 400 370Z" />
        <path fill="#ffcc5e" d="M0 345C79 298 168 363 226 363S323 330 400 342V459H0Z" />
        <path fill="#de7826" d="M0 345C80 298 131 385 218 388Q118 368 0 405Z" />
        <path fill="#efa039" d="M0 391C127 434 272 314 400 359V459H0Z" />
        <path fill="#b64d1e" d="M400 359C328 330 265 407 140 409Q279 404 400 443Z" />
        <path fill="#faaf40" d="M0 387C99 358 183 433 269 425S358 386 400 388V460H0Z" />
        <path fill="#9b401e" d="M0 387C68 371 110 429 218 451H0ZM400 388Q371 386 288 442L400 459Z" />
        <path fill="none" stroke="#ffe59a" strokeWidth="2" d="M0 345C79 298 168 363 226 363M0 387C99 358 183 433 269 425S358 386 400 388" />
      </g>
      <g className="wd-night" strokeWidth="2">
        <path stroke="#88403a" fill="#b66150" d="M-3 333L26 320 46 330 60 328 91 349 130 343 160 329 176 329
          184 323 205 335 222 334 246 348 256 346 277 355 321 333 334 334 358 312 367 316 389 309 403 314V467H-3Z" />
        <path fill="#8a4846" d="M186 325L205 336 222 335 245 350 171 376 196 344 181 345Z
          M358 314L367 317 389 311 372 342 305 365 345 334 339 335Z" />
        <path stroke="#45202a" fill="#825058" d="M-4 353L31 347 55 357 72 355Q116 366 151 358L173 353
          208 360 228 351 248 353 260 348 280 351 308 337 319 340 333 335 367 349 408 338V464H-4Z" />
        <path fill="#613842" d="M-3 359L31 349 59 364 98 363 143 380 165 368 199 391 223 371 242 368 252 369
          284 357 266 373 308 363 333 338 367 350 400 341V453H0Z" />
        <path fill="none" stroke="#cb7770" d="M93 361Q128 367 169 355M218 358L228 354 246 356M275 356L309 340" />
        <path stroke="#2b1520" fill="#58323e" d="M-3 365L19 369 32 378 51 382 70 396 112 392 155 407 206 410
          239 406 264 394 285 399 312 388 326 371 342 370 367 356 387 357 405 349V467H-3Z" />
        <path fill="#432531" d="M0 376L40 389 68 413 112 400 154 419 185 421 199 431 250 418 270 404 290 409
          328 393 353 373 375 367 400 357V469H0Z" />
        <path fill="none" stroke="#301823" d="M78 405L112 396 150 409M320 391L342 374 367 360 383 360" />
      </g>
      <g className="wd-night" stroke="#200f19" strokeWidth="2.6" fill="#40222d">
        <path d="M-5 340L20 351 25 367 38 373 48 399 74 407 83 417 98 418 114 431 136 438 152 457H-5Z" />
        <path d="M406 337L383 348 375 368 363 373 353 385 348 409 307 415 293 432 267 437 255 455H406Z" />
        <path fill="#713842" d="M-4 342L20 351 25 367 38 373 48 399 28 390 20 376 9 371Z
          M48 399L74 407 83 417 60 412Z M382 349L375 368 363 373 353 385 348 409 368 388 379 384 389 351Z" />
        <path fill="#2c1722" d="M-5 420L26 394 39 418 49 420 63 439 76 436 102 460H-5Z
          M406 400L386 392 375 412 351 422 339 441 318 443 301 461H406Z" />
      </g>
      <path fill="var(--road-grout, #24111a)" d="M0 454Q200 432 400 454V500H0Z" />
      {courses.map(({ stones, light, shade }, row) => (
        <g key={row}>
          <path d={stones} stroke="var(--road-grout, #2b151d)" strokeWidth="2.2" fill={paint('road')} />
          <path d={light} fill="#ffebce" opacity=".45" />
          <path d={shade} fill="var(--road-edge, #572535)" opacity=".47" />
        </g>
      ))}
      <path stroke="var(--road-edge, #4e2529)" fill="none" strokeWidth="1.6"
        d="M43 477l6 -4 -2 -3 8 -4M121 464l6 -3M181 485l3 -4 -4 -3 3 -4M224 449l4 -1M244 491l4 -2M308 471l-3 4 7 3M385 480l-4 -1" />
    </svg>
  )
})
