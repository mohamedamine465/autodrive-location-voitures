const { getTodayUtcString } = require('../utils/dateUtils');
const { normalizeText, extractDateRangeFromPrompt } = require('./dateResolver');
const {
  ROLES,
  normalizeRole,
  getToolByName,
  isToolAllowedForRole,
} = require('./toolRegistry');

const CATEGORY_KEYWORDS = {
  CITADINE: ['citadine', 'citadines', 'compacte'],
  BERLINE: ['berline', 'berlines', 'sedan'],
  SUV: ['suv', '4x4', 'crossover'],
  UTILITAIRE: ['utilitaire', 'utilitaires', 'fourgon', 'camionnette'],
  LUXE: ['luxe', 'premium', 'prestige'],
};

const FUEL_KEYWORDS = {
  ESSENCE: ['essence'],
  DIESEL: ['diesel', 'gazole'],
  HYBRIDE: ['hybride', 'hybrid'],
  ELECTRIQUE: ['electrique', 'electric', 'ev'],
};

const TRANSMISSION_KEYWORDS = {
  AUTOMATIQUE: ['automatique', 'auto', 'boite auto', 'bva'],
  MANUELLE: ['manuelle', 'manuel', 'boite manuelle', 'bvm'],
};

const RESERVATION_STATUS_KEYWORDS = {
  EN_ATTENTE: ['en attente', 'attente', 'a valider'],
  CONFIRMEE: ['confirmee', 'confirmees', 'validee', 'validees'],
  EN_COURS: ['en cours', 'louee', 'actives'],
  TERMINEE: ['terminee', 'terminees', 'cloturee'],
  ANNULEE: ['annulee', 'annulees'],
  REFUSEE: ['refusee', 'refusees'],
};

const MAINTENANCE_TYPE_KEYWORDS = {
  VIDANGE: ['vidange', 'huile'],
  REVISION: ['revision', 'entretien'],
  REPARATION: ['reparation', 'panne', 'frein', 'freins', 'moteur', 'embrayage', 'batterie'],
  CONTROLE_TECHNIQUE: ['controle technique', 'visite technique'],
  PNEUS: ['pneu', 'pneus', 'crevaison'],
  CARROSSERIE: ['carrosserie', 'pare-choc', 'rayure', 'choc'],
};

const KNOWN_VEHICLE_HINTS = [
  'dacia duster', 'dacia sandero', 'dacia logan', 'dacia',
  'renault clio', 'renault megane', 'renault kangoo', 'renault',
  'peugeot 208', 'peugeot 3008', 'peugeot 2008', 'peugeot',
  'volkswagen golf', 'volkswagen t-roc', 'volkswagen', 'vw',
  'toyota corolla', 'toyota yaris', 'toyota rav4', 'toyota',
  'hyundai tucson', 'hyundai i20', 'hyundai',
  'mercedes classe c', 'mercedes', 'bmw', 'audi',
  'clio', 'duster', 'sandero', 'logan', 'golf', 'tucson', '208', '3008', 'corolla', 'kangoo',
];

function matchDictionary(text, dictionary) {
  for (const [key, keywords] of Object.entries(dictionary)) {
    for (const kw of keywords) {
      const regex = new RegExp(`\\b${kw.replace(/\s+/g, '\\s+')}\\b`);
      if (regex.test(text)) {
        return key;
      }
    }
  }
  return null;
}

