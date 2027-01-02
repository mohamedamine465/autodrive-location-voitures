const prisma = require('../lib/prisma');
const vehicleController = require('../controllers/vehicle.controller');
const optionController = require('../controllers/option.controller');
const reservationController = require('../controllers/reservation.controller');
const { ApiError } = require('../utils/apiError');
const { parseUtcDate, formatDateOnly } = require('../utils/dateUtils');
const { invokeController } = require('./invokeController');
const {
  resolveVehicle,
  resolveReservation,
  resolveOptions,
} = require('./entityResolver');

const ACTIVE_RESERVATION_STATUSES = ['EN_ATTENTE', 'CONFIRMEE', 'EN_COURS'];
const BLOCKING_MAINTENANCE_STATUSES = ['PLANIFIEE', 'EN_COURS'];
const MS_24_HOURS = 24 * 60 * 60 * 1000;

function formatVehicleCandidate(vehicle) {
  return {
    id: vehicle.id,
    brand: vehicle.brand,
    model: vehicle.model,
    year: vehicle.year,
    plateNumber: vehicle.plateNumber,
    category: vehicle.category,
    dailyPrice: Number(vehicle.dailyPrice),
    label: `${vehicle.brand} ${vehicle.model} (${vehicle.plateNumber})`,
  };
}

async function handleSearchVehicles({ args, user }) {
  const query = {};
  if (args.search) query.search = String(args.search);
  if (args.category) query.category = String(args.category);
  if (args.fuelType) query.fuelType = String(args.fuelType);
  if (args.transmission) query.transmission = String(args.transmission);
  if (args.maxPrice !== undefined && args.maxPrice !== null) {
    query.maxPrice = String(args.maxPrice);
  }
  if (args.startDate) query.startDate = String(args.startDate);
  if (args.endDate) query.endDate = String(args.endDate);

  const { data } = await invokeController(vehicleController.listVehicles, {
    user,
    query,
  });

  const vehicles = Array.isArray(data?.vehicles) ? data.vehicles : [];
  const count = vehicles.length;
  const summary =
    count === 0
      ? 'Aucun véhicule ne correspond à vos critères pour le moment.'
      : `${count} véhicule${count > 1 ? 's' : ''} trouvé${count > 1 ? 's' : ''} dans le catalogue.`;

  return {
    status: 'EXECUTED',
    resultType: 'VEHICLE_LIST',
    summary,
    data: {
      vehicles,
      filters: query,
    },
  };
}

async function handleGetVehicleAvailability({ args, user }) {
  const resolution = await resolveVehicle({
    vehicleId: args.vehicleId,
    plateNumber: args.plateNumber,
    vehicleQuery: args.vehicleQuery,
    includeArchived: user?.role === 'ADMIN',
  });

  if (resolution.status === 'AMBIGUOUS') {
    return {
      status: 'NEEDS_CLARIFICATION',
      resultType: 'CLARIFICATION',
      summary: 'Plusieurs véhicules correspondent à votre demande. Lequel souhaitez-vous consulter ?',
      clarification: {
        kind: 'VEHICLE_SELECTION',
        promptTemplate: 'Disponibilités de {label}',
        candidates: resolution.candidates.map(formatVehicleCandidate),
      },
    };
  }

  if (resolution.status === 'NOT_FOUND') {
    return {
      status: 'NEEDS_CLARIFICATION',
      resultType: 'CLARIFICATION',
      summary:
        'Je n’ai pas trouvé ce véhicule. Précisez la marque, le modèle ou l’immatriculation (ex. Dacia Duster).',
      clarification: { kind: 'MISSING_VEHICLE', candidates: [] },
    };
  }

  const { data } = await invokeController(vehicleController.getVehicleAvailability, {
    user,
    params: { id: String(resolution.vehicle.id) },
  });

  const blockedRanges = Array.isArray(data?.blockedRanges) ? data.blockedRanges : [];
  const vehicleLabel = `${resolution.vehicle.brand} ${resolution.vehicle.model}`;
  const summary =
    blockedRanges.length === 0
      ? `${vehicleLabel} est actuellement entièrement disponible (aucun créneau bloqué).`
      : `${vehicleLabel} possède ${blockedRanges.length} créneau${blockedRanges.length > 1 ? 'x' : ''} indisponible${blockedRanges.length > 1 ? 's' : ''}.`;

  return {
    status: 'EXECUTED',
    resultType: 'AVAILABILITY',
    summary,
    data: {
      vehicle: formatVehicleCandidate(resolution.vehicle),
      blockedRanges,
    },
  };
}

