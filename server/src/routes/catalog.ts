import { Router } from 'express';
import { db } from '../lib/db.js';

export const catalogRouter = Router();

catalogRouter.get('/services', async (_req, res) => {
  const { data, error } = await db
    .from('services')
    .select('id, slug, title, description, conditions, image_url, indicative_price_pi, requires_ownership_check, service_categories(slug, name, icon)')
    .eq('is_active', true)
    .order('position');
  if (error) return res.status(500).json({ error: 'erreur_serveur' });
  res.json({ services: data });
});

catalogRouter.get('/categories', async (_req, res) => {
  const { data, error } = await db
    .from('service_categories')
    .select('id, slug, name, icon')
    .eq('is_active', true)
    .order('position');
  if (error) return res.status(500).json({ error: 'erreur_serveur' });
  res.json({ categories: data });
});

// Profil de l'entreprise : public (affiché à l'accueil), modifiable par le prestataire.
catalogRouter.get('/company', async (_req, res) => {
  const { data } = await db.from('app_settings').select('value').eq('key', 'company_profile').maybeSingle();
  let profile = {};
  try { profile = data?.value ? JSON.parse(data.value) : {}; } catch { /* valeur illisible : profil vide */ }
  res.json({ company: profile });
});
