const ROLES = Object.freeze({
  VISITOR: 'VISITOR',
  CLIENT: 'CLIENT',
  AGENT: 'AGENT',
  ADMIN: 'ADMIN',
});

const VALID_ROLES = Object.values(ROLES);

const TOOL_DEFINITIONS = Object.freeze([
  // ==========================================
  // VISITOR / PUBLIC & ALL ROLES (READ)
  // ==========================================
  {
    name: 'search_vehicles',
    mode: 'READ',
    allowedRoles: [ROLES.VISITOR, ROLES.CLIENT, ROLES.AGENT, ROLES.ADMIN],
    description:
      'Rechercher des véhicules disponibles dans le catalogue avec filtres optionnels (catégorie, carburant, transmission, prix max, dates de disponibilité, recherche texte).',
    parameters: {
      type: 'OBJECT',
      properties: {
        search: {
          type: 'STRING',
          description: 'Marque, modèle ou mot-clé véhicule (ex: Dacia Duster, Clio).',
        },
        category: {
          type: 'STRING',
          enum: ['CITADINE', 'BERLINE', 'SUV', 'UTILITAIRE', 'LUXE'],
          description: 'Catégorie du véhicule.',
        },
        fuelType: {
          type: 'STRING',
          enum: ['ESSENCE', 'DIESEL', 'HYBRIDE', 'ELECTRIQUE'],
          description: 'Type de carburant.',
        },
        transmission: {
          type: 'STRING',
          enum: ['MANUELLE', 'AUTOMATIQUE'],
          description: 'Boîte de vitesses.',
        },
        maxPrice: {
          type: 'NUMBER',
          description: 'Tarif journalier maximum en MAD.',
        },
        startDate: {
          type: 'STRING',
          description: 'Date de début souhaitée au format YYYY-MM-DD.',
        },
        endDate: {
          type: 'STRING',
          description: 'Date de fin souhaitée au format YYYY-MM-DD.',
        },
      },
    },
  },
  {
    name: 'get_vehicle_availability',
    mode: 'READ',
    allowedRoles: [ROLES.VISITOR, ROLES.CLIENT, ROLES.AGENT, ROLES.ADMIN],
    description:
      'Consulter les créneaux indisponibles (réservations actives et maintenances) d’un véhicule donné.',
    parameters: {
      type: 'OBJECT',
      properties: {
        vehicleId: { type: 'INTEGER', description: 'Identifiant numérique du véhicule.' },
        plateNumber: { type: 'STRING', description: 'Numéro d’immatriculation du véhicule.' },
        vehicleQuery: { type: 'STRING', description: 'Marque et/ou modèle du véhicule.' },
      },
    },
  },
  {
    name: 'list_options',
    mode: 'READ',
    allowedRoles: [ROLES.VISITOR, ROLES.CLIENT, ROLES.AGENT, ROLES.ADMIN],
    description:
      'Lister les options de location actives (ex: GPS, Siège bébé, Conducteur supplémentaire) et leurs tarifs.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'simulate_quote',
    mode: 'READ',
    allowedRoles: [ROLES.VISITOR, ROLES.CLIENT, ROLES.AGENT, ROLES.ADMIN],
    description:
      'Simuler un devis détaillé (RG-02, RG-03) pour un véhicule sur une période donnée avec des options éventuelles.',
    parameters: {
      type: 'OBJECT',
      properties: {
        vehicleId: { type: 'INTEGER', description: 'Identifiant numérique du véhicule.' },
        plateNumber: { type: 'STRING', description: 'Immatriculation du véhicule.' },
        vehicleQuery: { type: 'STRING', description: 'Marque et/ou modèle du véhicule.' },
        startDate: { type: 'STRING', description: 'Date de début au format YYYY-MM-DD.' },
        endDate: { type: 'STRING', description: 'Date de fin au format YYYY-MM-DD.' },
        optionNames: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Noms des options demandées (ex: ["GPS", "Siège bébé"]).',
        },
        optionIds: {
          type: 'ARRAY',
          items: { type: 'INTEGER' },
          description: 'Identifiants numériques des options demandées.',
        },
      },
      required: ['startDate', 'endDate'],
    },
  },

  // ==========================================
  // CLIENT
  // ==========================================
  {
    name: 'list_my_reservations',
    mode: 'READ',
    allowedRoles: [ROLES.CLIENT],
    description:
      'Lister les réservations du client connecté avec filtre optionnel sur le statut.',
    parameters: {
      type: 'OBJECT',
      properties: {
        status: {
          type: 'STRING',
          enum: ['EN_ATTENTE', 'CONFIRMEE', 'REFUSEE', 'ANNULEE', 'EN_COURS', 'TERMINEE'],
          description: 'Filtrer par statut de réservation.',
        },
      },
    },
  },
  {
    name: 'create_reservation',
    mode: 'WRITE',
    allowedRoles: [ROLES.CLIENT],
    description:
      'Préparer et créer une réservation pour le client connecté (soumis à confirmation humaine, vérifie RG-01, RG-02, RG-03).',
    parameters: {
      type: 'OBJECT',
      properties: {
        vehicleId: { type: 'INTEGER', description: 'Identifiant numérique du véhicule.' },
        plateNumber: { type: 'STRING', description: 'Immatriculation du véhicule.' },
        vehicleQuery: { type: 'STRING', description: 'Marque et/ou modèle du véhicule.' },
        startDate: { type: 'STRING', description: 'Date de début YYYY-MM-DD.' },
        endDate: { type: 'STRING', description: 'Date de fin YYYY-MM-DD.' },
        optionNames: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Noms des options souhaitées.',
        },
        optionIds: {
          type: 'ARRAY',
          items: { type: 'INTEGER' },
          description: 'Identifiants des options souhaitées.',
        },
      },
      required: ['startDate', 'endDate'],
    },
  },
  {
    name: 'cancel_reservation',
    mode: 'WRITE',
    allowedRoles: [ROLES.CLIENT, ROLES.AGENT, ROLES.ADMIN],
    description:
      'Annuler une réservation (soumis à confirmation humaine, applique RG-04 et RG-06).',
    parameters: {
      type: 'OBJECT',
      properties: {
        reservationId: { type: 'INTEGER', description: 'Identifiant numérique de la réservation.' },
        reference: { type: 'STRING', description: 'Référence de réservation (ex: RES-2026-0001).' },
        latest: {
          type: 'BOOLEAN',
          description: 'True si le client désigne sa dernière réservation sans donner de référence.',
        },
        cancellationReason: {
          type: 'STRING',
          description: 'Motif optionnel de l’annulation.',
        },
      },
    },
  },
  {
    name: 'get_reservation_pdf_link',
    mode: 'READ',
    allowedRoles: [ROLES.CLIENT, ROLES.AGENT, ROLES.ADMIN],
    description:
      'Récupérer les informations de téléchargement du contrat / facture PDF d’une réservation.',
    parameters: {
      type: 'OBJECT',
      properties: {
        reservationId: { type: 'INTEGER', description: 'Identifiant numérique de la réservation.' },
        reference: { type: 'STRING', description: 'Référence de réservation (ex: RES-2026-0001).' },
        latest: {
          type: 'BOOLEAN',
          description: 'True pour cibler la dernière réservation du client.',
        },
      },
    },
  },

  // ==========================================
  // AGENT & ADMIN
  // ==========================================
  {
    name: 'list_reservations',
    mode: 'READ',
    allowedRoles: [ROLES.AGENT, ROLES.ADMIN],
    description:
      'Lister les réservations de l’agence avec filtres optionnels (statut, véhicule, client).',
    parameters: {
      type: 'OBJECT',
      properties: {
        status: {
          type: 'STRING',
          enum: ['EN_ATTENTE', 'CONFIRMEE', 'REFUSEE', 'ANNULEE', 'EN_COURS', 'TERMINEE'],
          description: 'Statut de réservation à filtrer.',
        },
        vehicleId: { type: 'INTEGER', description: 'Filtrer par identifiant de véhicule.' },
        search: { type: 'STRING', description: 'Référence, client ou véhicule.' },
      },
    },
  },
  {
    name: 'validate_reservation',
    mode: 'WRITE',
    allowedRoles: [ROLES.AGENT, ROLES.ADMIN],
    description:
      'Valider (CONFIRMEE) ou refuser (REFUSEE) une réservation EN_ATTENTE (soumis à confirmation humaine, RG-06).',
    parameters: {
      type: 'OBJECT',
      properties: {
        reservationId: { type: 'INTEGER', description: 'Identifiant numérique de la réservation.' },
        reference: { type: 'STRING', description: 'Référence RES-YYYY-XXXX.' },
        decision: {
          type: 'STRING',
          enum: ['CONFIRMEE', 'REFUSEE'],
          description: 'Décision à appliquer : CONFIRMEE ou REFUSEE.',
        },
        refusalReason: {
          type: 'STRING',
          description: 'Motif obligatoire en cas de refus.',
        },
      },
      required: ['decision'],
    },
  },
  {
    name: 'checkout_reservation',
    mode: 'WRITE',
    allowedRoles: [ROLES.AGENT, ROLES.ADMIN],
    description:
      'Enregistrer le départ d’un véhicule (check-out) pour une réservation CONFIRMEE (soumis à confirmation humaine, RG-06, RG-07).',
    parameters: {
      type: 'OBJECT',
      properties: {
        reservationId: { type: 'INTEGER', description: 'Identifiant de la réservation.' },
        reference: { type: 'STRING', description: 'Référence RES-YYYY-XXXX.' },
        startMileage: { type: 'INTEGER', description: 'Kilométrage relevé au départ.' },
        checkOutNotes: { type: 'STRING', description: 'Observations d’état des lieux départ.' },
      },
    },
  },
  {
    name: 'checkin_reservation',
    mode: 'WRITE',
    allowedRoles: [ROLES.AGENT, ROLES.ADMIN],
    description:
      'Enregistrer le retour d’un véhicule (check-in) pour une réservation EN_COURS avec calcul automatique des pénalités de retard (RG-05, RG-06, RG-07).',
    parameters: {
      type: 'OBJECT',
      properties: {
        reservationId: { type: 'INTEGER', description: 'Identifiant de la réservation.' },
        reference: { type: 'STRING', description: 'Référence RES-YYYY-XXXX.' },
        endMileage: { type: 'INTEGER', description: 'Kilométrage relevé au retour.' },
        actualReturnDate: {
          type: 'STRING',
          description: 'Date effective de retour au format YYYY-MM-DD (défaut aujourd’hui).',
        },
        checkInNotes: { type: 'STRING', description: 'Observations d’état des lieux retour.' },
      },
    },
  },
  {
    name: 'record_payment',
    mode: 'WRITE',
    allowedRoles: [ROLES.AGENT, ROLES.ADMIN],
    description:
      'Enregistrer ou mettre à jour le paiement sur place d’une réservation (soumis à confirmation humaine).',
    parameters: {
      type: 'OBJECT',
      properties: {
        reservationId: { type: 'INTEGER', description: 'Identifiant de la réservation.' },
        reference: { type: 'STRING', description: 'Référence RES-YYYY-XXXX.' },
        amountPaid: { type: 'NUMBER', description: 'Montant total payé en MAD.' },
        paymentStatus: {
          type: 'STRING',
          enum: ['NON_PAYE', 'PARTIELLEMENT_PAYE', 'PAYE'],
          description: 'Statut de paiement cible.',
        },
      },
    },
  },
  {
    name: 'list_maintenances',
    mode: 'READ',
    allowedRoles: [ROLES.AGENT, ROLES.ADMIN],
    description:
      'Lister les maintenances (signalées, planifiées, en cours, terminées) avec filtres optionnels.',
    parameters: {
      type: 'OBJECT',
      properties: {
        status: {
          type: 'STRING',
          enum: ['SIGNALEE', 'PLANIFIEE', 'EN_COURS', 'TERMINEE', 'ANNULEE'],
          description: 'Filtrer par statut de maintenance.',
        },
        vehicleId: { type: 'INTEGER', description: 'Filtrer par véhicule.' },
        vehicleQuery: { type: 'STRING', description: 'Marque/modèle du véhicule.' },
        upcomingOnly: { type: 'BOOLEAN', description: 'Uniquement les maintenances en cours ou à venir.' },
      },
    },
  },
  {
    name: 'report_maintenance',
    mode: 'WRITE',
    allowedRoles: [ROLES.AGENT, ROLES.ADMIN],
    description:
      'Signaler (Agent) ou planifier (Admin) une maintenance sur un véhicule (soumis à confirmation humaine).',
    parameters: {
      type: 'OBJECT',
      properties: {
        vehicleId: { type: 'INTEGER', description: 'Identifiant du véhicule.' },
        plateNumber: { type: 'STRING', description: 'Immatriculation du véhicule.' },
        vehicleQuery: { type: 'STRING', description: 'Marque/modèle du véhicule.' },
        type: {
          type: 'STRING',
          enum: [
            'VIDANGE',
            'REVISION',
            'REPARATION',
            'CONTROLE_TECHNIQUE',
            'PNEUS',
            'CARROSSERIE',
            'AUTRE',
          ],
          description: 'Type d’intervention.',
        },
        description: { type: 'STRING', description: 'Description du problème ou de l’intervention.' },
        startDate: { type: 'STRING', description: 'Date de début YYYY-MM-DD (optionnelle si signalement).' },
        endDate: { type: 'STRING', description: 'Date de fin YYYY-MM-DD (optionnelle si signalement).' },
        cost: { type: 'NUMBER', description: 'Coût estimé en MAD (Admin).' },
      },
      required: ['description'],
    },
  },

  // ==========================================
  // ADMIN ONLY
  // ==========================================
  {
    name: 'get_dashboard_kpis',
    mode: 'READ',
    allowedRoles: [ROLES.ADMIN],
    description:
      'Consulter les indicateurs clés (KPIs) du tableau de bord administrateur sur une période donnée.',
    parameters: {
      type: 'OBJECT',
      properties: {
        from: { type: 'STRING', description: 'Date de début de période YYYY-MM-DD.' },
        to: { type: 'STRING', description: 'Date de fin de période YYYY-MM-DD.' },
      },
    },
  },
  {
    name: 'archive_vehicle',
    mode: 'WRITE',
    allowedRoles: [ROLES.ADMIN],
    description:
      'Archiver un véhicule du parc (soumis à confirmation humaine, bloqué si réservation active).',
    parameters: {
      type: 'OBJECT',
      properties: {
        vehicleId: { type: 'INTEGER', description: 'Identifiant du véhicule.' },
        plateNumber: { type: 'STRING', description: 'Immatriculation du véhicule.' },
        vehicleQuery: { type: 'STRING', description: 'Marque/modèle du véhicule.' },
      },
    },
  },
]);

