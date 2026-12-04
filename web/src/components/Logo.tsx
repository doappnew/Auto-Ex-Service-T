/** Logo officiel de l'entreprise (voiture, engrenage, clé). Aucun élément de la marque Pi Network. */
export function Logo({ size = 72 }: { size?: number }) {
  return <img src="/logo.png" width={size} height={size} alt="Auto Expert Services" className="select-none" draggable={false} />;
}

export function Brand({ size = 'lg' }: { size?: 'sm' | 'lg' }) {
  return (
    <div className="text-center font-extrabold italic leading-tight">
      <div className={size === 'lg' ? 'text-3xl' : 'text-lg'}>AUTO EXPERT</div>
      <div className={`text-gold-500 ${size === 'lg' ? 'text-3xl' : 'text-lg'}`}>SERVICES</div>
    </div>
  );
}
