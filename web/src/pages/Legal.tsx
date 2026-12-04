import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../components/Logo';
import { LEGAL } from '../lib/legal';

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-[100dvh] w-full bg-gradient-to-b from-night-950 to-night-900">
      <div className="mx-auto max-w-2xl space-y-5 px-5 py-8">
        <Link to="/" className="flex items-center gap-3" aria-label="Retour à l'accueil">
          <Logo size={48} />
          <span className="text-sm text-steel-300 underline">← Retour</span>
        </Link>
        <h1 className="text-2xl font-extrabold">{title}</h1>
        <p className="text-xs text-steel-400">Dernière mise à jour : {LEGAL.miseAJour}</p>
        <div className="space-y-5 text-sm leading-relaxed text-steel-200">{children}</div>
        <p className="rounded-xl bg-night-800 p-3 text-xs text-steel-300">
          Application indépendante, non affiliée à Pi Network. Elle fonctionne avec Pi Network (connexion et paiements en Pi).
        </p>
      </div>
    </div>
  );
}

const H = ({ children }: { children: ReactNode }) => <h2 className="mb-1 text-base font-bold text-white">{children}</h2>;

export function Conditions() {
  return (
    <Page title="Conditions d’utilisation">
      <section><H>1. Éditeur</H><p>L’application {LEGAL.editeur} est éditée par {LEGAL.editeur}. Contact : {LEGAL.contact}.</p></section>
      <section><H>2. Objet</H><p>L’application permet de demander un devis pour des services automobiles (programmation de clés, serrurerie automobile, diagnostic électronique, assistance), de suivre sa demande et de payer en Pi.</p></section>
      <section><H>3. Compte et connexion</H><p>La connexion se fait uniquement avec votre compte Pi Network. Vous êtes responsable de l’usage de votre compte.</p></section>
      <section><H>4. Devis et paiements</H><p>Aucun prix n’est fixé à l’avance : le prestataire établit un devis. Des frais de devis peuvent être demandés. Les paiements se font uniquement en Pi ; les montants sont fixés et vérifiés par le serveur. Un acompte ou le paiement intégral du devis déclenche la prestation.</p></section>
      <section><H>5. Preuve de propriété</H><p>Pour les services touchant aux clés, aux serrures ou à l’antidémarrage, vous certifiez être propriétaire du véhicule ou autorisé à intervenir dessus. Nous pouvons refuser toute intervention en l’absence de cette garantie.</p></section>
      <section><H>6. Responsabilité</H><p>Nous mettons en œuvre les moyens raisonnables pour assurer le service, sans garantie de disponibilité continue. L’application peut évoluer ou être interrompue.</p></section>
      <section><H>7. Réseau de test</H><p>Tant que l’application fonctionne sur Pi Testnet, aucun Pi réel n’est dépensé et les opérations n’ont aucune valeur monétaire.</p></section>
      <section><H>8. Contact</H><p>{LEGAL.contact}</p></section>
    </Page>
  );
}

export function Confidentialite() {
  return (
    <Page title="Politique de confidentialité">
      <section><H>1. Responsable du traitement</H><p>{LEGAL.editeur}. Contact : {LEGAL.contact}.</p></section>
      <section>
        <H>2. Données collectées</H>
        <ul className="list-disc space-y-1 pl-5">
          <li>Votre nom d’utilisateur Pi et l’identifiant Pi associé (fournis par Pi Network lors de la connexion) ;</li>
          <li>les informations de votre véhicule que vous saisissez (marque, modèle, année, plaque, numéro de série) ;</li>
          <li>le contenu de vos demandes, devis et notifications ;</li>
          <li>l’historique de vos paiements (montants, état, identifiant de transaction).</li>
        </ul>
        <p className="mt-1">Nous ne collectons pas votre mot de passe Pi ni vos clés de portefeuille.</p>
      </section>
      <section><H>3. Finalité</H><p>Ces données servent uniquement à traiter vos demandes, établir et suivre les devis, vérifier les paiements, émettre les factures, vous notifier, et assurer la sécurité du service.</p></section>
      <section><H>4. Durée de conservation</H><p>Les données de compte et de véhicule sont conservées tant que votre compte est actif. Les paiements et factures sont conservés pendant la durée des obligations comptables et légales applicables. Vous pouvez demander la suppression des autres données.</p></section>
      <section><H>5. Partage</H><p>Vos données ne sont pas vendues. Elles sont traitées par nos prestataires techniques d’hébergement et de base de données, et échangées avec Pi Network pour la connexion et les paiements.</p></section>
      <section><H>6. Vos droits</H><p>Vous pouvez demander l’accès, la rectification, la suppression de vos données, ou vous opposer à leur traitement, en nous écrivant à l’adresse de contact ci-dessous.</p></section>
      <section><H>7. Contact</H><p>{LEGAL.contact}</p></section>
    </Page>
  );
}
