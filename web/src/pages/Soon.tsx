/** Écran provisoire pour les pages prévues aux étapes suivantes (aucune donnée fictive). */
export default function Soon({ title }: { title: string }) {
  return (
    <div className="card text-center">
      <h1 className="text-lg font-bold">{title}</h1>
      <p className="mt-2 text-sm text-steel-400">Cette page est en cours de construction (prochaine étape du développement).</p>
    </div>
  );
}
