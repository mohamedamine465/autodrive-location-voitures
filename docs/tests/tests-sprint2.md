# Plan de tests fonctionnels et recette — Sprint 2 (Catalogue, Parc & Réservations)

- **Ticket** : S2-08
- **Périmètre testé** : Catalogue public filtrable (`S2-01`), Fiche véhicule & disponibilités (`S2-02`), Gestion du parc Admin (`S2-03`), Options de location (`S2-04`), Simulateur de tarif & devis RG-03 (`S2-05`), Création de réservation anti-surbooking RG-01/RG-02 (`S2-06`), Mes réservations & annulation client RG-04 (`S2-07`).
- **Responsable Qualité** : BASSKAR Khadija
- **Date de recette** : 28/12/2026
- **Environnement** : PostgreSQL 16 (Docker), Backend Express (`/api/v1`), Frontend Vue 3 (`http://localhost:5173`), Tests unitaires Node.js (`node --test`).

## 1. Critères de validation du Sprint 2

- Le catalogue public filtre correctement les véhicules (catégorie, carburant, transmission, prix max, dates de disponibilité) et masque les véhicules `ARCHIVE` pour les visiteurs et clients.
- La fiche véhicule affiche les caractéristiques complètes et les créneaux indisponibles via `GET /api/v1/vehicles/:id/availability`.
- Seul l'`ADMIN` peut ajouter, modifier ou archiver un véhicule (avec blocage si réservation active) ainsi que gérer les options de location (`PER_DAY` / `FIXED`).
- Le simulateur de devis calcule exactement le prix journalier multiplié par le nombre de jours + options `PER_DAY` et `FIXED` (RG-03).
- Toute tentative de double réservation sur des dates qui se chevauchent est bloquée côté serveur (RG-01, `409 OVERBOOKING_CONFLICT`) et les dates passées ou invalides sont rejetées (RG-02).
- Les clients peuvent consulter leurs réservations et annuler uniquement selon la règle des 24 h (RG-04).

## 2. Scénarios de tests fonctionnels

| ID | Scénario | Action / Données de test | Résultat attendu | Code HTTP | Statut |
| --- | --- | --- | --- | --- | --- |
| T2-01 | Catalogue et filtres combinés | Sur `/`, filtrer par catégorie (`SUV`), carburant (`DIESEL`), prix max et dates disponibles | Seuls les véhicules correspondants et disponibles sur la période s'affichent ; véhicules `ARCHIVE` masqués | 200 | OK |
| T2-02 | Fiche véhicule et créneaux bloqués | Ouvrir `/vehicles/:id` sur un véhicule ayant une réservation active | Caractéristiques affichées + liste des créneaux indisponibles via `GET /api/v1/vehicles/:id/availability` | 200 | OK |
| T2-03 | Ajout et modification véhicule (Admin) | Connecté en `ADMIN` sur `/admin/vehicles`, ajouter un véhicule puis modifier son tarif journalier | Véhicule créé, visible immédiatement dans le catalogue ; doublon d'immatriculation refusé (409) | 201 / 200 / 409 | OK |
| T2-04 | Archivage véhicule protégé | Tenter d'archiver un véhicule avec une réservation active à venir, puis un véhicule libre | Refus `422` si réservation active ; passage en `ARCHIVE` (200) si libre | 422 / 200 | OK |
| T2-05 | Gestion des options (Admin) | Depuis l'onglet Options de `/admin/vehicles`, créer une option `FIXED` et désactiver une option | Option active visible dans le simulateur ; option désactivée masquée côté client | 201 / 200 | OK |
| T2-06 | Simulation de devis (RG-03) | Sur `/vehicles/:id`, choisir 3 jours + GPS (`PER_DAY`, 30 MAD) + Siège bébé (`FIXED`, 60 MAD) | Total exact : `(tarif × 3) + (30 × 3) + 60` ; dates invalides rejetées (400) | 200 / 400 | OK |
| T2-07 | Création de réservation (RG-02) | Connecté en `CLIENT`, valider la réservation sur des dates futures valides | Réservation créée en statut `EN_ATTENTE` avec référence `RES-YYYY-XXXX` et snapshots tarifaires | 201 | OK |
| T2-08 | Anti-surbooking (RG-01) | Tenter de réserver le même véhicule sur une période qui chevauche (totalement, partiellement ou sur une borne) | Création bloquée atomiquement avec code `OVERBOOKING_CONFLICT` | 409 | OK |
| T2-09 | Dates passées ou durée < 1 jour (RG-02) | Appeler `POST /api/v1/reservations` avec `startDate < aujourd'hui` ou `endDate <= startDate` | Demande rejetée avec détail sur le champ date | 400 | OK |
| T2-10 | Annulation Client `EN_ATTENTE` (RG-04) | Sur `/reservations`, annuler une réservation encore `EN_ATTENTE` | Passage en `ANNULEE`, créneau immédiatement libéré dans le catalogue | 200 | OK |
| T2-11 | Annulation Client `CONFIRMEE` < 24 h (RG-04) | Tenter d'annuler en tant que `CLIENT` une réservation `CONFIRMEE` dont le départ est à moins de 24 h | Annulation bloquée (`CANCELLATION_WINDOW_EXPIRED`) | 422 | OK |
| T2-12 | Cloisonnement des réservations | Connecté en Client A, tenter d'accéder à `GET /api/v1/reservations/:id` appartenant au Client B | Accès refusé | 403 | OK |

## 3. Tests unitaires automatisés (`backend/tests/regles-metier.test.js`)

Exécutés via `node --test` (et intégrés automatiquement dans la CI GitHub Actions) :

- **Utilitaires Auth & Sécurité (Sprint 1)** : génération/vérification JWT (`signToken`, `verifyToken`), filtrage de `passwordHash` (`sanitizeUser`), format d'erreur (`ApiError`).
- **Utilitaires de dates & RG-02 (`dateUtils.js`)** : validation stricte `YYYY-MM-DD`, années bissextiles, parsing UTC sans décalage horaire, calcul du nombre de jours (`diffDaysUtc`).
- **Simulateur de tarif & devis RG-03 (`reservation.controller.js`)** : calcul `computePricingBreakdown` avec options `PER_DAY` et `FIXED`, arrondi monétaire (`roundAmount`), validation/déduplication des `optionIds`, sérialisation d'une réservation.

## 4. Anomalies et points de vigilance relevés en revue

| Réf | Anomalie / point relevé | Gravité | Correction appliquée | Statut |
| --- | --- | --- | --- | --- |
| A2-01 | Risque de décalage d'un jour sur les dates calendaires selon le fuseau horaire local | Moyenne | Centralisation de la manipulation des dates en UTC strict dans `backend/src/utils/dateUtils.js` (`YYYY-MM-DD`) | Corrigé avant merge |
| A2-02 | Libellé `" indifférent"` avec espace en trop dans le sélecteur de transmission sur `HomeView.vue` | Mineure | Correction cosmétique identifiée pour nettoyage Front | Suivi mineur |

## 5. Conclusion de la recette

- **Résultat global** : 12 / 12 scénarios fonctionnels validés (`OK`) et suite de tests unitaires `node --test` passée sans erreur, aucune anomalie bloquante ouverte.
- **Décision** : Sprint 2 validé pour intégration sur la branche `main`.