const TOOL_MAP = new Map(TOOL_DEFINITIONS.map((tool) => [tool.name, tool]));

function normalizeRole(userOrRole) {
  if (typeof userOrRole === 'string' && VALID_ROLES.includes(userOrRole)) {
    return userOrRole;
  }
  if (userOrRole && typeof userOrRole === 'object' && VALID_ROLES.includes(userOrRole.role)) {
    return userOrRole.role;
  }
  return ROLES.VISITOR;
}

function getToolByName(name) {
  if (!name || typeof name !== 'string') return null;
  return TOOL_MAP.get(name) || null;
}

function getToolsForRole(userOrRole) {
  const role = normalizeRole(userOrRole);
  return TOOL_DEFINITIONS.filter((tool) => tool.allowedRoles.includes(role));
}

function isToolAllowedForRole(toolName, userOrRole) {
  const tool = getToolByName(toolName);
  if (!tool) return false;
  const role = normalizeRole(userOrRole);
  return tool.allowedRoles.includes(role);
}

function toGeminiFunctionDeclarations(userOrRole) {
  return getToolsForRole(userOrRole).map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  }));
}

module.exports = {
  ROLES,
  TOOL_DEFINITIONS,
  normalizeRole,
  getToolByName,
  getToolsForRole,
  isToolAllowedForRole,
  toGeminiFunctionDeclarations,
};
