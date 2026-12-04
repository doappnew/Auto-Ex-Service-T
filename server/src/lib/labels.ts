export const STATUS_LABELS: Record<string, string> = {
  awaiting_payment: 'En attente de paiement des frais',
  new: 'Demande reçue',
  received: 'Demande reçue',
  analysis: 'Analyse en cours',
  quote_sent: 'Devis envoyé',
  quote_accepted: 'Devis accepté',
  payment_pending: 'Paiement en attente',
  payment_confirmed: 'Paiement confirmé',
  scheduled: 'Intervention programmée',
  in_progress: 'Intervention en cours',
  done: 'Intervention terminée',
  closed: 'Intervention clôturée',
  refused: 'Demande refusée',
  cancelled: 'Demande annulée',
};

/** Passages de statut autorisés pour le prestataire. */
export const ADMIN_TRANSITIONS: Record<string, string[]> = {
  new: ['analysis', 'refused'],
  analysis: ['refused'],
  payment_confirmed: ['scheduled', 'in_progress'],
  scheduled: ['in_progress'],
  in_progress: ['done'],
  done: ['closed'],
};
