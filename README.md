# Floci Cognito Demo

Demo locale pour comprendre AWS Cognito avec Floci, Terraform et une petite application web.

Objectif: créer un User Pool, créer un App Client, créer un utilisateur, faire un login, décoder les JWT, puis appeler une API protégée qui vérifie le token via JWKS.

## Exécution de la demo

### Pré-requis

```bash
docker --version
```

### Démarrage rapide

```bash
docker compose up --build
```

Cette commande démarre trois services:

- `floci`: émulateur AWS local exposé sur `localhost:4566`.
- `terraform`: provisionne Cognito dans Floci avec le code du dossier `infra/`.
- `app`: charge sa configuration depuis SSM Parameter Store, puis expose l'application web sur `localhost:3000`.

Ouvrir ensuite:

```text
http://localhost:3000
```

Utilisateur de test:

```text
alice@example.com
Perm1234!
```

Vérifier que les conteneurs tournent:

```bash
docker compose ps
curl -s http://localhost:3000/health
```

### Exécution Terraform pas à pas

Si tu veux voir clairement la phase infra avant le lancement de l'app:

```bash
docker compose down -v
docker compose up -d floci
docker compose up terraform
docker compose up --build app
```

Voir les logs et outputs Terraform:

```bash
docker compose logs terraform
```

Les outputs attendus ressemblent à:

```text
issuer = "http://localhost:4566/us-east-1_xxxxxxxx"
ssm_parameter_prefix = "/floci-cognito-demo"
user_pool_client_id = "xxxxxxxxxxxxxxxxxxxxxxxxxx"
user_pool_id = "us-east-1_xxxxxxxx"
```

Terraform publie aussi la configuration runtime dans SSM Parameter Store:

```text
/floci-cognito-demo/aws_endpoint_url
/floci-cognito-demo/aws_region
/floci-cognito-demo/cognito_client_id
/floci-cognito-demo/cognito_issuer_base_url
/floci-cognito-demo/cognito_user_pool_id
/floci-cognito-demo/demo_username
```

L'application reçoit seulement `SSM_PARAMETER_PREFIX=/floci-cognito-demo` au démarrage. Elle lit les paramètres SSM, puis les injecte dans `process.env` avant de lancer le serveur Express.

### Vérification API

Tester le login et l'API protégée sans navigateur:

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/api/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"alice@example.com","password":"Perm1234!"}' \
  | jq -r '.AccessToken')

curl -s http://localhost:3000/api/me \
  -H "Authorization: Bearer $TOKEN" \
  | jq
```

Le résultat attendu contient:

```json
{
  "message": "Access token valid. API request authorized."
}
```

### Reset complet

Supprimer les conteneurs, le state Terraform local et les paramètres SSM stockés dans Floci:

```bash
docker compose down -v
docker compose up --build
```

`-v` supprime le volume Docker qui contient le state Terraform local. Le redémarrage de Floci remet aussi le Parameter Store local à zéro.

## Explication

### Concepts Cognito

- User Pool: annuaire utilisateurs Cognito. Il contient les comptes, attributs, mots de passe, groupes et règles d'authentification.
- App Client: client applicatif autorisé à demander des tokens au User Pool.
- ID token: token JWT qui décrit l'identité de l'utilisateur. Il sert surtout côté interface.
- Access token: token JWT envoyé aux APIs. Il sert à autoriser les appels.
- Refresh token: token utilisé pour renouveler une session.
- JWKS: endpoint qui expose les clés publiques utilisées pour vérifier la signature des JWT.

### Flow

```mermaid
sequenceDiagram
    participant Browser as Navigateur
    participant App as Express App
    participant Cognito as Floci Cognito
    participant API as API protegee
    participant JWKS as JWKS

    Browser->>App: POST /api/login username/password
    App->>Cognito: InitiateAuth USER_PASSWORD_AUTH
    Cognito-->>App: ID token + Access token + Refresh token
    App-->>Browser: Tokens
    Browser->>Browser: Decode JWT payload
    Browser->>API: GET /api/me Bearer access_token
    API->>JWKS: GET jwks.json
    JWKS-->>API: Public keys
    API->>API: Verify signature + issuer + client_id + expiration
    API-->>Browser: Claims ou 401
