import React from 'react'
// Small visual motifs, always illustrations. No fetched photographs or
// implicit claims about the shape, location, scale or identity of a place.
const ink = '#234b43',
  leaves = '#749067',
  light = '#b4c49b',
  sun = '#e7aa60',
  paper = '#fff4da'
function Tree({ x, y, s = 1 }) {
  return (
    <g transform={'translate(' + x + ',' + y + ') scale(' + s + ')'}>
      <path d="M-4 0Q0 -12 -2 -29L2 -29L2 -12L7 -20L3 -8L4 0Z" fill="#76543a" />
      <path
        d="M-6 -12Q-21 -15 -17 -27Q-21 -34 -13 -37Q-6 -50 4 -47Q16 -48 15 -34Q24 -30 18 -20Q15 -9 1 -13Z"
        fill={ink}
      />
      <path
        d="M-17 -24Q-22 -36 -13 -37Q-9 -53 7 -47Q-5 -41 0 -39Q-8 -40 -7 -35Q-15 -30 -10 -29Z"
        fill={leaves}
      />
      <path d="M-13 -24L-8 -26M2 -17L10 -21M-4 -35L3 -36" stroke={light} strokeWidth="1.4" />
    </g>
  )
}
function House({ x, y, s = 1 }) {
  return (
    <g transform={'translate(' + x + ',' + y + ') scale(' + s + ')'}>
      <path fill="#d77b56" d="M0 0V-52H67V0Z" />
      <path fill="#a15138" d="M67 0V-52L103 -43V0Z" />
      <path fill="#794433" d="M-4 -51L14 -71H53L71 -51Z" />
      <path d="M53 -71L90 -62L106 -43L71 -51Z" fill="#b7603c" />
      <path d="M-2 -52H70L104 -43M0 -26H67L103 -22M0 -1H103" stroke={paper} strokeWidth="3" />
      {[0, 20, 44, 65].map((i) => (
        <path key={i} d={'M' + i + ' 0V-52'} stroke={paper} strokeWidth="3" />
      ))}
      <path d="M16 -50L32 -67L48 -50Z" stroke={paper} fill="#bf6048" strokeWidth="2.4" />
      <circle cx="32" cy="-56" r="2.5" fill={paper} />
      {[6, 27, 50, 73, 88].map((x) =>
        [-5, -30].map((y) => (
          <g key={x + '-' + y} transform={'translate(' + x + ',' + (x >= 73 && y === -30 ? y + 4 : y) + ')'}>
            <path d="M0 0V-11Q5 -22 10 -11V0Z" fill="#543f39" stroke={paper} strokeWidth="1.5" />
            <path d="M-1 -9H11M5 0V-14" stroke={paper} strokeWidth="1" />
          </g>
        )),
      )}
      <path d="M18 0H49M14 3H53" stroke="#9b5740" strokeWidth="2" />
    </g>
  )
}
function Landscape({ water }) {
  return (
    <>
      <path d="M6 85L32 62L50 68L85 48L110 75L146 50L168 67L183 62L205 83Z" fill="#92b7a2" />
      <path d="M8 84Q44 57 111 73T202 78V102H8Z" fill={leaves} />
      {water ? (
        <>
          <path fill="#72b5b1" d="M15 86H194L151 94L188 101L145 105L169 115H53L87 105L17 99L61 94Z" />
          <path d="M35 88H120M121 91H151M64 100H98M94 103H128M119 109H144" stroke={paper} strokeWidth="1.6" />
          <path d="M10 89L104 94L26 98L67 103H8M196 90L150 96L206 100Z" fill={ink} />
        </>
      ) : (
        <path d="M36 102Q136 87 99 83Q80 78 124 72Q111 78 128 83Q164 94 97 104Z" fill="#d4c285" />
      )}
      <Tree x={38} y={91} s={1.4} />
      <Tree x={61} y={92} s={0.87} />
      <Tree x={174} y={94} s={1.15} />
      <Tree x={157} y={95} s={0.75} />
      <path
        d="M64 31Q72 27 76 36Q77 30 85 29M94 43Q99 41 103 47Q106 41 111 42"
        stroke={ink}
        strokeWidth="1.6"
      />
    </>
  )
}
function City({ factory, transit }) {
  return (
    <>
      <path d="M9 103V61H30V45H48V69H77V52H108V86H132V64H148V71H166V48H187V103Z" fill="#d8c7af" />
      {factory ? (
        <>
          <path d="M36 90V18H51V90H60V39H74V90" fill="#966247" />
          <path d="M25 101V63L71 45V63L114 45V63L157 45V102Z" fill="#c6774d" />
          {[37, 63, 89, 115].map((i) => (
            <rect key={i} fill={paper} x={i} y={70} width={17} height={13} />
          ))}
        </>
      ) : (
        <House x={47} y={102} s={transit ? 0.84 : 1.08} />
      )}
      <Tree x={28} y={102} s={0.8} />
      <Tree x={165} y={102} s={1.53} />
      <Tree x={184} y={102} s={0.74} />
      {transit && (
        <g>
          <rect x="32" y="70" width="138" height="32" rx="10" fill="#346255" />
          {[46, 66, 86, 106, 126, 146].map((i) => (
            <rect key={i} x={i} y="77" width="13" height="10" rx="1.5" fill={paper} />
          ))}
          <path d="M34 91H169" stroke={sun} strokeWidth="3" />
          <circle cx={58} cy={102} r={7} fill={ink} />
          <circle cx={148} cy={102} r={7} fill={ink} />
        </g>
      )}
    </>
  )
}
// A common horizon keeps paired scenes at the same visual scale. These
// ornaments never encode an exact place, a number of attendees or a route.
function Distance({ natural }) {
  return (
    <>
      <path
        d="M-40 96Q-23 83 6 80T45 65L67 70L92 47L170 75Q187 75 205 69T256 93L236 103H-19Z"
        fill={natural ? '#d3e1ce' : '#ebddbd'}
      />
      <path
        d="M-25 85L-8 78L0 80L36 58L60 75L54 98H-30ZM145 84L187 55L205 73L218 64L237 83L249 80L246 99H148Z"
        fill={natural ? '#a4bebb' : '#dcc6a3'}
      />
      <path
        d="M-51 98Q-10 74 35 88T114 84Q173 77 217 87T265 99L245 103H-35Z"
        fill={natural ? '#719a7f' : '#a7b792'}
      />
      <path d="M-20 57H15M-8 52H31M214 48H246M225 52H260" stroke="var(--f-divider)" strokeWidth="1.5" />
      <g fill={natural ? '#426c58' : '#6d855c'}>
        <path d="M-42 103Q-30 93 -22 97Q-18 87 -8 95Q-2 86 18 98L26 104ZM179 103Q196 91 214 94Q220 85 228 94Q239 91 255 102Z" />
      </g>
    </>
  )
}
function Marsh() {
  return (
    <>
      <path
        fill="#7cbdbb"
        d="M-55 104L58 100L90 108L126 110L160 101L257 102L183 109L240 111L122 118L-9 113L26 110Z"
      />
      <path
        d="M-25 106H38M31 110H92M84 114H118M123 113H149M139 107H210M163 111H198"
        stroke={paper}
        strokeWidth="1.4"
      />
      {[-26, -17, -9, 5, 14, 196, 205, 220, 224, 233].map((x, i) => (
        <g
          key={x}
          transform={'translate(' + x + ',' + (107 + (i % 3)) + ') scale(' + (i % 2 ? 0.72 : 0.97) + ')'}
        >
          <path d="M0 0Q-3 -14 -9 -15L-2 0Q0 -14 1 -20Q0 -9 2 0Q4 -11 11 -12L4 0Z" fill={ink} />
          <path d="M1 -18L2 -25" stroke="#b17539" strokeWidth="2.7" strokeLinecap="round" />
        </g>
      ))}
      <g transform="translate(47,107)">
        <path d="M-1 -4V1M2 -4L4 1M4 -15L12 -14" stroke={ink} strokeWidth="1" />
        <path
          d="M-11 -10Q-8 -10 -1 -10Q6 -8 1 -12Q-1 -17 4 -16L6 -14Q3 -15 4 -11Q6 -2 0 -3L-9 -7Z"
          fill="#fffcf0"
        />
      </g>
    </>
  )
}
function Meeting() {
  return (
    <>
      <path d="M18 97V51H50V79H84V63H112V78H139V51H176V68H201V99Z" fill="#ccdbca" />
      <path
        d="M49 29H90Q96 29 96 36V50Q96 55 90 55H65L55 64L56 55Q46 55 46 49V35Q46 29 49 29Z"
        fill="#30675d"
      />
      <path d="M55 39H85M55 46H76" stroke={paper} strokeWidth="2.5" strokeLinecap="round" />
      {[
        [62, 101, 0.84, '#c47250'],
        [108, 102, 1, ink],
        [149, 102, 0.85, '#a05840'],
      ].map(([x, y, s, coat], i) => (
        <g key={x} transform={'translate(' + x + ',' + y + ') scale(' + s + ')'}>
          <path d="M-24 0L-20 -21Q-16 -30 -3 -29Q15 -30 19 -20L24 0Z" fill={coat} />
          <path d="M-7 -29L-1 -18L7 -29Z" fill={paper} />
          <circle cx={0} cy={-42} r={12} fill={i === 1 ? '#b57350' : '#dda379'} />
          <path d="M-12 -39Q-18 -56 -2 -56Q9 -58 13 -45L8 -49Q-4 -40 -12 -45Z" fill="#403c34" />
          <path d="M-12 -15L-13 0M12 -15L14 0" stroke={paper} opacity=".68" strokeWidth="1.5" />
        </g>
      ))}
      <Tree x={24} y={101} s={1.03} />
      <Tree x={190} y={102} s={1.32} />
    </>
  )
}
function Study({ computer }) {
  return (
    <>
      <Tree x={11} y={102} s={1.18} />
      <Tree x={197} y={102} s={1.4} />
      <rect x={49} y={34} width={112} height={66} rx={5} fill={ink} />
      <rect x={53} y={38} width={104} height={57} rx={2} fill="#5b8c7a" />
      <path
        d="M68 53H107M69 63H92M69 73H101"
        stroke={paper}
        strokeWidth="3"
        strokeLinecap="round"
        opacity=".85"
      />
      <path d="M113 79L123 65L132 70L148 45" stroke={sun} strokeWidth="3" fill="none" />
      {computer ? (
        <path d="M42 97H167L178 104H32Z" fill="#78573f" />
      ) : (
        <>
          <path d="M15 73Q50 70 69 85Q94 69 123 75L132 101Q95 96 69 111Q47 97 7 103Z" fill="#ad5637" />
          <path d="M19 67Q48 63 69 82Q89 65 120 69L125 97Q87 91 69 106Q49 92 14 98Z" fill={paper} />
          <path
            d="M69 82V106M25 77Q50 76 60 85M26 85Q47 85 59 92M81 84Q96 77 114 77M81 92Q96 85 115 85"
            stroke="#ab9466"
            strokeWidth="1.55"
          />
        </>
      )}
      {['#bd6743', '#e3aa55', '#376151'].map((c, i) => (
        <g key={c} transform={'translate(' + (136 + (i % 2) * 4) + ',' + (102 - i * 9) + ')'}>
          <path d="M0 0H46V-9H0Z" fill={c} />
          <path d="M7 -4H46" stroke={paper} strokeWidth="4" />
        </g>
      ))}
    </>
  )
}
export function FieldScene({ scene }) {
  const open = scene === 'shore' || scene === 'green'
  return (
    <svg viewBox="-60 0 330 126" fill="none" aria-hidden="true">
      <path
        d="M-7 97Q-7 27 58 23Q91 7 125 17Q203 17 218 97Z"
        fill={open || scene === 'meeting' ? '#dfebe0' : '#f2e3cb'}
      />
      <circle cx={140} cy={39} r={17} fill={sun} />
      <path d="M170 45H194M126 36H180M23 52H68" stroke={paper} strokeWidth={2} />
      <Distance natural={open} />
      {open ? (
        <Landscape water={scene === 'shore'} />
      ) : scene === 'meeting' ? (
        <Meeting />
      ) : scene === 'study' || scene === 'desktop' ? (
        <Study computer={scene === 'desktop'} />
      ) : (
        <City transit={scene === 'travel'} factory={scene === 'work'} />
      )}
      {scene === 'shore' ? (
        <Marsh />
      ) : (
        <>
          <path d="M-41 104H251M-18 110H73M156 110H237M74 117H159" stroke={ink} strokeWidth="1.45" />
          <path
            d="M-21 57Q-17 53 -13 59Q-10 54 -5 54M0 40Q8 38 11 44Q14 38 22 37"
            stroke={ink}
            strokeWidth="1.4"
          />
          <Tree x={217} y={101} s={0.79} />
          <Tree x={-11} y={101} s={0.74} />
        </>
      )}
    </svg>
  )
}
