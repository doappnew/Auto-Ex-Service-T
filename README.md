# AUTO EXPERT SERVICES

Plateforme de services automobiles (programmation, serrurerie, diagnostic, assistance) intégrée à Pi Network. Paiements en Pi uniquement. Version actuelle : **Testnet**.

- Cahier des charges : voir la conversation d'origine
- Architecture : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Schéma de base de données : [supabase/migrations/001_init.sql](supabase/migrations/001_init.sql)

## Lancer en local
```bash
cp .env.example server/.env   # puis remplir les valeurs
cd server && npm install && npm run dev
cd web && npm install && npm run dev
```
Le SDK Pi ne fonctionne que dans le Pi Browser : la connexion et le paiement ne peuvent pas être testés dans Chrome.

## Déploiement (Render + Supabase)
1. Supabase : créer un projet dédié, appliquer `supabase/migrations/001_init.sql`.
2. Render : créer un service web depuis ce dépôt (`render.yaml`), renseigner les variables d'environnement.
3. Pi Developer Portal : enregistrer l'adresse Render, vérifier le domaine (`/validation-key.txt` dans `web/public/`), créer la clé API et le portefeuille de l'app.

## Avancement
- [x] Schéma de base de données complet
- [x] Connexion Pi (jeton vérifié côté serveur)
- [x] Paiement Pi : approbation, finalisation, annulation, paiements incomplets, anti double paiement
- [x] Catalogue, véhicules, demandes, devis (API)
- [x] Espace administrateur (API)
- [x] Formulaire de demande, frais de devis, devis ligne par ligne, acompte ou totalité, solde
- [x] Facture PDF par lien signé de 2 minutes, notifications, tableau de bord admin (frais + prestations)
- [x] Tests automatisés dont fraude (`cd server && npm test`)
- [ ] Techniciens, rendez-vous, rapports, avis, support, factures
- [ ] Tests de bout en bout sur Testnet dans le Pi Browser
