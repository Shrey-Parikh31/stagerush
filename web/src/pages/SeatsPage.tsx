import { useParams } from 'react-router';
import { Loading, Missing, Unreachable } from '../components/bits';
import { SeatPicker } from '../components/SeatPicker';
import { WaitingLine } from '../components/WaitingLine';
import { useLine, useMe, useShow } from '../queries';

/** The seat map, or the waiting line for it when the show has one and it is not this fan's turn. */
export function SeatsPage() {
  const { id = '' } = useParams(), s = useShow(id), me = useMe();
  const asks = me !== null && Boolean(s?.has_line);
  // The frame already asks about lines the fan is in. This page asks about the rest.
  const line = useLine(id, asks, !me?.lines.includes(id));
  if (!s) return <Missing />;
  if (asks && line.data === undefined) return line.isError ? <Unreachable again={() => line.refetch()} /> : <Loading />;
  const place = asks ? line.data ?? null : null;
  return s.has_line && place?.state !== 'in' ? <WaitingLine key={id} show={s} line={place} /> : <SeatPicker key={id} show={s} line={place} />;
}
