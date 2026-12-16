import React from 'react'
import './fieldIllustration.css'

export { fieldIllustrations } from './fieldIllustrations.js'

// Layered cut-paper vignettes. Flat fills keep the editable world and the
// exported SVG inside the PNG snapshot identical without any shared IDs.
const ink = '#204942'
const lake = '#397970'
const vermilion = '#ce5838'
const saffron = '#efac49'
const cream = '#fff5d9'

function Book() {
  return (
    <>
      <circle cx="77" cy="53" r="41" fill={saffron} />
      <path d="M15 99Q50 91 124 103L85 117L5 109Z" fill={ink} opacity=".18" />
      <path d="M3 43L58 54L120 30L128 91L74 111Q69 119 57 112L9 107Z" fill={ink} />
      <path d="M6 42L59 52L121 29L124 85L67 109L12 101Z" fill={lake} />
      <path d="M13 38Q38 32 60 46Q87 27 117 30L120 84Q92 85 67 108Q42 94 16 99Z" fill="#c69257" />
      <path d="M13 38Q40 32 60 46L67 105Q43 91 16 96Z" fill="#f1d6a0" />
      <path d="M60 46Q85 29 117 30L120 81Q91 84 67 105Z" fill="#edd096" />
      <path d="M15 32Q42 29 60 47L67 103Q46 88 19 90Z" fill={cream} />
      <path d="M60 47Q84 26 112 26L116 78Q88 80 67 103Z" fill="#fffbef" />
      <path
        d="M24 48Q38 46 51 55M25 55Q39 54 52 62M26 63Q39 62 53 70M27 70Q35 70 44 74M78 75Q91 65 103 64"
        stroke="#caa978"
        fill="none"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path d="M38 88L39 111L45 106L51 113L50 91Z" fill={vermilion} />
      <path d="M59 47Q64 23 96 13L101 68Q79 76 67 103Z" fill="#e9be80" />
      <path className="field-page-turn" d="M59 47Q67 23 91 10L96 65Q76 74 67 103Z" fill="#fff9e9" />
      <path d="M30 12Q32 24 42 24Q32 25 30 36Q29 25 18 24Q28 23 30 12Z" fill={vermilion} />
      <path d="M14 18V26M10 22H18M116 12V22M111 17H121" stroke={lake} strokeWidth="2" />
    </>
  )
}

function Hall({ cool }) {
  const roof = cool ? lake : vermilion
  return (
    <>
      <circle cx="44" cy="41" r="28" fill="#f5bb56" />
      <path d="M12 74L46 54L132 74L89 103Z" fill={ink} opacity=".19" />
      <path d="M14 75L75 99L120 79V83L75 104L14 80Z" fill="#a5704d" />
      <path d="M12 75L74 45L123 78L75 100Z" fill="#e3b579" />
      <path d="M75 55L115 37V77L75 95Z" fill={lake} />
      <path d="M80 60L110 47V76L80 89Z" fill={ink} />
      <path d="M86 56V89M96 52V83M105 49V80" stroke="#a4c2a1" strokeWidth="2" />
      <path d="M20 36L75 55V95L20 75Z" fill={cream} />
      <g transform="matrix(1 .36 0 1 24 47)">
        {[0, 17, 34].map((x) => (
          <g key={x} transform={'translate(' + x + ' 0)'}>
            <path d="M0 27V8C0 -3 13 -3 13 8V27Z" fill={ink} />
            <path d="M2 27V8Q2 2 8 2L8 27Z" fill={lake} />
            <path d="M0 9H13M6.5 9V27" stroke="#8db3a6" strokeWidth="1.5" />
          </g>
        ))}
      </g>
      <path d="M14 31L76 53L120 33V40L76 60L14 38Z" fill={cool ? ink : '#9a432b'} />
      <path d="M14 31L76 53V60L14 38Z" fill={roof} />
      <path d="M14 31L59 11L120 33L76 53Z" fill={cool ? '#68ada2' : '#ef9761'} />
      <path d="M29 31L59 18L106 34L76 46Z" fill={cool ? '#b1dcbd' : '#ffc986'} />
      <path d="M29 31L59 18L106 34M59 18V23L35 34" stroke={roof} strokeWidth="2" fill="none" />
      <path d="M34 79L57 87L48 95L22 85Z" fill="#f8e4b4" />
      <path d="M28 82L53 91M22 86L48 96" fill="none" stroke="#a5704d" strokeWidth="2" />
      <path d="M80 34V5" stroke={ink} strokeWidth="2" />
      <path className="field-pennant" d="M81 5Q91 1 105 9Q91 9 81 17Z" fill={roof} />
      <path d="M15 80V66M118 83V68" stroke="#825035" strokeWidth="3" />
      <path d="M15 42Q32 69 15 73Q-2 69 15 42ZM118 51Q134 73 118 76Q104 73 118 51Z" fill={ink} />
      <path d="M15 42V73Q0 69 15 42ZM118 51V76Q104 73 118 51Z" fill="#79a275" />
    </>
  )
}