function extractCommonSlots(prompt, todayStr) {
  const text = normalizeText(prompt);
  const dates = extractDateRangeFromPrompt(prompt, todayStr);

  // Référence RES-YYYY-XXXX
  const refMatch = prompt.match(/\b(RES-\d{4}-\d{3,6})\b/i);
  const reference = refMatch ? refMatch[1].toUpperCase() : null;

  // Plaque d'immatriculation (ex: 12345-A-6 ou AA-123-BB)
  const plateMatch = prompt.match(/\b(\d{2,6}-[A-Za-z]-\d{1,3}|[A-Za-z]{2}-\d{3}-[A-Za-z]{2})\b/);
  const plateNumber = plateMatch ? plateMatch[1].toUpperCase() : null;

  // Prix max ("moins de 400", "max 500 mad", "budget 350", "<= 400")
  const maxPriceMatch = text.match(
    /(?:moins de|max(?:imum)?|budget(?:\s+de)?|<=|inferieur a)\s*(\d{2,5})\s*(?:mad|dh|dhs)?/
  );
  const maxPrice = maxPriceMatch ? Number(maxPriceMatch[1]) : null;

  // Kilométrage ("45800 km", "kilometrage 45800")
  const mileageMatch =
    text.match(/(\d{2,7})\s*km\b/) || text.match(/kilometrage\s*(?:de|:)?\s*(\d{2,7})/);
  const mileage = mileageMatch ? Number(mileageMatch[1]) : null;

  // Montant payé ("800 mad", "paye 500", "paiement de 1200 dh")
  const amountMatch =
    text.match(/(?:paye|paiement|regle|encaisse|montant|verse)(?:\s+de)?\s*(\d+(?:[.,]\d{1,2})?)/) ||
    text.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:mad|dh|dhs)\b/);
  const amountPaid = amountMatch ? Number(amountMatch[1].replace(',', '.')) : null;

  // Indice véhicule
  let vehicleQuery = null;
  for (const hint of KNOWN_VEHICLE_HINTS) {
    const regex = new RegExp(`\\b${hint.replace(/\s+/g, '\\s+')}\\b`);
    if (regex.test(text)) {
      vehicleQuery = hint;
      break;
    }
  }

  return {
    text,
    dates,
    reference,
    plateNumber,
    maxPrice,
    mileage,
    amountPaid,
    vehicleQuery,
    category: matchDictionary(text, CATEGORY_KEYWORDS),
    fuelType: matchDictionary(text, FUEL_KEYWORDS),
    transmission: matchDictionary(text, TRANSMISSION_KEYWORDS),
    reservationStatus: matchDictionary(text, RESERVATION_STATUS_KEYWORDS),
    maintenanceType: matchDictionary(text, MAINTENANCE_TYPE_KEYWORDS),
    latest: /\b(derniere|dernier|recente)\b/.test(text),
  };
}

