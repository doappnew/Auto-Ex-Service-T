# Architecture — AUTO EXPERT SERVICES

## Vue d'ensemble

```
Pi Browser ──► Frontend React (Vite, TS, Tailwind)
                   │  Pi SDK (login, createPayment)
                   ▼
              API Express (Render) ──► Pi Platform API (/v2/me, /approve, /complete)
                   │
                   ▼
              Supabase Postgres (accès par clé service uniquement, RLS activé)
```

Le serveur Express sert aussi le frontend compilé : une seule adresse à enregistrer et à vérifier dans le Pi Developer Portal.

## Règles non négociables
- Paiements **uniquement en Pi**. Montants décidés par le serveur à partir du devis, jamais par le navigateur.
- Connexion **uniquement** par Pi (`Pi.authenticate`), jeton vérifié côté serveur via `GET /v2/me`.
- `PI_API_KEY` et `SUPABASE_SERVICE_KEY` restent côté serveur.
- Une commande n'est confirmée qu'après `/complete` réussi côté serveur.
- Identité visuelle propre à l'entreprise : aucun logo ni couleur Pi. Pi n'apparaît que dans les textes fonctionnels (« fonctionne avec Pi Network »).
- Données personnelles minimales : pas d'e-mail ni de téléphone obligatoires.

## Flux de paiement
1. Le client accepte un devis (`quotes.status = accepted`).
2. `Pi.createPayment({ amount, memo, metadata: { quoteId } })` → `onReadyForServerApproval(paymentId)`.
3. Serveur : vérifie le paiement chez Pi, le propriétaire, le devis, le montant, l'absence de doublon → `POST /approve`.
4. `onReadyForServerCompletion(paymentId, txid)` → serveur : `POST /complete`, puis marque le paiement, le devis (`paid`), la demande (`payment_confirmed`) et crée la facture.
5. Paiements incomplets : traités à chaque connexion via `onIncompletePaymentFound`.

## Rôles
`customer`, `technician`, `admin` (colonne `users.role`, relue en base à chaque requête). Le premier administrateur est désigné par `ADMIN_PI_USERNAMES`.

## Arborescence
```
server/   API Express + TypeScript
web/      Frontend React + Vite + Tailwind
supabase/migrations/   Schéma SQL
docs/     Documentation
render.yaml            Déploiement Render
```

## Étapes
1. Fondations : schéma, auth Pi, paiement Testnet, catalogue, thème *(en cours)*
2. Véhicules, demandes, devis côté client et admin
3. Techniciens, rendez-vous, interventions, rapports
4. Notifications, avis, support, factures
5. Tests Testnet complets, puis préparation Mainnet
