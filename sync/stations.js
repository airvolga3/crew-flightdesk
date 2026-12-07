function activeStationServices(auth) {
  const roles = Object.values(auth);
  return Object.fromEntries(Object.keys(stationRoles).map(role => [role, roles.includes(role)]));
}

function stationFlight(flight, role) {
  const { type, briefing, journeys } = flight;
  const station = journeys.map((trip, leg) => {
    if (role === 'maintenance') {
      const cases = technicalRecords(briefing, trip, leg).filter(record => record.tracking.sent).map(record => {
        const { id, kind, category, package: packageNumber, at, note, photo } = record.entry;
        const { revision, sent, received, responses } = record.tracking;
        return { aircraft: record.aircraft, tracking: { revision, sent, received, responses },
          entry: { id, kind, category, package: packageNumber, at, note, photo } };
      });
      return { cases };
    }
    const pack = current(briefing, leg);
    const order = trip.fuelOrders.at(-1);
    if (!order?.received || order.source !== ofpKey(pack, leg) || ofpDocument(pack).status !== 'issued') return { order: null };
    const { number, aircraft, package: packageNumber, target, uplift, received, delivery, verification } = order;
    return { closed: Boolean(trip.closed), order: { number, aircraft, package: packageNumber, target, uplift, received, delivery, verification } };
  });
  return { type, station };
}