function detectIntent(slots, role) {
  const { text } = slots;

  // Ordre précis : du plus spécifique au plus général
  if (/\b(kpi|kpis|statistique|statistiques|chiffre d'affaires|ca du mois|taux d'occupation|tableau de bord)\b/.test(text)) {
    return {
      toolName: 'get_dashboard_kpis',
      args: {
        ...(slots.dates.startDate ? { from: slots.dates.startDate } : {}),
        ...(slots.dates.endDate ? { to: slots.dates.endDate } : {}),
      },
    };
  }

  if (/\b(archive|archiver)\b/.test(text) && /\b(vehicule|voiture)\b|plateNumber|vehicleQuery/.test(text + (slots.plateNumber ? ' plateNumber' : '') + (slots.vehicleQuery ? ' vehicleQuery' : ''))) {
    return {
      toolName: 'archive_vehicle',
      args: {
        ...(slots.plateNumber ? { plateNumber: slots.plateNumber } : {}),
        ...(slots.vehicleQuery ? { vehicleQuery: slots.vehicleQuery } : {}),
      },
    };
  }

  if (/\b(pdf|contrat|facture|telecharge|telecharger)\b/.test(text)) {
    return {
      toolName: 'get_reservation_pdf_link',
      args: {
        ...(slots.reference ? { reference: slots.reference } : {}),
        ...(slots.latest ? { latest: true } : {}),
      },
    };
  }

  if (/\b(check[- ]?in|retour|restitution|rendu)\b/.test(text)) {
    return {
      toolName: 'checkin_reservation',
      args: {
        ...(slots.reference ? { reference: slots.reference } : {}),
        ...(slots.mileage !== null ? { endMileage: slots.mileage } : {}),
        ...(slots.dates.singleDate ? { actualReturnDate: slots.dates.singleDate } : {}),
      },
    };
  }

  if (/\b(check[- ]?out|depart|remise des cles)\b/.test(text)) {
    return {
      toolName: 'checkout_reservation',
      args: {
        ...(slots.reference ? { reference: slots.reference } : {}),
        ...(slots.mileage !== null ? { startMileage: slots.mileage } : {}),
      },
    };
  }

  if (/\b(paiement|paye|payer|encaisse|encaisser|regle|regler)\b/.test(text)) {
    return {
      toolName: 'record_payment',
      args: {
        ...(slots.reference ? { reference: slots.reference } : {}),
        ...(slots.amountPaid !== null ? { amountPaid: slots.amountPaid } : {}),
        ...(/\b(solde|integral|totalite|complet|paye completement)\b/.test(text)
          ? { paymentStatus: 'PAYE' }
          : {}),
      },
    };
  }

  if (/\b(valide|valider|approuve|approuver|confirme|confirmer)\b/.test(text) && (slots.reference || /\breservation\b/.test(text))) {
    return {
      toolName: 'validate_reservation',
      args: {
        ...(slots.reference ? { reference: slots.reference } : {}),
        decision: 'CONFIRMEE',
      },
    };
  }

  if (/\b(refuse|refuser|rejette|rejeter)\b/.test(text) && (slots.reference || /\breservation\b/.test(text))) {
    const reasonMatch = text.match(/(?:motif|raison|car|pour)\s*[: ]+(.+)$/);
    return {
      toolName: 'validate_reservation',
      args: {
        ...(slots.reference ? { reference: slots.reference } : {}),
        decision: 'REFUSEE',
        refusalReason: reasonMatch ? reasonMatch[1].trim() : 'Refusée par l’agence',
      },
    };
  }

  if (/\b(signale|signaler|planifie|planifier|declarer)\b/.test(text) && /\b(maintenance|panne|vidange|revision|reparation|pneu|pneus|frein|freins|controle technique|carrosserie)\b/.test(text)) {
    return {
      toolName: 'report_maintenance',
      args: {
        ...(slots.plateNumber ? { plateNumber: slots.plateNumber } : {}),
        ...(slots.vehicleQuery ? { vehicleQuery: slots.vehicleQuery } : {}),
        type: slots.maintenanceType || 'REPARATION',
        description: text,
        ...(slots.dates.startDate ? { startDate: slots.dates.startDate } : {}),
        ...(slots.dates.endDate ? { endDate: slots.dates.endDate } : {}),
      },
    };
  }

  if (/\b(maintenance|maintenances|atelier)\b/.test(text)) {
    return {
      toolName: 'list_maintenances',
      args: {
        ...(slots.vehicleQuery ? { vehicleQuery: slots.vehicleQuery } : {}),
        ...(/\ben cours\b/.test(text) ? { status: 'EN_COURS' } : {}),
        ...(/\bplanifiee|a venir\b/.test(text) ? { upcomingOnly: true } : {}),
      },
    };
  }

  if (/\b(annule|annuler|supprime|supprimer)\b/.test(text) && (slots.reference || /\breservation\b/.test(text) || slots.latest)) {
    return {
      toolName: 'cancel_reservation',
      args: {
        ...(slots.reference ? { reference: slots.reference } : {}),
        ...(slots.latest ? { latest: true } : {}),
      },
    };
  }

  if (/\b(estime|estimer|simule|simuler|devis|combien coute|cout|prix de|tarif de)\b/.test(text)) {
    return {
      toolName: 'simulate_quote',
      args: {
        ...(slots.plateNumber ? { plateNumber: slots.plateNumber } : {}),
        ...(slots.vehicleQuery ? { vehicleQuery: slots.vehicleQuery } : {}),
        ...(slots.dates.startDate ? { startDate: slots.dates.startDate } : {}),
        ...(slots.dates.endDate ? { endDate: slots.dates.endDate } : {}),
      },
    };
  }

  if (/\b(reserve|reserver|loue|louer|bloquer|je veux reserver|je voudrais reserver)\b/.test(text)) {
    return {
      toolName: 'create_reservation',
      args: {
        ...(slots.plateNumber ? { plateNumber: slots.plateNumber } : {}),
        ...(slots.vehicleQuery ? { vehicleQuery: slots.vehicleQuery } : {}),
        ...(slots.dates.startDate ? { startDate: slots.dates.startDate } : {}),
        ...(slots.dates.endDate ? { endDate: slots.dates.endDate } : {}),
      },
    };
  }

  if (/\b(mes reservations|mon historique|mes locations)\b/.test(text)) {
    return {
      toolName: 'list_my_reservations',
      args: {
        ...(slots.reservationStatus ? { status: slots.reservationStatus } : {}),
      },
    };
  }

  if (/\b(reservations|demandes)\b/.test(text) && (role === ROLES.AGENT || role === ROLES.ADMIN)) {
    return {
      toolName: 'list_reservations',
      args: {
        ...(slots.reservationStatus ? { status: slots.reservationStatus } : {}),
        ...(slots.reference ? { search: slots.reference } : {}),
      },
    };
  }

  if (/\b(options|equipements|gps|siege bebe)\b/.test(text) && !/\b(voiture|vehicule|suv|citadine|berline|duster|clio|reserve|devis|prix|estime)\b/.test(text)) {
    return {
      toolName: 'list_options',
      args: {},
    };
  }

  if (/\b(disponibilite|disponibilites|creneaux|calendrier)\b/.test(text) && (slots.vehicleQuery || slots.plateNumber)) {
    return {
      toolName: 'get_vehicle_availability',
      args: {
        ...(slots.plateNumber ? { plateNumber: slots.plateNumber } : {}),
        ...(slots.vehicleQuery ? { vehicleQuery: slots.vehicleQuery } : {}),
      },
    };
  }

  if (
    slots.category ||
    slots.fuelType ||
    slots.transmission ||
    slots.maxPrice !== null ||
    slots.vehicleQuery ||
    /\b(voiture|voitures|vehicule|vehicules|catalogue|dispo|disponible|disponibles|cherche|trouve|montre|liste)\b/.test(text)
  ) {
    return {
      toolName: 'search_vehicles',
      args: {
        ...(slots.vehicleQuery ? { search: slots.vehicleQuery } : {}),
        ...(slots.category ? { category: slots.category } : {}),
        ...(slots.fuelType ? { fuelType: slots.fuelType } : {}),
        ...(slots.transmission ? { transmission: slots.transmission } : {}),
        ...(slots.maxPrice !== null ? { maxPrice: slots.maxPrice } : {}),
        ...(slots.dates.startDate ? { startDate: slots.dates.startDate } : {}),
        ...(slots.dates.endDate ? { endDate: slots.dates.endDate } : {}),
      },
    };
  }

  return null;
}

