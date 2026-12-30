/** Selectable target times: the established steps up to 3 h, then half hours up to a full day. */
export const SM_DURATION_MINUTES = [45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 270, 300, 330, 360, 390, 420, 450, 480];
/** Same limit as the planning API. */
const MAX_MINUTES = 1440;

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} Min`;
  if (rest === 0) return `${hours} h`;
  if (rest === 15) return `${hours},25 h`;
  if (rest === 30) return `${hours},5 h`;
  if (rest === 45) return `${hours},75 h`;
  return `${hours} h ${rest} Min`;
}

/** The stored time always stays selectable, also when it is not one of the usual steps. */
export function smDurationOptions(current: string): Array<{ value: string; label: string }> {
  const minutes = Number(current);
  const all = Number.isInteger(minutes) && minutes > 0 && !SM_DURATION_MINUTES.includes(minutes)
    ? [...SM_DURATION_MINUTES, minutes].sort((left, right) => left - right)
    : SM_DURATION_MINUTES;
  return all.map((value) => ({ value: String(value), label: formatDuration(value) }));
}

/** A plain number means hours ("3,25"); "3:15", "3 h 15" and "45 Min" work as well. */
export function parseSmDuration(text: string): { value: string; label: string } | { error: string } | null {
  const input = text.trim().toLowerCase().replace(/\s+/g, " ").replace(",", ".");
  if (!input) return null;
  const clock = /^(\d+) ?(?:: ?(?=\d\d)|(?:h|std\.?|stunden?) ?)(\d{1,2}) ?(?:h|m|min\.?|minuten?)?$/.exec(input);
  const minutesOnly = /^(\d+) ?(?:m|min\.?|minuten?)$/.exec(input);
  const hoursOnly = /^(\d+\.?\d*|\.\d+) ?(?:h|std\.?|stunden?)?$/.exec(input);
  if (clock ? Number(clock[2]) > 59 : !minutesOnly && !hoursOnly) return { error: "Bitte so eingeben: 3,25 oder 3:15" };
  const minutes = clock ? Number(clock[1]) * 60 + Number(clock[2])
    : minutesOnly ? Number(minutesOnly[1])
    : Math.round(Number(hoursOnly![1]) * 60);
  if (minutes > MAX_MINUTES) return { error: minutesOnly || clock ? "Höchstens 24 h möglich" : "Höchstens 24 h. Minuten bitte als „45 Min“" };
  if (minutes < 1) return { error: "Mindestens 1 Minute" };
  return { value: String(minutes), label: formatDuration(minutes) };
}
