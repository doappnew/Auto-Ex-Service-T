import { db } from './db.js';

export async function notifyUser(userId: string, title: string, body?: string) {
  const { error } = await db.from('notifications').insert({ user_id: userId, title, body });
  if (error) console.error('notify: échec', error.message);
}

export async function notifyAdmins(title: string, body?: string) {
  const { data } = await db.from('users').select('id').eq('role', 'admin').eq('is_active', true);
  for (const u of data ?? []) await notifyUser(u.id, title, body);
}

/** Une seule fois par compte, et seulement si le test de réception est réellement proposé. */
export async function notifyTestnetOnce(userId: string, available: boolean) {
  if (!available) return;
  const { data } = await db.from('users').update({ testnet_notified: true }).eq('id', userId).eq('testnet_notified', false).select('id');
  if (!data?.length) return;
  await notifyUser(
    userId,
    'Deux tests Testnet',
    "(1) Facultatif : payez un petit montant d'essai. (2) Cinq pionniers peuvent recevoir un petit envoi de test. Ouvrez Profil pour y participer. Aucun Pi réel n'est utilisé.",
  );
}
