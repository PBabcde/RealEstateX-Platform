import { useRef, useState } from 'react';
import { lookupInvestmentAddress } from '@workspace/api-client-react';
import { gooi, transition, verifyRegion, type AddressEvidence } from '@workspace/investment-policy';

export function useAddressCheck() {
  const revision = useRef(0);
  const [evidence, setEvidence] = useState<AddressEvidence>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  function reset() {
    revision.current++;
    setEvidence(undefined);
    setPending(false);
    setFailed(false);
  }
  async function check(address: string) {
    reset();
    const id = revision.current;
    setPending(true);
    try {
      const result = await lookupInvestmentAddress({address});
      if (id === revision.current) setEvidence(result);
    } catch {
      if (id === revision.current) setFailed(true);
    } finally {
      if (id === revision.current) setPending(false);
    }
  }
  return {evidence, pending, failed, check, reset};
}

export function AddressCheck({address, radiusKm, lookup, preview = false}: {
  address: string; radiusKm?: number; lookup: ReturnType<typeof useAddressCheck>; preview?: boolean;
}) {
  const {evidence, pending, failed, check} = lookup;
  return <div className="my-3 space-y-2 text-xs leading-5">
    {preview && <p><strong>Objectadres:</strong> {address || 'Kies eerst een object.'} De server controleert dit adres bij het opslaan opnieuw.</p>}
    <p className="text-muted-foreground">Gebruik straat, huisnummer, postcode en plaats. Alleen het adres gaat voor controle naar PDOK/BAG (NL) of de Vlaamse Basisregisters (BE).</p>
    <button type="button" disabled={!address.trim() || pending} onClick={() => check(address)} className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">{pending ? 'Adres controleren…' : 'Controleer adres'}</button>
    <p role="status" className="break-words">{pending ? 'Nog geen uitslag.' : failed ? 'Adrescontrole mislukt. Probeer opnieuw.' : verifyRegion({address, evidence, radiusKm}).detail}</p>
    <details className="text-muted-foreground"><summary className="cursor-pointer font-semibold">Welke gebieden tellen mee?</summary>
      Cirkel 1: binnen de straal vanaf Grote Markt 1 in Gorinchem. Cirkel 2 heeft voorrang: {gooi.join(', ')} (Gooi) en {transition.join(', ')} (Randstad-transitiezones). Dit zijn beleidsgrenzen per gemeente. Cirkel 3: Vlaamse registeradressen.
    </details>
  </div>;
}

export function PropertyAddressCheck({address, radiusKm}: {address: string; radiusKm: number}) {
  const lookup = useAddressCheck();
  return <AddressCheck address={address} radiusKm={radiusKm} lookup={lookup} preview />;
}
