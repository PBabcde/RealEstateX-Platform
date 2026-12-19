import { propertyAddress } from "@workspace/investment-policy";
import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useListProperties, useUpdateDeal, getGetDealQueryKey, getListDealsQueryKey, type DealRecord } from "@workspace/api-client-react";
import { InvestmentFields } from "./investment-fields";

export function DealAssumptionsEditor({ deal }: { deal: DealRecord }) {
  const [value, setValue] = useState(deal.investmentAssumptions);
  const [rent, setRent] = useState(String(deal.monthlyRent));
  const [saved, setSaved] = useState(false);
  const selectedProperty = useListProperties().data?.find(p => p.propertyId === deal.propertyId);
  const update = useUpdateDeal();
  const client = useQueryClient();
  const addressNeedsRecheck = /(?:Adrescontrole verlopen|Brongegevens voor dit adres zijn gewijzigd)/i
    .test(deal.score.assessment?.regionVerification ?? "");
  const save = (event: FormEvent) => {
    event.preventDefault();
    setSaved(false);
    update.mutate({ dealId: deal.dealId, data: { investmentAssumptions: value, monthlyRent: Number(rent) } }, {
      onSuccess: () => {
        void client.invalidateQueries({ queryKey: getGetDealQueryKey(deal.dealId) });
        void client.invalidateQueries({ queryKey: getListDealsQueryKey() });
        setSaved(true);
      },
    });
  };
  return <details open={addressNeedsRecheck} className="rounded-xl border border-border p-3">
    <summary className="cursor-pointer text-xs font-bold">Investeringsaannames aanvullen of corrigeren</summary>
    <form onSubmit={save}>
      <label className="mt-3 block text-xs font-semibold">Kale huur per maand (€)
        <input type="number" required min="0" step="0.01" value={rent} onChange={e => { setRent(e.target.value); setSaved(false); }} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" />
      </label>
      <InvestmentFields address={propertyAddress(selectedProperty)} value={value} onChange={next => { setValue(next); setSaved(false); }} />
      <button disabled={update.isPending} className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground">{addressNeedsRecheck ? "Opslaan en adres opnieuw toetsen" : "Opslaan en opnieuw toetsen"}</button>
      {saved && <p role="status" className="mt-2 text-xs">Opgeslagen en opnieuw getoetst.</p>}
      {update.isError && <p role="alert" className="mt-2 text-xs text-destructive">Opslaan mislukt. Je invoer blijft behouden.</p>}
    </form>
  </details>;
}
