import { api } from './api';

/** Télécharge un PDF : le serveur délivre un lien signé de 2 minutes (le téléchargement par blob échoue dans le Pi Browser). */
export async function downloadPdf(linkPath: string, body: unknown = {}): Promise<void> {
  const l = await api<{ url: string }>(linkPath, { body });
  window.location.assign(l.url);
}
