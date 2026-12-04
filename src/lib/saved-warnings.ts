import {fresh, type WarningSnapshot} from './model';

export function savedWarnings(snapshot: WarningSnapshot | null | undefined, now: number) {
 const available = !!snapshot?.verified && Number.isFinite(Date.parse(snapshot.collectedAt))
  && Date.parse(snapshot.collectedAt) <= now + 300000 && Array.isArray(snapshot.cities);
 const delayed = available && (!!snapshot.error || !fresh(snapshot.collectedAt, 90, now));
 return {snapshot: available ? snapshot : null, delayed};
}