function parsePromptLocally(prompt, userOrRole, { todayStr = getTodayUtcString() } = {}) {
  const role = normalizeRole(userOrRole);
  const slots = extractCommonSlots(prompt, todayStr);
  const detected = detectIntent(slots, role);

  if (!detected) {
    return {
      engine: 'LOCAL_FALLBACK',
      status: 'UNRECOGNIZED',
      toolName: null,
      args: {},
      message:
        'Je n’ai pas compris votre demande. Essayez par exemple une recherche de véhicule, un devis avec dates, ou la consultation de vos réservations.',
    };
  }

  const tool = getToolByName(detected.toolName);
  if (!tool || !isToolAllowedForRole(detected.toolName, role)) {
    return {
      engine: 'LOCAL_FALLBACK',
      status: 'FORBIDDEN_INTENT',
      toolName: detected.toolName,
      args: {},
      message:
        role === ROLES.VISITOR
          ? 'Cette action nécessite d’être connecté avec un compte autorisé.'
          : 'Accès refusé : votre rôle ne permet pas d’exécuter cette action.',
    };
  }

  return {
    engine: 'LOCAL_FALLBACK',
    status: 'MATCHED',
    toolName: detected.toolName,
    args: detected.args,
    message: null,
  };
}

module.exports = {
  extractCommonSlots,
  parsePromptLocally,
};
