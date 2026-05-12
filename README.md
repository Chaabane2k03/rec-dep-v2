# Sidi Ali - Digitalisation Recettes / Depenses

Application web pour saisir et suivre les recettes et depenses d'un restaurant, avec:

- CRUD complet (recettes + depenses)
- Distinction depenses **avec facture** / **sans facture**
- Distinction depenses **standard** / **exceptionelle**
- Filtres **jour / semaine / mois / plage personnalisee**
- Rapport PDF chronologique sur la periode choisie
- Montants en **TND**
- Colonnes `createdAt` et `updatedAt` en base

## Stack

- **Frontend**: React + Vite
- **Backend**: Node.js + Express + Prisma
- **Database**: PostgreSQL
- **Infra**: Docker / Docker Compose

## Lancement avec Docker

```bash
docker compose up --build
```

Acces:

- Frontend: http://localhost:5173
- API: http://localhost:4000/api
- PostgreSQL: localhost:5432

## API principale

- `GET /api/entries` (filtres: `period`, `date`, `startDate`, `endDate`, `type`, `invoice`, `expenseCategory`)
- `GET /api/summary`
- `POST/PUT/DELETE /api/incomes`
- `POST/PUT/DELETE /api/expenses`
- `GET /api/reports/pdf?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD`

## Notes

- Le rapport PDF est trie chronologiquement.
- Pour les depenses, les champs `hasInvoice` et `category` (`STANDARD` / `EXCEPTIONAL`) sont obligatoires.
