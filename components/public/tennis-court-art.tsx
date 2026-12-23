/**
 * Pista de tenis dibujada (vista desde arriba, proporciones reales) para el
 * lateral de entrada y registro. Es decorativa: no lleva texto alternativo.
 * Escala: 20 unidades = 1 metro (23,77 × 10,97 m).
 */
export function TennisCourtArt({ className }: { className?: string }) {
  const line = { stroke: "#fff", strokeWidth: 2.4, fill: "none" } as const;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 360 560"
      preserveAspectRatio="xMidYMin slice"
      className={className}
    >
      <rect width="360" height="560" fill="#173f5f" />
      <g transform="translate(70 58)">
        <rect width="219.4" height="475.4" fill="#2467a0" />
        <g {...line}>
          <rect width="219.4" height="475.4" />
          <path d="M27.4 0V475.4M192 0V475.4M27.4 109.7H192M27.4 365.7H192M109.7 109.7V365.7M109.7 0V6M109.7 475.4V469.4" />
        </g>
        {/* Red */}
        <path
          d="M-18 237.7H237.4"
          stroke="#0b1d2c"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path d="M-18 235.6H237.4" stroke="#fff" strokeWidth="1.6" />
        {/* Trayectorias de un ejercicio: cruzado y paralelo */}
        <g
          fill="none"
          stroke="#d6ff38"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeDasharray="7 7"
        >
          <path d="M168 398C150 290 96 170 52 62" />
          <path d="M52 62C46 150 46 210 50 300" opacity="0.55" />
        </g>
        <circle cx="106" cy="196" r="6" fill="#d6ff38" />
        {/* Conos */}
        <g fill="#ff8a3d">
          <path d="M36 46l7 12h-14zM62 34l7 12h-14zM84 52l7 12h-14z" />
        </g>
      </g>
    </svg>
  );
}
