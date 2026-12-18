export function formatControlRoomCount(
  value: number | null | undefined,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Niet gemeten";
  }
  return new Intl.NumberFormat("nl-NL").format(value);
}
