import { useState } from 'react';
import { Logo, Brand } from '../components/Logo';
import { useAuth } from '../lib/auth';
import { isPiBrowser } from '../lib/pi';
import { errorText } from '../lib/api';

export default function Welcome() {
  const { login, startPreview } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const onLogin = async () => {
    setBusy(true);
    setError('');
    try {
      await login();
    } catch (e) {
      setError(
        (e as Error).message === 'hors_pi_browser'
          ? 'Ouvrez cette application dans le Pi Browser pour vous connecter.'
          : errorText(e),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-between bg-gradient-to-b from-night-950 via-night-900 to-night-950 px-6 py-10 text-center">
      <div className="flex flex-col items-center gap-4 pt-8">
        <Logo size={96} />
        <Brand />
        <p className="text-sm font-medium text-steel-300">
          Programmation · Serrurerie · Diagnostic · Assistance automobile
        </p>
        <p className="mt-2 text-sm italic text-steel-400">Votre partenaire de confiance pour tous vos services automobiles</p>
      </div>

      <div className="w-full space-y-4">
        {error && <p role="alert" className="rounded-xl bg-red-950/60 p-3 text-sm text-red-200">{error}</p>}
        {!isPiBrowser() && (
          <p className="rounded-xl bg-night-800 p-3 text-xs text-steel-300">
            Cette application fonctionne dans le Pi Browser. Dans un autre navigateur, vous pouvez parcourir le site mais pas vous connecter.
          </p>
        )}
        <button className="btn-gold" onClick={onLogin} disabled={busy}>
          <span aria-hidden>🔐</span> {busy ? 'Connexion…' : 'Continuer avec Pi Network'}
        </button>
        <div className="rounded-xl border border-night-700 p-3">
          <p className="mb-2 text-xs text-steel-400">Aperçu de l’application (données fictives, sans connexion ni paiement)</p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-ghost" onClick={() => startPreview('customer')}>👁 Aperçu client</button>
            <button className="btn-ghost" onClick={() => startPreview('admin')}>👁 Aperçu admin</button>
          </div>
        </div>
        <p className="text-xs text-steel-500">Fonctionne avec Pi Network · Paiements en Pi uniquement</p>
        <div className="flex justify-center gap-3 text-xs text-steel-400">
          <a href="/conditions" className="underline">Conditions d’utilisation</a>
          <span>|</span>
          <a href="/confidentialite" className="underline">Politique de confidentialité</a>
        </div>
      </div>
    </div>
  );
}
