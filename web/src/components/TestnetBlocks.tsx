import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, api, errorText } from '../lib/api';
import { requestWalletAddress } from '../lib/pi';
import { useTestnetStatus } from '../lib/testnet';

const SEEN_KEY = 'aes_testnet_received_seen';
const seen = () => { try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; } };
const markSeen = () => { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* ignoré */ } };

/** Bannière d'accueil : disparaît à la réception, quand les 5 pionniers sont servis ou à la clôture. */
export function TestnetBanner() {
  const { status } = useTestnetStatus();
  if (!status?.available) return null;
  return (
    <Link to="/profil" className="card block border-gold-500/60">
      <p className="font-bold">Tests Testnet</p>
      <p className="text-sm text-steel-300">Cinq pionniers peuvent recevoir un petit envoi de test. Ouvrez Profil pour participer.</p>
    </Link>
  );
}

export function TestnetBlocks() {
  const { status, reload } = useTestnetStatus();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [showReceived] = useState(() => !seen());

  if (!status) return null;
  const { available, received, closed } = status;

  const receive = async () => {
    setBusy(true); setError('');
    try {
      await requestWalletAddress(); // droit « wallet_address » demandé uniquement ici
      await api('/testnet-payout', { body: {} });
      setDone(true);
      reload();
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) reload();
      const msg = (e as { message?: string })?.message;
      setError(e instanceof ApiError ? (e.code === 'plafond_atteint' ? 'Le nombre maximal de pionniers du test est atteint.' : e.status === 409 ? 'Envoi de test déjà reçu.' : e.status === 404 ? 'Indisponible' : e.status === 429 ? 'Trop de tentatives, réessayez plus tard.' : errorText(e))
        : msg === 'hors_pi_browser' ? 'Ouvrez cette application dans le Pi Browser.' : msg?.startsWith('Mode aperçu') ? msg : errorText(e));
    } finally { setBusy(false); }
  };

  // « Envoi de test reçu ✔ » une seule fois, puis plus rien
  const showReceivedMsg = (received && showReceived) || done;
  if (done || (received && showReceived)) markSeen();

  return (
    <>
      {!closed && (
        <div className="card space-y-2">
          <h2 className="font-bold">Test de paiement Testnet (facultatif)</h2>
          <p className="text-sm text-steel-300">
            Vous pouvez payer un petit montant d'essai en Pi Testnet : créez une demande de devis et réglez les frais de devis. Aucun Pi réel n'est dépensé.
          </p>
          <Link to="/demande/nouvelle" className="btn-ghost">Faire un essai de paiement</Link>
        </div>
      )}
      {showReceivedMsg && <p className="card text-center font-bold text-green-300">Envoi de test reçu ✔</p>}
      {available && !received && (
        <div className="card space-y-2">
          <h2 className="font-bold">Test de réception Testnet</h2>
          <p className="text-sm text-steel-300">Réseau Pi Testnet : aucun Pi réel n'est dépensé.</p>
          {error && <p role="alert" className="rounded-xl bg-red-950/60 p-3 text-sm text-red-200">{error}</p>}
          <button className="btn-gold" onClick={receive} disabled={busy}>
            {busy ? 'Envoi en cours…' : 'Recevoir mon envoi de test (Testnet)'}
          </button>
        </div>
      )}
    </>
  );
}
