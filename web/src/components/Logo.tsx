/** Logo original de l'entreprise : engrenage + clé. Aucun élément de la marque Pi Network. */
export function Logo({ size = 72 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-label="Auto Expert Services" role="img">
      <circle cx="32" cy="32" r="29" stroke="#F5B301" strokeWidth="4" strokeDasharray="10 4" />
      <circle cx="26" cy="26" r="9" stroke="#F5B301" strokeWidth="5" />
      <path d="M32 32 L50 50 M43 43 L49 37 M48 48 L54 42" stroke="#F5B301" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ size = 'lg' }: { size?: 'sm' | 'lg' }) {
  return (
    <div className="text-center font-extrabold italic leading-tight">
      <div className={size === 'lg' ? 'text-3xl' : 'text-lg'}>AUTO EXPERT</div>
      <div className={`text-gold-500 ${size === 'lg' ? 'text-3xl' : 'text-lg'}`}>SERVICES</div>
    </div>
  );
}
