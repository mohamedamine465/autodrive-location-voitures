const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function utcDateOffset(daysOffset) {
  const now = new Date();
  const baseUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return new Date(baseUtc + daysOffset * MS_PER_DAY);
}

async function main() {
  const passwordHash = await bcrypt.hash('Password123!', 10);

  // 1. Comptes utilisateurs de démonstration (Admin, Agent, 2 Clients)
  const usersData = [
    {
      email: 'admin@autodrive.ma',
      firstName: 'Nadia',
      lastName: 'Chraibi',
      phone: '+212661001122',
      driverLicenseNumber: null,
      role: 'ADMIN',
      isActive: true,
    },
    {
      email: 'agent@autodrive.ma',
      firstName: 'Karim',
      lastName: 'Benali',
      phone: '+212662334455',
      driverLicenseNumber: null,
      role: 'AGENT',
      isActive: true,
    },
    {
      email: 'youssef.alami@email.ma',
      firstName: 'Youssef',
      lastName: 'Alami',
      phone: '+212663778899',
      driverLicenseNumber: 'AB-849201',
      role: 'CLIENT',
      isActive: true,
    },
    {
      email: 'salma.berrada@email.ma',
      firstName: 'Salma',
      lastName: 'Berrada',
      phone: '+212664123456',
      driverLicenseNumber: 'CD-552109',
      role: 'CLIENT',
      isActive: true,
    },
  ];

  const usersByEmail = {};
  for (const u of usersData) {
    usersByEmail[u.email] = await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: { ...u, passwordHash },
    });
  }

  // 2. Options de location
  const optionsData = [
    {
      name: 'GPS Navigation',
      description: 'Système de navigation GPS embarqué',
      price: 30,
      pricingType: 'PER_DAY',
      isActive: true,
    },
    {
      name: 'Siège bébé',
      description: 'Siège enfant homologué',
      price: 60,
      pricingType: 'FIXED',
      isActive: true,
    },
    {
      name: 'Conducteur additionnel',
      description: 'Ajout d’un second conducteur au contrat',
      price: 100,
      pricingType: 'FIXED',
      isActive: true,
    },
    {
      name: 'Assurance confort+',
      description: 'Réduction de franchise et assistance étendue',
      price: 80,
      pricingType: 'PER_DAY',
      isActive: true,
    },
  ];

  const optionsByName = {};
  for (const opt of optionsData) {
    optionsByName[opt.name] = await prisma.option.upsert({
      where: { name: opt.name },
      update: {},
      create: opt,
    });
  }

  // 3. 6 véhicules de démonstration avec photos réelles
  const vehiclesData = [
    {
      brand: 'Dacia',
      model: 'Sandero',
      year: 2024,
      plateNumber: '24150-A-40',
      category: 'CITADINE',
      fuelType: 'ESSENCE',
      transmission: 'MANUELLE',
      seats: 5,
      dailyPrice: 250,
      mileage: 18400,
      status: 'DISPONIBLE',
      imageUrl: '/images/vehicles/dacia-sandero.webp',
      description:
        'Citadine économique et maniable, climatisée avec connectivité Bluetooth, idéale pour les trajets urbains.',
    },
    {
      brand: 'Dacia',
      model: 'Duster',
      year: 2024,
      plateNumber: '12458-A-40',
      category: 'SUV',
      fuelType: 'DIESEL',
      transmission: 'MANUELLE',
      seats: 5,
      dailyPrice: 420,
      mileage: 24500,
      status: 'DISPONIBLE',
      imageUrl: '/images/vehicles/dacia-duster.png',
      description:
        'SUV robuste et spacieux à faible consommation diesel, adapté aux escapades familiales et longs parcours.',
    },
    {
      brand: 'Renault',
      model: 'Clio 5',
      year: 2025,
      plateNumber: '33109-B-40',
      category: 'CITADINE',
      fuelType: 'DIESEL',
      transmission: 'MANUELLE',
      seats: 5,
      dailyPrice: 290,
      mileage: 11200,
      status: 'DISPONIBLE',
      imageUrl: '/images/vehicles/renault-clio-5.jpg',
      description:
        'Citadine polyvalente dotée d’un écran tactile multimédia, radar de recul et régulateur de vitesse.',
    },
    {
      brand: 'Peugeot',
      model: '2008',
      year: 2025,
      plateNumber: '58210-A-40',
      category: 'SUV',
      fuelType: 'HYBRIDE',
      transmission: 'AUTOMATIQUE',
      seats: 5,
      dailyPrice: 560,
      mileage: 9600,
      status: 'DISPONIBLE',
      imageUrl: '/images/vehicles/peugeot-2008.png',
      description:
        'SUV compact hybride avec boîte automatique souple, cockpit digital i-Cockpit et aides à la conduite.',
    },
    {
      brand: 'Volkswagen',
      model: 'Passat',
      year: 2024,
      plateNumber: '61042-D-40',
      category: 'BERLINE',
      fuelType: 'DIESEL',
      transmission: 'AUTOMATIQUE',
      seats: 5,
      dailyPrice: 680,
      mileage: 21900,
      status: 'LOUE',
      imageUrl: '/images/vehicles/vw-passat.webp',
      description:
        'Berline routière confortable à boîte DSG, grand coffre et insonorisation soignée pour déplacements professionnels.',
    },
    {
      brand: 'Mercedes',
      model: 'Classe C',
      year: 2025,
      plateNumber: '90015-A-40',
      category: 'LUXE',
      fuelType: 'HYBRIDE',
      transmission: 'AUTOMATIQUE',
      seats: 5,
      dailyPrice: 1150,
      mileage: 7800,
      status: 'DISPONIBLE',
      imageUrl: '/images/vehicles/mercedes-classe-c.jpg',
      description:
        'Berline de prestige aux finitions cuir, boîte automatique 9G-TRONIC, toit ouvrant et confort haut de gamme.',
    },
  ];

  const vehiclesByPlate = {};
  for (const v of vehiclesData) {
    vehiclesByPlate[v.plateNumber] = await prisma.vehicle.upsert({
      where: { plateNumber: v.plateNumber },
      update: { imageUrl: v.imageUrl },
      create: v,
    });
  }

  // 4. Réservations variées pour démonstration Sprint 3 (sans maintenances)
  const agent = usersByEmail['agent@autodrive.ma'];
  const clientYoussef = usersByEmail['youssef.alami@email.ma'];
  const clientSalma = usersByEmail['salma.berrada@email.ma'];

  const gps = optionsByName['GPS Navigation'];
  const babySeat = optionsByName['Siège bébé'];
  const extraDriver = optionsByName['Conducteur additionnel'];

  const demoReservations = [
    {
      reference: 'RES-2026-0001',
      userId: clientYoussef.id,
      vehicleId: vehiclesByPlate['24150-A-40'].id, // Dacia Sandero (250 MAD/j)
      startDate: utcDateOffset(-7),
      endDate: utcDateOffset(-4),
      actualReturnDate: utcDateOffset(-4),
      status: 'TERMINEE',
      dailyPriceSnapshot: 250,
      daysCount: 3,
      optionsTotal: 90,
      basePrice: 840,
      lateDays: 0,
      penaltyAmount: 0,
      totalPrice: 840,
      paymentStatus: 'PAYE',
      amountPaid: 840,
      validatedById: agent.id,
      validatedAt: utcDateOffset(-8),
      checkedOutAt: utcDateOffset(-7),
      checkedOutById: agent.id,
      startMileage: 18100,
      checkOutNotes: 'Véhicule propre, plein d’essence effectué.',
      checkedInAt: utcDateOffset(-4),
      checkedInById: agent.id,
      endMileage: 18400,
      checkInNotes: 'Retour conforme sans dommage.',
      options: [
        {
          optionId: gps.id,
          unitPriceSnapshot: 30,
          pricingTypeSnapshot: 'PER_DAY',
          subtotal: 90,
        },
      ],
    },
    {
      reference: 'RES-2026-0002',
      userId: clientSalma.id,
      vehicleId: vehiclesByPlate['61042-D-40'].id, // VW Passat (680 MAD/j)
      startDate: utcDateOffset(-1),
      endDate: utcDateOffset(3),
      actualReturnDate: null,
      status: 'EN_COURS',
      dailyPriceSnapshot: 680,
      daysCount: 4,
      optionsTotal: 100,
      basePrice: 2820,
      lateDays: 0,
      penaltyAmount: 0,
      totalPrice: 2820,
      paymentStatus: 'PARTIELLEMENT_PAYE',
      amountPaid: 1000,
      validatedById: agent.id,
      validatedAt: utcDateOffset(-2),
      checkedOutAt: utcDateOffset(-1),
      checkedOutById: agent.id,
      startMileage: 21900,
      checkOutNotes: 'Départ validé, acompte encaissé en agence.',
      checkedInAt: null,
      checkedInById: null,
      endMileage: null,
      checkInNotes: null,
      options: [
        {
          optionId: extraDriver.id,
          unitPriceSnapshot: 100,
          pricingTypeSnapshot: 'FIXED',
          subtotal: 100,
        },
      ],
    },
    {
      reference: 'RES-2026-0003',
      userId: clientYoussef.id,
      vehicleId: vehiclesByPlate['58210-A-40'].id, // Peugeot 2008 (560 MAD/j)
      startDate: utcDateOffset(5),
      endDate: utcDateOffset(8),
      actualReturnDate: null,
      status: 'CONFIRMEE',
      dailyPriceSnapshot: 560,
      daysCount: 3,
      optionsTotal: 150,
      basePrice: 1830,
      lateDays: 0,
      penaltyAmount: 0,
      totalPrice: 1830,
      paymentStatus: 'NON_PAYE',
      amountPaid: 0,
      validatedById: agent.id,
      validatedAt: utcDateOffset(0),
      checkedOutAt: null,
      checkedOutById: null,
      startMileage: null,
      checkOutNotes: null,
      checkedInAt: null,
      checkedInById: null,
      endMileage: null,
      checkInNotes: null,
      options: [
        {
          optionId: gps.id,
          unitPriceSnapshot: 30,
          pricingTypeSnapshot: 'PER_DAY',
          subtotal: 90,
        },
        {
          optionId: babySeat.id,
          unitPriceSnapshot: 60,
          pricingTypeSnapshot: 'FIXED',
          subtotal: 60,
        },
      ],
    },
    {
      reference: 'RES-2026-0004',
      userId: clientSalma.id,
      vehicleId: vehiclesByPlate['12458-A-40'].id, // Dacia Duster (420 MAD/j)
      startDate: utcDateOffset(10),
      endDate: utcDateOffset(13),
      actualReturnDate: null,
      status: 'EN_ATTENTE',
      dailyPriceSnapshot: 420,
      daysCount: 3,
      optionsTotal: 0,
      basePrice: 1260,
      lateDays: 0,
      penaltyAmount: 0,
      totalPrice: 1260,
      paymentStatus: 'NON_PAYE',
      amountPaid: 0,
      validatedById: null,
      validatedAt: null,
      checkedOutAt: null,
      checkedOutById: null,
      startMileage: null,
      checkOutNotes: null,
      checkedInAt: null,
      checkedInById: null,
      endMileage: null,
      checkInNotes: null,
      options: [],
    },
  ];

  for (const { options, ...reservationFields } of demoReservations) {
    const reservation = await prisma.reservation.upsert({
      where: { reference: reservationFields.reference },
      update: {},
      create: reservationFields,
    });

    for (const opt of options) {
      await prisma.reservationOption.upsert({
        where: {
          reservationId_optionId: {
            reservationId: reservation.id,
            optionId: opt.optionId,
          },
        },
        update: {},
        create: {
          reservationId: reservation.id,
          ...opt,
        },
      });
    }
  }

  console.log(
    'Seed terminé : 1 Admin, 1 Agent, 2 Clients, 4 options, 6 véhicules et 4 réservations créés.'
  );
}

main()
  .catch((e) => {
    console.error('Erreur seed :', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