function Seat() {
  return (
    <>
      <path d="M10 92L72 77L125 94L62 119Z" fill={ink} opacity=".16" />
      <path d="M25 85V101M69 101V117M105 83V97" stroke={ink} strokeWidth="7" />
      <path d="M44 66L36 23Q34 10 51 8L96 20Q108 22 108 36V76Z" fill="#973c2e" />
      <path d="M44 67L34 25Q31 11 46 11L86 23Q99 26 100 37L103 79Z" fill="#e77951" />
      <path d="M43 66L34 27Q31 14 46 14L85 26Q93 28 95 39L101 79Z" fill={vermilion} />
      <path d="M47 33Q63 42 83 43M52 47Q68 55 87 55" stroke="#a34530" strokeWidth="2" fill="none" />
      <path d="M26 68L51 57L98 72L70 87Z" fill="#ffb366" />
      <path d="M27 68L70 83V104L26 88Z" fill={vermilion} />
      <path d="M69 83L98 71V88L69 104Z" fill="#9b3e28" />
      {[0, 59].map((x) => (
        <g key={x} transform={'translate(' + x + ' ' + x * 0.3 + ')'}>
          <path d="M12 60L38 47L53 51L57 70L24 87L12 82Z" fill={ink} />
          <path d="M12 60L24 64V87L12 82Z" fill={lake} />
          <path d="M12 60L39 46L53 50L24 65Z" fill="#7baba0" />
          <path d="M26 73L51 61" stroke={saffron} strokeWidth="2" />
        </g>
      ))}
    </>
  )
}

function Calendar({ cancelled }) {
  return (
    <>
      <ellipse cx="72" cy="114" rx="52" ry="7" fill={ink} opacity=".17" />
      <path d="M22 25H111L125 103Q125 107 121 107H42Z" fill={ink} />
      <path d="M23 32H111L97 110H12Z" fill={lake} />
      <path d="M21 22Q22 17 30 17H105Q114 17 111 26L107 45H17Z" fill={cancelled ? '#956d5c' : vermilion} />
      <g className="field-calendar-sheet">
        <path d="M17 44H108L98 95L79 109H8Z" fill={cream} stroke="#d8b989" strokeWidth="1.8" />
        <path d="M79 109L81 92L98 95Z" fill={saffron} />
        {[56, 72, 88].map((y) => (
          <g key={y} transform={'translate(' + (10 - y / 6) + ' ' + y + ')'}>
            {[26, 41, 56, 71, 86].map((x) => (
              <rect key={x} x={x} width="9" height="8" rx="2" fill={cancelled ? '#c8b59d' : lake} />
            ))}
          </g>
        ))}
      </g>
      {[39, 68, 96].map((x) => (
        <g key={x}>
          <circle cx={x} cy="31" r="5" fill="#833923" />
          <path
            d={'M' + x + ' 31V13Q' + x + ' 5 ' + (x - 8) + ' 10'}
            fill="none"
            stroke={ink}
            strokeWidth="5"
            strokeLinecap="round"
          />
        </g>
      ))}
      {!!cancelled && (
        <g transform="translate(88 88)">
          <circle r="28" fill="#c23d25" stroke="#fff7e2" strokeWidth="4" />
          <path
            className="field-cancel-stroke"
            d="M-10 -10L10 10M10 -10L-10 10"
            stroke="white"
            strokeWidth="6"
            strokeLinecap="round"
            pathLength="1"
          />
        </g>
      )}
    </>
  )
}

