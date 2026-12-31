const prisma = require('../lib/prisma');
const { normalizeText } = require('./dateResolver');

const STOP_WORDS = new Set([
  'le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'd', 'sur', 'pour', 'avec',
  'voiture', 'vehicule', 'auto', 'location', 'reserver', 'reservation', 'estimer',
  'simuler', 'devis', 'prix', 'tarif', 'disponibilite', 'dispo', 'disponible',
]);

async function resolveVehicle({
  vehicleId,
  plateNumber,
  vehicleQuery,
  includeArchived = false,
} = {}) {
  const statusFilter = includeArchived ? {} : { status: { not: 'ARCHIVE' } };

  if (vehicleId !== undefined && vehicleId !== null && vehicleId !== '') {
    const id = Number(vehicleId);
    if (Number.isInteger(id) && id > 0) {
      const vehicle = await prisma.vehicle.findFirst({
        where: { id, ...statusFilter },
      });
      if (vehicle) {
        return { status: 'FOUND', vehicle, candidates: [vehicle] };
      }
      return { status: 'NOT_FOUND', vehicle: null, candidates: [] };
    }
  }

  if (typeof plateNumber === 'string' && plateNumber.trim()) {
    const plate = plateNumber.trim();
    const vehicle = await prisma.vehicle.findFirst({
      where: {
        plateNumber: { equals: plate, mode: 'insensitive' },
        ...statusFilter,
      },
    });
    if (vehicle) {
      return { status: 'FOUND', vehicle, candidates: [vehicle] };
    }
    return { status: 'NOT_FOUND', vehicle: null, candidates: [] };
  }

  if (typeof vehicleQuery === 'string' && vehicleQuery.trim()) {
    const normalizedQuery = normalizeText(vehicleQuery);
    const tokens = normalizedQuery
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

    if (tokens.length === 0) {
      return { status: 'NOT_FOUND', vehicle: null, candidates: [] };
    }

    const vehicles = await prisma.vehicle.findMany({
      where: statusFilter,
      orderBy: { id: 'asc' },
    });

    const scored = [];
    for (const vehicle of vehicles) {
      const haystack = normalizeText(
        `${vehicle.brand} ${vehicle.model} ${vehicle.plateNumber} ${vehicle.category}`
      );
      const exactFull = normalizeText(`${vehicle.brand} ${vehicle.model}`);
      let score = 0;

      if (normalizedQuery === exactFull || normalizedQuery.includes(exactFull)) {
        score += 100;
      }

      let matchedTokens = 0;
      for (const token of tokens) {
        if (haystack.includes(token)) {
          matchedTokens += 1;
          score += 10;
        }
      }

      if (matchedTokens > 0) {
        scored.push({ vehicle, score, matchedTokens });
      }
    }

    if (scored.length === 0) {
      return { status: 'NOT_FOUND', vehicle: null, candidates: [] };
    }

    scored.sort((a, b) => b.score - a.score || b.matchedTokens - a.matchedTokens);
    const bestScore = scored[0].score;
    const topMatches = scored
      .filter((item) => item.score === bestScore)
      .map((item) => item.vehicle);

    if (topMatches.length === 1) {
      return { status: 'FOUND', vehicle: topMatches[0], candidates: topMatches };
    }

    return {
      status: 'AMBIGUOUS',
      vehicle: null,
      candidates: topMatches.slice(0, 5),
    };
  }

  return { status: 'NOT_FOUND', vehicle: null, candidates: [] };
}

async function resolveReservation({
  reservationId,
  reference,
  latest = false,
  user = null,
} = {}) {
  const isClient = user && user.role === 'CLIENT';
  const ownershipWhere = isClient ? { userId: user.id } : {};
  const include = {
    vehicle: true,
    user: true,
    options: {
      include: { option: true },
    },
  };

  if (reservationId !== undefined && reservationId !== null && reservationId !== '') {
    const id = Number(reservationId);
    if (Number.isInteger(id) && id > 0) {
      const reservation = await prisma.reservation.findFirst({
        where: { id, ...ownershipWhere },
        include,
      });
      if (reservation) {
        return { status: 'FOUND', reservation };
      }
      return { status: 'NOT_FOUND', reservation: null };
    }
  }

  if (typeof reference === 'string' && reference.trim()) {
    const reservation = await prisma.reservation.findFirst({
      where: {
        reference: { equals: reference.trim().toUpperCase(), mode: 'insensitive' },
        ...ownershipWhere,
      },
      include,
    });
    if (reservation) {
      return { status: 'FOUND', reservation };
    }
    return { status: 'NOT_FOUND', reservation: null };
  }

  if (latest && user && user.id) {
    const reservation = await prisma.reservation.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      include,
    });
    if (reservation) {
      return { status: 'FOUND', reservation };
    }
  }

  return { status: 'NOT_FOUND', reservation: null };
}

async function resolveOptions({ optionIds = [], optionNames = [], freeText = '' } = {}) {
  const activeOptions = await prisma.option.findMany({
    where: { isActive: true },
    orderBy: { id: 'asc' },
  });

  const matchedMap = new Map();
  const unmatchedNames = [];

  if (Array.isArray(optionIds)) {
    for (const rawId of optionIds) {
      const id = Number(rawId);
      const found = activeOptions.find((opt) => opt.id === id);
      if (found) matchedMap.set(found.id, found);
    }
  }

  if (Array.isArray(optionNames)) {
    for (const rawName of optionNames) {
      const norm = normalizeText(String(rawName || ''));
      if (!norm) continue;
      const found = activeOptions.find((opt) => {
        const optNorm = normalizeText(opt.name);
        return optNorm === norm || optNorm.includes(norm) || norm.includes(optNorm);
      });
      if (found) {
        matchedMap.set(found.id, found);
      } else {
        unmatchedNames.push(rawName);
      }
    }
  }

  if (typeof freeText === 'string' && freeText.trim()) {
    const normText = normalizeText(freeText);
    for (const opt of activeOptions) {
      const optNorm = normalizeText(opt.name);
      if (optNorm && normText.includes(optNorm)) {
        matchedMap.set(opt.id, opt);
      }
    }
  }

  const matchedOptions = Array.from(matchedMap.values());
  return {
    matchedOptions,
    optionIds: matchedOptions.map((opt) => opt.id),
    unmatchedNames,
  };
}

module.exports = {
  resolveVehicle,
  resolveReservation,
  resolveOptions,
};
