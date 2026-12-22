# AutoDrive — Gestion d'une agence de location de voitures

Application web de gestion pour une agence unique de location de voitures (catalogue, réservations anti-surbooking, suivi des départs/retours, maintenances, contrat PDF et tableau de bord).

Projet réalisé dans le cadre du module **Projet Informatique Agile** — Filière Génie Informatique (4ème année / GINF2), **ENSA Tanger**.  
**Encadrant :** Pr. Badir

## Équipe et responsabilités

| Membre | Responsabilité |
| --- | --- |
| ELHOUTI Mohamed Amine | Coordination (Chef d'équipe) |
| ELJARID Hiba | Analyse |
| LAMRANI Youssef | Conception |
| EL GHAZOUANI Mohamed Reda | Développement |
| BASSKAR Khadija | Qualité / documentation |

## Stack technique

- **Frontend :** Vue.js 3, Vue Router, Pinia, Axios
- **Backend :** Node.js, Express.js
- **Base de données & ORM :** PostgreSQL 16, Prisma

## Structure du dépôt

- `docs/` : cahier des charges, contrat d'API REST, conception BDD/MLD, maquette fonctionnelle, wireframes, diagrammes UML (`docs/uml/`), routes frontend et plan de tests (`docs/tests/`).
- `backend/` : API REST Express.js (`/api/v1`) et schéma Prisma (`backend/prisma/schema.prisma`).
- `frontend/` : application cliente Vue.js 3.
- `docker-compose.yml` : conteneur PostgreSQL 16 prêt à l'emploi pour le développement local.

## Installation et lancement en local

### Prérequis

- Node.js (v20.19+ ou 22 LTS) et npm
- Git
- Docker Desktop *(ou une instance PostgreSQL locale)*

### 1. Base de données (PostgreSQL)

```bash
docker compose up -d
```

### 2. Backend (Express + Prisma)

```bash
cd backend
cp .env.example .env
npm install
npx prisma migrate deploy
npm run seed
npm run dev
```

*(Sous Windows PowerShell : `copy .env.example .env`)*  
L'API démarre sur `http://localhost:3000` (préfixe `/api/v1`).

### 3. Frontend (Vue.js 3)

Dans un second terminal, depuis la racine du projet :

```bash
cd frontend
npm install
npm run dev
```

L'application est accessible sur `http://localhost:5173`.

### Comptes de test (`seed.js`)

Le script `npm run seed` crée 1 Administrateur, 1 Agent d'agence et 2 Clients (adresses définies dans `backend/prisma/seed.js`, mot de passe commun : `Password123!`).

## Fonctionnalités livrées — Sprint 1

- Conception complète (cahier des charges, contrat API REST, MLD/Prisma, diagrammes UML, wireframes et cartographie des routes).
- Initialisation du projet (`main` / `dev`), environnement Docker PostgreSQL, migrations Prisma et jeu de données initial.
- Authentification JWT (`POST /api/v1/auth/register`, `POST /api/v1/auth/login`), contrôle d'accès par rôle (RBAC Express + Vue Router), gestion du profil (`/profile`) et gestion des comptes utilisateurs côté Administrateur (`/admin/users`).
- Recette fonctionnelle documentée dans `docs/tests-sprint1.md`.
