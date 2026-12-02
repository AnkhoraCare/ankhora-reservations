# Ankhora Réservations

Système de réservation d'Ankhora (Lac-Brome) : les clients choisissent leur date à partir de leur numéro de commande Shopify, l'équipe gère la journée.

## Ce que fait la première version

- **Réserver ma journée** (`/reserver`) : numéro de commande (AK…) + courriel → choix de la date pour chaque parcours acheté.
- **12 places par jour** (modifiable). Le soin seul ne compte pas dans les places.
- **Espaces de nuit** (La Connectée, L'Expansive, La Vibrante, modifiables) pour Immersion et VIP ; départ le lendemain à 11h.
- **Tableau de gestion** (`/equipe`) : la journée, les 3 prochaines semaines, l'encadrement requis (1–6 : 1 accueil ; 7–12 : 2 accueil ; 13–20 : 2 accueil + 1 plancher), les départs du matin.
- **Réservation manuelle** par l'équipe, avec possibilité de passer outre une journée complète ou fermée.
- **Réglages** (`/equipe/reglages`) : places, jours ouverts, espaces, encadrement, règles des parcours.

## Hébergement (Render)

Le fichier `render.yaml` crée le service : instance Starter + disque de 1 Go pour la base SQLite (`/var/data`). Aucune dépendance externe : Node 22 seulement.

Variables à entrer dans Render :

| Variable | Valeur |
|---|---|
| `STAFF_PASSWORD` | mot de passe de l'espace équipe |
| `SHOPIFY_CLIENT_ID` | identifiant de l'app « Ankhora Réservations » (Dev Dashboard Shopify) |
| `SHOPIFY_CLIENT_SECRET` | secret de cette app (lecture des commandes, `read_orders`) |

## Développement

```
npm test      # tests
npm start     # http://localhost:3000
```