async function handleListOptions({ user }) {
  const { data } = await invokeController(optionController.listOptions, {
    user,
    query: { activeOnly: 'true' },
  });
  const options = Array.isArray(data?.options) ? data.options : [];
  return {
    status: 'EXECUTED',
    resultType: 'OPTION_LIST',
    summary:
      options.length === 0
        ? 'Aucune option de location active pour le moment.'
        : `${options.length} option${options.length > 1 ? 's' : ''} de location disponible${options.length > 1 ? 's' : ''}.`,
    data: { options },
  };
}

async function handleSimulateQuote({ args, rawPrompt, user }) {
  if (!args.startDate || !args.endDate) {
    return {
      status: 'NEEDS_CLARIFICATION',
      resultType: 'CLARIFICATION',
      summary:
        'Veuillez préciser les dates de début et de fin pour simuler le devis (ex. « du 10 au 13 janvier » ou « demain pour 3 jours »).',
      clarification: { kind: 'MISSING_DATES', candidates: [] },
    };
  }

  const resolution = await resolveVehicle({
    vehicleId: args.vehicleId,
    plateNumber: args.plateNumber,
    vehicleQuery: args.vehicleQuery,
  });

  if (resolution.status === 'AMBIGUOUS') {
    return {
      status: 'NEEDS_CLARIFICATION',
      resultType: 'CLARIFICATION',
      summary: 'Plusieurs véhicules correspondent. Sélectionnez celui pour lequel vous voulez le devis :',
      clarification: {
        kind: 'VEHICLE_SELECTION',
        promptTemplate: `Estime le prix de {label} du ${args.startDate} au ${args.endDate}`,
        candidates: resolution.candidates.map(formatVehicleCandidate),
      },
    };
  }

  if (resolution.status === 'NOT_FOUND') {
    return {
      status: 'NEEDS_CLARIFICATION',
      resultType: 'CLARIFICATION',
      summary:
        'Veuillez préciser le véhicule souhaité (marque/modèle ou immatriculation) pour calculer le devis.',
      clarification: { kind: 'MISSING_VEHICLE', candidates: [] },
    };
  }

  const { optionIds } = await resolveOptions({
    optionIds: args.optionIds,
    optionNames: args.optionNames,
    freeText: rawPrompt,
  });

  const { data } = await invokeController(reservationController.calculateQuote, {
    user,
    body: {
      vehicleId: resolution.vehicle.id,
      startDate: args.startDate,
      endDate: args.endDate,
      optionIds,
    },
  });

  return {
    status: 'EXECUTED',
    resultType: 'QUOTE_PREVIEW',
    summary: `Devis estimé pour ${resolution.vehicle.brand} ${resolution.vehicle.model} (${data.daysCount} jour${data.daysCount > 1 ? 's' : ''}) : ${data.totalPrice} MAD.`,
    data: {
      quote: data,
      vehicle: formatVehicleCandidate(resolution.vehicle),
      optionIds,
    },
  };
}

async function handleListMyReservations({ args, user }) {
  const query = {};
  if (args.status) query.status = String(args.status);

  const { data } = await invokeController(reservationController.listReservations, {
    user,
    query,
  });
  const reservations = Array.isArray(data?.reservations) ? data.reservations : [];
  const summary =
    reservations.length === 0
      ? 'Vous n’avez aucune réservation correspondant à ce filtre.'
      : `Vous avez ${reservations.length} réservation${reservations.length > 1 ? 's' : ''}.`;

  return {
    status: 'EXECUTED',
    resultType: 'RESERVATION_LIST',
    summary,
    data: { reservations },
  };
}

