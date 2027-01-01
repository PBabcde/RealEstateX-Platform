import {
  HIDDEN_OPPORTUNITY_FILTERS,
  type HiddenOpportunityFilterId,
} from "@/lib/hidden-opportunity-score";

type HiddenOpportunityFilterChipsProps = {
  selected: HiddenOpportunityFilterId;
  onSelect: (filter: HiddenOpportunityFilterId) => void;
  sortByPotential: boolean;
  onSortByPotentialChange: (enabled: boolean) => void;
};

export function HiddenOpportunityFilterChips({
  selected,
  onSelect,
  sortByPotential,
  onSortByPotentialChange,
}: HiddenOpportunityFilterChipsProps) {
  return (
    <section className="rounded-2xl border border-[#dfe3d8] bg-[#f8faf6] p-4 sm:p-5" aria-label="Verborgen potentie filters">
      <div className="flex flex-col gap-4">
        <div>
          <p className="mono text-[9px] font-semibold uppercase tracking-[.16em] text-[#758276]">Selectie</p>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Filter op objectkenmerk" data-testid="group-hidden-opportunity-filters">
            {HIDDEN_OPPORTUNITY_FILTERS.map((filter) => {
              const isSelected = selected === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelect(filter.id)}
                  className={`min-h-9 rounded-full border px-3 py-2 text-[10px] font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#537963] ${
                    isSelected
                      ? "border-[#45694f] bg-[#355842] text-[#f8faf4]"
                      : "border-[#d7ded4] bg-[#fffefa] text-[#52685a] hover:border-[#9caf9d] hover:bg-[#eff4ee]"
                  }`}
                  data-testid={`button-hidden-opportunity-filter-${filter.id}`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-[#e2e7df] pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold text-[#405546]">Volgorde</p>
            <p className="mt-0.5 text-[10px] leading-4 text-[#78847a]">
              {sortByPotential ? "Rangschikken op onderbouwde potentiepunten" : "Huidige volgorde behouden"}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={sortByPotential}
            aria-label="Sorteer op verborgen potentie"
            onClick={() => onSortByPotentialChange(!sortByPotential)}
            className={`inline-flex min-h-10 items-center gap-3 self-start rounded-xl border px-3 py-2 text-xs font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#537963] sm:self-auto ${
              sortByPotential
                ? "border-[#bdcfbf] bg-[#edf4ee] text-[#365c43]"
                : "border-[#dce1d8] bg-[#fffefa] text-[#657268]"
            }`}
            data-testid="switch-hidden-opportunity-sort"
          >
            <span
              aria-hidden="true"
              className={`relative h-5 w-9 rounded-full transition-colors ${sortByPotential ? "bg-[#56785b]" : "bg-[#bbc2b6]"}`}
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full bg-[#fffefa] shadow-sm transition-transform ${
                  sortByPotential ? "translate-x-[18px]" : "translate-x-0.5"
                }`}
              />
            </span>
            {sortByPotential ? "Potentie eerst" : "Huidige volgorde"}
          </button>
        </div>
      </div>
    </section>
  );
}