function Gate() {
  return (
    <>
      <circle cx="41" cy="43" r="31" fill="#ffca68" />
      <path d="M5 99L50 83H116L126 98Z" fill={ink} opacity=".22" />
      <path d="M28 101V26H103L114 19V90L103 101H85V66C85 38 55 36 55 60V91L45 101Z" fill="#994331" />
      <path d="M25 101V26H103V101H84V66C84 37 44 37 44 66V101Z" fill="#e58351" />
      <path d="M34 101V64C34 24 94 24 94 64V101" strokeWidth="5" stroke={cream} fill="none" />
      <path d="M20 26L33 15H118L107 26Z" fill="#72a694" />
      <path d="M20 26H107L118 15V23L107 34H20Z" fill={ink} />
      <path d="M20 26H107V34H20Z" fill={lake} />
      <path d="M56 39H72L69 51H59Z" fill="#f2bf72" />
      <path d="M51 122L60 90H76L85 122Z" fill="#efdcb2" />
      <path className="field-entry" d="M62 113V86H52L68 66L84 86H74V113Z" fill={lake} />
      <path d="M18 42Q39 89 18 91Q-2 89 18 42ZM115 49Q136 89 115 92Q96 89 115 49Z" fill={lake} />
      <path d="M18 63V101M115 66V102" strokeWidth="3" stroke={ink} />
    </>
  )
}

function Route() {
  return (
    <>
      <path d="M4 105L17 49L52 60L84 41L113 49L129 106L90 98L47 119Z" fill="#b0cca5" />
      <path d="M17 49L52 60L47 119L4 105Z" fill="#f1d39f" />
      <path d="M84 41L113 49L129 106L90 98Z" fill={cream} />
      <path
        d="M14 67L50 81L86 58L117 67M11 82L50 95L87 73L123 84M32 56L20 108M69 54L66 106M95 44L107 100"
        stroke="#fffaf2"
        strokeWidth="4"
        fill="none"
      />
      <path
        d="M24 93Q18 71 40 77T61 95Q73 102 84 75"
        stroke={lake}
        strokeWidth="4"
        fill="none"
        strokeDasharray="6 4"
      />
      <circle cx="24" cy="93" r="5" fill={ink} />
      <ellipse cx="84" cy="74" rx="10" ry="4" fill={ink} opacity=".3" />
      <g className="field-pin">
        <path d="M84 74Q59 45 59 32A25 25 0 0 1 109 32Q109 46 84 74Z" fill={vermilion} />
        <circle cx="84" cy="32" r="11" fill={cream} />
      </g>
    </>
  )
}

export function FieldIllustration({ illustration }) {
  const { kind, cancelled, ratio } = illustration
  return (
    <span className="field-print field-miniature" data-motif={kind} aria-hidden="true">
      <svg viewBox="0 0 132 132">
        {kind === 'book' && <Book />}
        {kind === 'seat' && <Seat />}
        {kind === 'calendar' && <Calendar cancelled={cancelled} />}
        {kind === 'route' && <Route />}
        {kind === 'gate' && <Gate />}
        {kind === 'hall' && (
          <g transform={ratio == null ? 'translate(0 11)' : undefined}>
            <Hall cool={illustration.cool} />
          </g>
        )}
        {ratio != null && (
          <g fill="currentColor">
            <rect x="10" y="120" width="112" height="8" opacity=".16" />
            <rect x="10" y="120" width={112 * ratio} height="8" />
          </g>
        )}
      </svg>
    </span>
  )
}

export function IllustratedLabel({ label, illustration }) {
  const { amount, cancelled } = illustration || {}
  if (cancelled)
    return (
      <>
        {label.slice(0, -cancelled.length)}
        <span className="field-cancelled">{cancelled}</span>
      </>
    )
  if (!amount) return label
  const start = label.indexOf(amount.number)
  if (start > 8 || label.length - start > 9) return label
  const wide = /[０-９]/u.test(amount.number) && amount.number.length > 4
  return (
    <>
      {label.slice(0, start)}
      <span className="field-quantity" data-wide={wide || undefined}>
        <span>{amount.number}</span>
        {label.slice(start + amount.number.length)}
      </span>
    </>
  )
}
