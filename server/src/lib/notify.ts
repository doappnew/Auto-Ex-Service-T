import { db } from './db.js';

export async function notifyUser(userId: string, title: string, body?: string) {
  const { error } = await db.from('notifications').insert({ user_id: userId, title, body });
  if (error) console.error('notify: échec', error.message);
}

export async function notifyAdmins(title: string, body?: string) {
  const { data } = await db.from('users').select('id').eq('role', 'admin').eq('is_active', true);
  for (const u of data ?? []) await notifyUser(u.id, title, body);
}