async function handlePreviewCreateReservation({ args, rawPrompt, user }) {
  if (!args.startDate || !args.endDate) {
    return {
      status: 'NEEDS_CLARIFICATION',
      resultType: 'CLARIFICATION',
      summary:
        'Pour préparer votre réservation, précisez la période souhaitée (ex. « demain pour 3 jours » ou « du 15 au 18 janvier »).',
      clarification: { kind: 'MISSING_DATES', candidates: [] },
    };
  }

  const resolution = await resolveVehicle({
    vehicleId: args.vehicleId,
    plateNumber: args.plateNumber,
    vehicleQuery: args.vehicleQuery,
  });

  if (resolution.status === 'AMBIGUOUS') {
    return {
      status: 'NEEDS_CLARIFICATION',
      resultType: 'CLARIFICATION',
      summary: 'Plusieurs véhicules correspondent. Lequel souhaitez-vous réserver ?',
      clarification: {
        kind: 'VEHICLE_SELECTION',
        promptTemplate: `Réserve {label} du ${args.startDate} au ${args.endDate}`,
        candidates: resolution.candidates.map(formatVehicleCandidate),
      },
    };
  }

  if (resolution.status === 'NOT_FOUND') {
    return {
      status: 'NEEDS_CLARIFICATION',
      resultType: 'CLARIFICATION',
      summary:
        'Je n’ai pas identifié le véhicule à réserver. Indiquez la marque, le modèle ou l’immatriculation.',
      clarification: { kind: 'MISSING_VEHICLE', candidates: [] },
    };
  }

  const vehicle = resolution.vehicle;
  const { optionIds } = await resolveOptions({
    optionIds: args.optionIds,
    optionNames: args.optionNames,
    freeText: rawPrompt,
  });

  // Calcul du devis + validation RG-02 / RG-03 via le contrôleur existant
  const { data: quote } = await invokeController(reservationController.calculateQuote, {
    user,
    body: {
      vehicleId: vehicle.id,
      startDate: args.startDate,
      endDate: args.endDate,
      optionIds,
    },
  });

  // Contrôle préliminaire RG-01 (anti-surbooking + maintenances bloquantes)
  const parsedStart = parseUtcDate(args.startDate);
  const parsedEnd = parseUtcDate(args.endDate);

  const [conflictingReservation, conflictingMaintenance] = await Promise.all([
    prisma.reservation.findFirst({
      where: {
        vehicleId: vehicle.id,
        status: { in: ACTIVE_RESERVATION_STATUSES },
        startDate: { lte: parsedEnd },
        endDate: { gte: parsedStart },
      },
      select: { reference: true, startDate: true, endDate: true },
    }),
    prisma.maintenance.findFirst({
      where: {
        vehicleId: vehicle.id,
        status: { in: BLOCKING_MAINTENANCE_STATUSES },
        startDate: { lte: parsedEnd },
        endDate: { gte: parsedStart },
      },
      select: { type: true, startDate: true, endDate: true },
    }),
  ]);

  if (conflictingReservation || conflictingMaintenance) {
    return {
      status: 'REJECTED',
      resultType: 'ERROR',
      errorCode: 'OVERBOOKING_CONFLICT',
      summary: conflictingReservation
        ? `Indisponible (RG-01) : ${vehicle.brand} ${vehicle.model} est déjà réservé du ${formatDateOnly(conflictingReservation.startDate)} au ${formatDateOnly(conflictingReservation.endDate)}.`
        : `Indisponible : ${vehicle.brand} ${vehicle.model} est en maintenance prévue sur cette période.`,
      data: null,
    };
  }

  return {
    status: 'PENDING_CONFIRMATION',
    resultType: 'ACTION_CONFIRMATION',
    summary: `Confirmation requise : réserver ${vehicle.brand} ${vehicle.model} du ${args.startDate} au ${args.endDate} pour ${quote.totalPrice} MAD.`,
    preview: {
      actionType: 'create_reservation',
      title: 'Confirmer la réservation',
      confirmLabel: 'Confirmer la réservation',
      vehicle: formatVehicleCandidate(vehicle),
      startDate: args.startDate,
      endDate: args.endDate,
      daysCount: quote.daysCount,
      baseVehiclePrice: quote.baseVehiclePrice,
      options: quote.options || [],
      optionsTotal: quote.optionsTotal,
      totalPrice: quote.totalPrice,
      checks: [
        'Disponibilité vérifiée (RG-01)',
        'Dates conformes (RG-02)',
        'Devis calculé (RG-03)',
      ],
    },
    pendingPayload: {
      toolName: 'create_reservation',
      body: {
        vehicleId: vehicle.id,
        startDate: args.startDate,
        endDate: args.endDate,
        optionIds,
      },
    },
  };
}

