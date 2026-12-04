import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, errorText } from '../lib/api';
import type { Service } from '../components/ServiceCard';
import { formatPi } from '../lib/money';
import { pay } from '../lib/pi';

type Vehicle = { id: string; brand: string; model: string; year: number | null };

const URGENCY = { normal: 'Normal', urgent: 'Urgent', emergency: 'Très urgent' } as const;

export default function RequestForm() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [created, setCreated] = useState<{ id: string; number: string; fee_units: number; fee_paid: boolean } | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [serviceId, setServiceId] = useState(params.get('service') ?? '');
  const [vehicleId, setVehicleId] = useState('');
  const [addingVehicle, setAddingVehicle] = useState(false);
  const [nv, setNv] = useState({ brand: '', model: '', year: '' });
  const [description, setDescription] = useState('');
  const [interventionType, setInterventionType] = useState<'workshop' | 'onsite'>('workshop');
  const [urgency, setUrgency] = useState<keyof typeof URGENCY>('normal');
  const [desiredDate, setDesiredDate] = useState('');
  const [locationText, setLocationText] = useState('');
  const [ownership, setOwnership] = useState(false);

  const [step, setStep] = useState<'edit' | 'review' | 'done'>('edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api<{ services: Service[] }>('/services'), api<{ vehicles: Vehicle[] }>('/vehicles')])
      .then(([s, v]) => {
        setServices(s.services);
        setVehicles(v.vehicles);
        if (v.vehicles.length === 0) setAddingVehicle(true);
        else setVehicleId(v.vehicles[0].id);
      })
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoaded(true));
  }, []);

  const service = useMemo(() => services.find((s) => s.id === serviceId), [services, serviceId]);
  const vehicle = vehicles.find((v) => v.id === vehicleId);

  const canReview =
    !!service &&
    (addingVehicle ? nv.brand.trim() && nv.model.trim() : !!vehicleId) &&
    (!service.requires_ownership_check || ownership) &&
    (interventionType === 'workshop' || locationText.trim().length > 2);

  const onReview = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (canReview) setStep('review');
  };

  const onSubmit = async () => {
    if (!service) return;
    setBusy(true);
    setError('');
    try {
      let vid = vehicleId;
      if (addingVehicle) {
        const year = nv.year ? Number(nv.year) : undefined;
        const r = await api<{ vehicle: Vehicle }>('/vehicles', {
          body: { brand: nv.brand.trim(), model: nv.model.trim(), ...(year ? { year } : {}) },
        });
        vid = r.vehicle.id;
      }
      const res = await api<{ request: { id: string; number: string; fee_units: number; fee_paid: boolean } }>('/requests', {
        body: {
          serviceId: service.id,
          vehicleId: vid,
          description,
          interventionType,
          urgency,
          ...(desiredDate ? { desiredDate } : {}),
          ...(interventionType === 'onsite' ? { locationText: locationText.trim() } : {}),
          ownershipConfirmed: ownership,
        },
      });
      setCreated(res.request);
      setStep('done');
    } catch (e) {
      setError(errorText(e));
      setStep('edit');
    } finally {
      setBusy(false);
    }
  };

  if (!loaded) return <p className="text-steel-400">Chargement…</p>;

  if (step === 'done' && created) {
    const payNow = async () => {
      setBusy(true);
      setError('');
      try {
        await pay({ kind: 'quote_fee', requestId: created.id, amountUnits: created.fee_units, memo: `Frais de devis ${created.number}` });
        navigate(`/demandes/${created.id}`);
      } catch (e) {
        setError((e as Error).message === 'hors_pi_browser' ? 'Ouvrez cette application dans le Pi Browser pour payer.' : errorText(e));
      } finally {
        setBusy(false);
      }
    };
    return (
      <div className="card space-y-3 text-center">
        <div className="text-4xl">{created.fee_paid ? '✅' : '🧾'}</div>
        <h1 className="text-lg font-bold">Demande créée ({created.number})</h1>
        {created.fee_paid ? (
          <>
            <p className="text-sm text-steel-300">Demande reçue. Nous préparons votre devis et vous serez notifié dès qu’il est disponible.</p>
            <Link to={`/demandes/${created.id}`} className="btn-gold">Suivre ma demande</Link>
          </>
        ) : (
          <>
            <p className="text-sm text-steel-300">
              Pour transmettre votre demande, réglez les frais de devis : <strong>{formatPi(created.fee_units)}</strong>. Vous pouvez aussi payer plus tard depuis le suivi de votre demande.
            </p>
            {error && <p role="alert" className="rounded-xl bg-red-950/60 p-3 text-sm text-red-200">{error}</p>}
            <button className="btn-gold" onClick={payNow} disabled={busy}>{busy ? 'Paiement…' : `Payer ${formatPi(created.fee_units)} maintenant`}</button>
            <Link to={`/demandes/${created.id}`} className="btn-ghost">Payer plus tard</Link>
          </>
        )}
      </div>
    );
  }

  if (step === 'review')
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <h1 className="text-xl font-extrabold">Vérifiez votre demande</h1>
        <dl className="card space-y-2 text-sm">
          <Row k="Service" v={service?.title} />
          <Row k="Véhicule" v={addingVehicle ? `${nv.brand} ${nv.model} ${nv.year}` : `${vehicle?.brand} ${vehicle?.model} ${vehicle?.year ?? ''}`} />
          <Row k="Intervention" v={interventionType === 'workshop' ? 'En atelier' : `Déplacement — ${locationText}`} />
          <Row k="Urgence" v={URGENCY[urgency]} />
          {desiredDate && <Row k="Date souhaitée" v={desiredDate} />}
          {description && <Row k="Description" v={description} />}
        </dl>
        {error && <p role="alert" className="rounded-xl bg-red-950/60 p-3 text-sm text-red-200">{error}</p>}
        <button className="btn-gold" onClick={onSubmit} disabled={busy}>{busy ? 'Envoi…' : 'Envoyer ma demande de devis'}</button>
        <button className="btn-ghost" onClick={() => setStep('edit')} disabled={busy}>Modifier</button>
      </div>
    );

  return (
    <form onSubmit={onReview} className="space-y-4">
      <h1 className="text-xl font-extrabold">Demander un devis</h1>
      {error && <p role="alert" className="rounded-xl bg-red-950/60 p-3 text-sm text-red-200">{error}</p>}

      <div>
        <label className="label" htmlFor="service">Service souhaité</label>
        <select id="service" className="input" value={serviceId} onChange={(e) => setServiceId(e.target.value)} required>
          <option value="">Choisir un service…</option>
          {services.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
        </select>
      </div>

      <fieldset className="space-y-3">
        <legend className="label">Votre véhicule</legend>
        {!addingVehicle && (
          <>
            <select className="input" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.brand} {v.model} {v.year ?? ''}</option>)}
            </select>
            <button type="button" className="text-sm text-gold-400 underline" onClick={() => setAddingVehicle(true)}>
              Ajouter un autre véhicule
            </button>
          </>
        )}
        {addingVehicle && (
          <div className="space-y-3">
            <input className="input" placeholder="Marque (ex. Toyota)" value={nv.brand} onChange={(e) => setNv({ ...nv, brand: e.target.value })} maxLength={60} />
            <input className="input" placeholder="Modèle (ex. Corolla)" value={nv.model} onChange={(e) => setNv({ ...nv, model: e.target.value })} maxLength={60} />
            <input className="input" placeholder="Année (ex. 2021)" inputMode="numeric" value={nv.year} onChange={(e) => setNv({ ...nv, year: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
            {vehicles.length > 0 && (
              <button type="button" className="text-sm text-gold-400 underline" onClick={() => setAddingVehicle(false)}>
                Utiliser un véhicule enregistré
              </button>
            )}
          </div>
        )}
      </fieldset>

      <div>
        <label className="label" htmlFor="desc">Description du problème</label>
        <textarea id="desc" className="input min-h-24" placeholder="Décrivez votre besoin…" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
      </div>

      <fieldset>
        <legend className="label">Type d’intervention</legend>
        <div className="grid grid-cols-2 gap-2">
          {([['workshop', 'En atelier'], ['onsite', 'Déplacement']] as const).map(([v, label]) => (
            <button key={v} type="button" onClick={() => setInterventionType(v)}
              className={`rounded-xl border px-3 py-3 text-sm font-semibold ${interventionType === v ? 'border-gold-500 bg-gold-500/15 text-gold-400' : 'border-night-700 bg-night-800'}`}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>

      {interventionType === 'onsite' && (
        <div>
          <label className="label" htmlFor="loc">Où doit-on intervenir ?</label>
          <input id="loc" className="input" placeholder="Quartier, ville, repère…" value={locationText} onChange={(e) => setLocationText(e.target.value)} maxLength={300} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="urg">Urgence</label>
          <select id="urg" className="input" value={urgency} onChange={(e) => setUrgency(e.target.value as keyof typeof URGENCY)}>
            {Object.entries(URGENCY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="date">Date souhaitée</label>
          <input id="date" type="date" className="input" value={desiredDate} onChange={(e) => setDesiredDate(e.target.value)} />
        </div>
      </div>

      {service?.requires_ownership_check && (
        <label className="card flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1 h-5 w-5 accent-yellow-500" checked={ownership} onChange={(e) => setOwnership(e.target.checked)} />
          <span>Je confirme être le propriétaire du véhicule ou avoir l’autorisation de son propriétaire. Une preuve pourra m’être demandée avant l’intervention.</span>
        </label>
      )}

      <button className="btn-gold" type="submit" disabled={!canReview}>Vérifier ma demande</button>
    </form>
  );
}

function Row({ k, v }: { k: string; v?: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-steel-400">{k}</dt>
      <dd className="text-right font-semibold">{v}</dd>
    </div>
  );
}