```

### Rôle de Terraform

Le service `terraform` applique le code dans `infra/` et crée:

- `aws_cognito_user_pool.this`: le User Pool.
- `aws_cognito_user_pool_client.web`: l'App Client.
- `aws_cognito_user.demo`: l'utilisateur `alice@example.com`.
- `aws_ssm_parameter.app_config`: les paramètres consommés par l'application.

Le backend Terraform est local et stocké dans le volume Docker `terraform_state`. Ce choix garde le lab plug and play. Dans un vrai contexte d'équipe, on utiliserait plutôt un backend distant avec verrouillage, par exemple S3 backend, HCP Terraform ou équivalent.

### Rôle de SSM Parameter Store

SSM Parameter Store remplace le fichier JSON local. C'est plus proche d'un setup entreprise:

- Terraform publie les valeurs runtime dans Parameter Store.
- L'application ne connaît qu'un préfixe SSM.
- Au démarrage, elle lit les paramètres et les transforme en variables d'environnement pour le process Node.

Dans ce lab, les paramètres SSM sont stockés dans Floci. Sur AWS réel, l'application aurait besoin d'un rôle IAM avec accès en lecture au préfixe SSM utilisé.

### Particularité Floci et Docker

Dans Docker, l'application parle à Floci via:

```text
http://floci:4566
```

Mais les tokens émis par Floci contiennent un issuer de ce type:

```text
http://localhost:4566/<pool-id>
```

Le serveur Express gère cette différence avec deux valeurs:

- `AWS_ENDPOINT_URL`: endpoint interne utilisé pour appeler Floci depuis Docker.
- `COGNITO_ISSUER_BASE_URL`: issuer attendu dans les JWT.

Ces valeurs sont créées par Terraform dans SSM, puis chargées par `src/start.js`.

### Limites du lab

Floci aide à apprendre et tester localement. Pour se rapprocher davantage d'AWS réel, il faudra refaire le même lab sur AWS avec:

- Hosted UI.
- Domaine Cognito.
- MFA.
- Emails/SMS réels.
- Federation OIDC/SAML.
- Triggers Lambda.

Avec Floci `1.5.19`, le provider AWS reçoit un readback incomplet sur `explicit_auth_flows`, ce qui provoque une erreur Terraform `Provider produced inconsistent result after apply`. Le lab omet donc cet attribut, et Floci accepte quand même `USER_PASSWORD_AUTH`.

Le mot de passe demo est volontairement dans Terraform pour rendre le lab plug and play. En entreprise, il faut éviter de gérer des mots de passe utilisateurs dans Terraform: ils finissent dans le state.

## FAQ

### Qui crée Cognito en entreprise ?

En entreprise, l'application ne crée presque jamais son User Pool ou son App Client au démarrage.

Pattern habituel:

- Terraform/OpenTofu, CloudFormation/CDK, Pulumi ou une plateforme interne crée Cognito.
- CI/CD applique l'infra avant le déploiement applicatif.
- L'application reçoit `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, issuer et JWKS URL via variables, secrets, config map ou parameter store.
- L'application fait le login, vérifie les tokens et appelle les APIs. Elle ne provisionne pas son identity provider.

Ce repo suit ce modèle: `terraform` provisionne Cognito, puis `app` consomme la configuration générée.

## Fichiers

- `infra/`: code Terraform qui crée User Pool, App Client, utilisateur demo et paramètres SSM runtime.
- `src/start.js`: charge la configuration depuis SSM et initialise les variables d'environnement.
- `src/server.js`: serveur Express, login Cognito, vérification JWT.
- `public/app.js`: UI demo, décodage des tokens, appel API protégée.
- `Dockerfile`: image Node pour l'application web.
- `docker-compose.yml`: orchestration Floci, Terraform, app web.

## Commandes utiles

Lister les User Pools:

```bash
aws cognito-idp list-user-pools --max-results 20 --endpoint-url http://localhost:4566
```

Voir la configuration exposée par l'app:

```bash
curl -s http://localhost:3000/api/config | jq
```

Lister les paramètres SSM:

```bash
aws ssm get-parameters-by-path \
  --path /floci-cognito-demo \
  --endpoint-url http://localhost:4566
```

Décoder un access token côté shell:

```bash
TOKEN=<access-token>
PAYLOAD=$(echo "$TOKEN" | cut -d. -f2)
PADDED=$(printf '%s' "$PAYLOAD" | awk '{l=length($0)%4; if(l==2)$0=$0"=="; else if(l==3)$0=$0"="; gsub(/-/,"+"); gsub(/_/,"/"); print}')
echo "$PADDED" | base64 -d | jq
```