async function handlePreviewCancelReservation({ args, user }) {
  const resolution = await resolveReservation({
    reservationId: args.reservationId,
    reference: args.reference,
    latest: Boolean(args.latest),
    user,
  });

  if (resolution.status !== 'FOUND') {
    return {
      status: 'NEEDS_CLARIFICATION',
      resultType: 'CLARIFICATION',
      summary:
        'Je n’ai pas trouvé cette réservation. Précisez sa référence (ex. RES-2026-0001) ou indiquez « ma dernière réservation ».',
      clarification: { kind: 'MISSING_RESERVATION', candidates: [] },
    };
  }

  const reservation = resolution.reservation;

  if (!['EN_ATTENTE', 'CONFIRMEE'].includes(reservation.status)) {
    return {
      status: 'REJECTED',
      resultType: 'ERROR',
      errorCode: 'INVALID_TRANSITION',
      summary: `Impossible d’annuler la réservation ${reservation.reference} car son statut est ${reservation.status} (RG-06).`,
      data: null,
    };
  }

  if (reservation.status === 'CONFIRMEE' && user.role === 'CLIENT') {
    const msUntilStart = reservation.startDate.getTime() - Date.now();
    if (msUntilStart < MS_24_HOURS) {
      return {
        status: 'REJECTED',
        resultType: 'ERROR',
        errorCode: 'CANCELLATION_WINDOW_EXPIRED',
        summary: `Annulation refusée (RG-04) : la réservation confirmée ${reservation.reference} débute dans moins de 24 heures. Veuillez contacter l’agence.`,
        data: null,
      };
    }
  }

  const vehicleLabel = reservation.vehicle
    ? `${reservation.vehicle.brand} ${reservation.vehicle.model}`
    : `Véhicule #${reservation.vehicleId}`;

  return {
    status: 'PENDING_CONFIRMATION',
    resultType: 'ACTION_CONFIRMATION',
    summary: `Confirmation requise : annuler la réservation ${reservation.reference} (${vehicleLabel}).`,
    preview: {
      actionType: 'cancel_reservation',
      title: 'Confirmer l’annulation',
      confirmLabel: 'Confirmer l’annulation',
      reference: reservation.reference,
      currentStatus: reservation.status,
      vehicleLabel,
      startDate: formatDateOnly(reservation.startDate),
      endDate: formatDateOnly(reservation.endDate),
      totalPrice: Number(reservation.totalPrice),
      cancellationReason: args.cancellationReason || null,
      checks: ['Éligibilité RG-04 et RG-06 vérifiée'],
    },
    pendingPayload: {
      toolName: 'cancel_reservation',
      params: { id: String(reservation.id) },
      body: {
        cancellationReason: args.cancellationReason || 'Annulée via l’assistant',
      },
    },
  };
}

