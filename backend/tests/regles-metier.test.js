const test = require('node:test');
const assert = require('node:assert/strict');

const {
  isValidDateString,
  parseUtcDate,
  formatDateOnly,
  diffDaysUtc,
  getTodayUtcString,
} = require('../src/utils/dateUtils');
const { signToken, verifyToken } = require('../src/utils/jwt');
const { sanitizeUser } = require('../src/utils/sanitizeUser');
const { ApiError } = require('../src/utils/apiError');
const {
  roundAmount,
  validateAndParseOptionIds,
  computePricingBreakdown,
  serializeReservation,
} = require('../src/controllers/reservation.controller');

// ---------------------------------------------------------------------------
// Sprint 1 — Utilitaires Auth & Erreurs
// ---------------------------------------------------------------------------

test('JWT : signToken et verifyToken conservent userId et role', () => {
  const token = signToken({ userId: 42, role: 'CLIENT' });
  const payload = verifyToken(token);

  assert.equal(payload.userId, 42);
  assert.equal(payload.role, 'CLIENT');
});

test('sanitizeUser : retire passwordHash et conserve les champs publics', () => {
  const safe = sanitizeUser({
    id: 1,
    email: 'client@autodrive.ma',
    role: 'CLIENT',
    passwordHash: '$2b$10$secret',
  });

  assert.equal(safe.id, 1);
  assert.equal(safe.email, 'client@autodrive.ma');
  assert.equal('passwordHash' in safe, false);
  assert.equal(sanitizeUser(null), null);
});

test('ApiError : initialise statusCode, code, message et details', () => {
  const err = new ApiError(409, 'OVERBOOKING_CONFLICT', 'Créneau déjà réservé', [
    { field: 'startDate', message: 'Chevauchement détecté' },
  ]);

  assert.ok(err instanceof Error);
  assert.equal(err.statusCode, 409);
  assert.equal(err.code, 'OVERBOOKING_CONFLICT');
  assert.equal(err.details.length, 1);
});

// ---------------------------------------------------------------------------
// Sprint 2 — Utilitaires de dates & RG-02
// ---------------------------------------------------------------------------

test('dateUtils : valide les dates YYYY-MM-DD et rejette les dates invalides', () => {
  assert.equal(isValidDateString('2026-12-28'), true);
  assert.equal(isValidDateString('2024-02-29'), true); // année bissextile
  assert.equal(isValidDateString('2026-02-29'), false); // non bissextile
  assert.equal(isValidDateString('2026-13-01'), false);
  assert.equal(isValidDateString('28/12/2026'), false);
  assert.equal(isValidDateString(null), false);
});

test('dateUtils : parseUtcDate, formatDateOnly et diffDaysUtc sans décalage UTC (RG-02)', () => {
  const start = parseUtcDate('2026-06-10');
  const end = parseUtcDate('2026-06-13');

  assert.equal(formatDateOnly(start), '2026-06-10');
  assert.equal(diffDaysUtc(start, end), 3);
  assert.equal(diffDaysUtc(start, start), 0);
  assert.equal(parseUtcDate('invalid'), null);
  assert.match(getTodayUtcString(), /^\d{4}-\d{2}-\d{2}$/);
});

// ---------------------------------------------------------------------------
// Sprint 2 — Simulateur de tarif & Devis (RG-03)
// ---------------------------------------------------------------------------

test('RG-03 : computePricingBreakdown calcule véhicule + options PER_DAY et FIXED', () => {
  const breakdown = computePricingBreakdown(350, 3, [
    { id: 1, name: 'GPS', pricingType: 'PER_DAY', price: '30.00' },
    { id: 2, name: 'Siège bébé', pricingType: 'FIXED', price: '60.00' },
  ]);

  assert.equal(breakdown.baseVehiclePrice, 1050);
  assert.equal(breakdown.optionsTotal, 150);
  assert.equal(breakdown.totalPrice, 1200);
  assert.equal(breakdown.options[0].subtotal, 90);
  assert.equal(breakdown.options[1].subtotal, 60);
});

test('RG-03 : computePricingBreakdown sans options et arrondi à 2 décimales', () => {
  const breakdown = computePricingBreakdown(199.995, 2, []);

  assert.equal(breakdown.baseVehiclePrice, 399.99);
  assert.equal(breakdown.optionsTotal, 0);
  assert.equal(breakdown.totalPrice, 399.99);
  assert.equal(roundAmount(12.345), 12.35);
});

test('validateAndParseOptionIds : déduplique les IDs valides et signale les erreurs', () => {
  const detailsOk = [];
  const parsed = validateAndParseOptionIds([1, '2', 1], detailsOk);
  assert.deepEqual(parsed, [1, 2]);
  assert.equal(detailsOk.length, 0);

  const detailsErr = [];
  validateAndParseOptionIds([-5], detailsErr);
  assert.equal(detailsErr.length, 1);
  assert.equal(detailsErr[0].field, 'optionIds');

  const detailsNotArray = [];
  validateAndParseOptionIds('1,2', detailsNotArray);
  assert.equal(detailsNotArray.length, 1);
});

test('serializeReservation : formate les dates et convertit les montants en nombres', () => {
  const serialized = serializeReservation({
    id: 7,
    reference: 'RES-2026-0001',
    status: 'EN_ATTENTE',
    startDate: new Date('2026-07-01T00:00:00.000Z'),
    endDate: new Date('2026-07-04T00:00:00.000Z'),
    actualReturnDate: null,
    dailyPriceSnapshot: '300.00',
    optionsTotal: '90.00',
    basePrice: '900.00',
    penaltyAmount: '0.00',
    totalPrice: '990.00',
    amountPaid: '0.00',
    user: { id: 3, email: 'c@test.ma', passwordHash: 'hidden' },
    options: [
      {
        id: 1,
        optionId: 2,
        option: { name: 'GPS' },
        unitPriceSnapshot: '30.00',
        pricingTypeSnapshot: 'PER_DAY',
        subtotal: '90.00',
      },
    ],
  });

  assert.equal(serialized.startDate, '2026-07-01');
  assert.equal(serialized.endDate, '2026-07-04');
  assert.equal(serialized.totalPrice, 990);
  assert.equal('passwordHash' in serialized.user, false);
  assert.equal(serialized.options[0].name, 'GPS');
  assert.equal(serialized.options[0].subtotal, 90);
});
