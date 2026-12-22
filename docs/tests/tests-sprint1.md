# Plan de tests fonctionnels et recette — Sprint 1 (Auth & RBAC)

- **Ticket** : S1-09
- **Périmètre testé** : Inscription Client (`S1-05`), Connexion JWT & RBAC (`S1-06`), Profil utilisateur (`S1-07`), Gestion des comptes Admin (`S1-08`).
- **Responsable Qualité** : BASSKAR Khadija
- **Date de recette** : 21/12/2026
- **Environnement** : PostgreSQL 16 (Docker), Backend Express (`/api/v1`), Frontend Vue 3 (`http://localhost:5173`).

## 1. Critères de validation du Sprint 1

- Un visiteur peut créer un compte `CLIENT` avec mot de passe haché (`bcrypt`) et se connecter via JWT.
- Les accès aux routes protégées (API et Vue Router) respectent strictement les rôles (`CLIENT`, `AGENT`, `ADMIN`).
- Un utilisateur connecté peut consulter et modifier son profil ainsi que son mot de passe.
- Seul l'`ADMIN` peut lister les comptes, créer un compte `AGENT`/`ADMIN` et activer/désactiver un compte (sans pouvoir se désactiver lui-même).

## 2. Scénarios de tests fonctionnels

| ID | Scénario | Action / Données de test | Résultat attendu | Code HTTP | Statut |
| --- | --- | --- | --- | --- | --- |
| T1-01 | Inscription Client valide | Remplir `/register` avec un nouvel email, téléphone, n° permis et mot de passe fort | Compte `CLIENT` créé en base, token JWT retourné, redirection vers `/` | 201 | OK |
| T1-02 | Inscription avec email existant | Soumettre `/register` avec un email déjà présent en base | Refus explicite avec message d'erreur clair dans le formulaire | 409 | OK |
| T1-03 | Inscription payload invalide | Soumettre `/register` avec champs manquants ou mot de passe trop court | Validation bloquée avec détails des champs invalides | 400 | OK |
| T1-04 | Connexion valide par rôle | Se connecter successivement avec les comptes `CLIENT`, `AGENT`, `ADMIN` (`Password123!`) | Redirection respective vers `/`, `/agent` et `/admin` ; Navbar adaptée au rôle | 200 | OK |
| T1-05 | Connexion identifiants invalides | Soumettre `/login` avec mauvais mot de passe | Message d'erreur générique, aucun token stocké | 401 | OK |
| T1-06 | Accès route protégée sans token | Ouvrir `/profile`, `/agent`, `/admin` ou appeler `GET /api/v1/auth/me` sans JWT | Redirection automatique vers `/login` (Front) ; rejet API | 401 | OK |
| T1-07 | Contrôle RBAC Client → Agent/Admin | Connecté en `CLIENT`, tenter d'ouvrir `/agent`, `/admin`, `/admin/users` ou `GET /api/v1/users` | Accès refusé (redirection + alerte Front ; rejet API) | 403 | OK |
| T1-08 | Modification du profil | Depuis `/profile`, modifier `firstName`, `phone`, `driverLicenseNumber` | Données mises à jour et conservées après rechargement de la page | 200 | OK |
| T1-09 | Changement de mot de passe | Depuis `/profile`, changer le mot de passe avec ancien mot de passe valide puis invalide | Succès si ancien mot de passe correct (200), rejet si incorrect (400/401) | 200 / 401 | OK |
| T1-10 | Création d'un compte Agent | Connecté en `ADMIN`, créer un compte `AGENT` depuis `/admin/users` | Nouvel utilisateur visible dans le tableau et capable de se connecter sur `/agent` | 201 | OK |
| T1-11 | Désactivation d'un compte | Connecté en `ADMIN`, désactiver un compte puis tenter de se connecter avec ce compte | Compte passé à `isActive: false` ; connexion et appels API rejetés | 200 / 403 | OK |
| T1-12 | Auto-désactivation Admin | Connecté en `ADMIN`, tenter de désactiver son propre compte via `PATCH /api/v1/users/:id` | Opération refusée (`CANNOT_MODIFY_OWN_ACCOUNT`) | 422 | OK |

## 3. Anomalies et points de vigilance relevés en revue

| Réf | Anomalie / point relevé | Gravité | Correction appliquée | Statut |
| --- | --- | --- | --- | --- |
| A1-01 | Dépendances `bcryptjs`, `jsonwebtoken` (Backend) et `axios`, `pinia`, `vue-router` (Frontend) manquantes lors du premier essai d'installation sur un autre poste | Haute | Vérification et ajout complet des dépendances dans `backend/package.json` et `frontend/package.json` | Corrigé avant merge |
| A1-02 | Risque d'accès persistant avec un JWT encore valide si un compte est désactivé par l'Admin | Moyenne | Vérification systématique de `user.isActive` dans le middleware `authenticate` à chaque requête | Corrigé avant merge |

## 4. Conclusion de la recette

- **Résultat global** : 12 / 12 scénarios validés (`OK`), aucune anomalie bloquante ouverte.
- **Décision** : Sprint 1 validé pour intégration sur la branche `main`.