async function handleGetReservationPdfLink({ args, user }) {
  const resolution = await resolveReservation({
    reservationId: args.reservationId,
    reference: args.reference,
    latest: Boolean(args.latest),
    user,
  });

  if (resolution.status !== 'FOUND') {
    return {
      status: 'NEEDS_CLARIFICATION',
      resultType: 'CLARIFICATION',
      summary:
        'Je n’ai pas trouvé la réservation pour le contrat PDF. Précisez la référence (ex. RES-2026-0001).',
      clarification: { kind: 'MISSING_RESERVATION', candidates: [] },
    };
  }

  const reservation = resolution.reservation;
  const allowedPdfStatuses = ['CONFIRMEE', 'EN_COURS', 'TERMINEE'];
  if (!allowedPdfStatuses.includes(reservation.status)) {
    return {
      status: 'REJECTED',
      resultType: 'ERROR',
      errorCode: 'PDF_NOT_AVAILABLE',
      summary: `Le contrat PDF de ${reservation.reference} n’est disponible qu’à partir du statut CONFIRMEE (statut actuel : ${reservation.status}).`,
      data: null,
    };
  }

  const vehicleLabel = reservation.vehicle
    ? `${reservation.vehicle.brand} ${reservation.vehicle.model}`
    : `Véhicule #${reservation.vehicleId}`;

  return {
    status: 'EXECUTED',
    resultType: 'PDF_LINK',
    summary: `Le contrat PDF de la réservation ${reservation.reference} (${vehicleLabel}) est prêt au téléchargement.`,
    data: {
      reservationId: reservation.id,
      reference: reservation.reference,
      status: reservation.status,
      vehicleLabel,
      startDate: formatDateOnly(reservation.startDate),
      endDate: formatDateOnly(reservation.endDate),
      totalPrice: Number(reservation.totalPrice),
      pdfPath: `/reservations/${reservation.id}/pdf`,
      fileName: `contrat-${reservation.reference}.pdf`,
    },
  };
}

async function executeToolPrompt({ toolName, args = {}, rawPrompt = '', user = null }) {
  switch (toolName) {
    case 'search_vehicles':
      return handleSearchVehicles({ args, user });
    case 'get_vehicle_availability':
      return handleGetVehicleAvailability({ args, user });
    case 'list_options':
      return handleListOptions({ user });
    case 'simulate_quote':
      return handleSimulateQuote({ args, rawPrompt, user });
    case 'list_my_reservations':
      return handleListMyReservations({ args, user });
    case 'create_reservation':
      return handlePreviewCreateReservation({ args, rawPrompt, user });
    case 'cancel_reservation':
      return handlePreviewCancelReservation({ args, user });
    case 'get_reservation_pdf_link':
      return handleGetReservationPdfLink({ args, user });
    default:
      return {
        status: 'REJECTED',
        resultType: 'ERROR',
        errorCode: 'TOOL_NOT_IMPLEMENTED',
        summary: `L’outil « ${toolName} » sera activé au prochain lot (Sprint 4).`,
        data: null,
      };
  }
}

async function confirmToolExecution({ pendingPayload, user }) {
  if (!pendingPayload || !pendingPayload.toolName) {
    throw new ApiError(400, 'INVALID_PENDING_ACTION', 'Action en attente invalide.');
  }

  switch (pendingPayload.toolName) {
    case 'create_reservation': {
      const { data } = await invokeController(reservationController.createReservation, {
        user,
        body: pendingPayload.body || {},
      });
      return {
        status: 'EXECUTED',
        resultType: 'RESERVATION_CREATED',
        summary: `Réservation ${data.reference} créée avec succès (statut : ${data.status}).`,
        data: { reservation: data },
      };
    }

    case 'cancel_reservation': {
      const { data } = await invokeController(reservationController.cancelReservation, {
        user,
        params: pendingPayload.params || {},
        body: pendingPayload.body || {},
      });
      return {
        status: 'EXECUTED',
        resultType: 'RESERVATION_CANCELLED',
        summary: `Réservation ${data.reference} annulée avec succès.`,
        data: { reservation: data },
      };
    }

    default:
      throw new ApiError(
        400,
        'UNSUPPORTED_CONFIRM_TOOL',
        `L’outil « ${pendingPayload.toolName} » ne supporte pas encore la confirmation.`
      );
  }
}

module.exports = {
  executeToolPrompt,
  confirmToolExecution,
};
