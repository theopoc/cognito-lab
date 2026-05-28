# Floci Cognito Demo

Local AWS Cognito lab with Floci, Terraform, SSM Parameter Store, and Express.

This repository is built for learning Cognito by doing. It provisions a local User Pool and App Client, lets the application sign up and confirm users, logs in with Cognito, decodes JWTs in the browser, and calls a protected API that verifies access tokens through JWKS.

## What You Will Learn

- What a Cognito User Pool and App Client are.
- How an application signs up a user, confirms the account, and gets ID, access, and refresh tokens.
- How an API validates a Cognito access token.
- How Terraform can provision identity infrastructure before the app starts.
- How SSM Parameter Store can pass runtime configuration to the app without a generated config file.

## Quick Start

### Prerequisites

```bash
docker --version
```

### Run the Demo

```bash
docker compose up -d --build
```

This starts three services:

- `floci`: local AWS-compatible emulator exposed on `localhost:4566`.
- `terraform`: provisions Cognito resources in Floci from `infra/`.
- `app`: loads runtime configuration from SSM Parameter Store, then serves the web app on `localhost:3000`.

Open:

```text
http://localhost:3000
```

Create an account in the web app, confirm it with the local Floci code, then sign in:

```text
devops@example.com
Pass1234!
123456
```

Check that the app is healthy:

```bash
docker compose ps
curl -s http://localhost:3000/health
```

## Step-by-Step Run

Use this flow when you want to see the infrastructure phase before the app starts:

```bash
docker compose down -v
docker compose up -d floci
docker compose up terraform
docker compose up -d --build app
```

Inspect Terraform logs and outputs:

```bash
docker compose logs terraform
```

Expected Terraform outputs look like this:

```text
issuer = "http://localhost:4566/us-east-1_xxxxxxxx"
ssm_parameter_prefix = "/floci-cognito-demo"
user_pool_client_id = "xxxxxxxxxxxxxxxxxxxxxxxxxx"
user_pool_id = "us-east-1_xxxxxxxx"
```

Terraform also publishes runtime configuration to SSM Parameter Store:

```text
/floci-cognito-demo/aws_endpoint_url
/floci-cognito-demo/aws_region
/floci-cognito-demo/cognito_client_id
/floci-cognito-demo/cognito_issuer_base_url
/floci-cognito-demo/cognito_user_pool_id
```

The app receives only `SSM_PARAMETER_PREFIX=/floci-cognito-demo` at startup. `src/start.js` reads those SSM parameters and maps them into environment variables before loading the Express server.

## API Verification

Sign up, confirm, log in, and call the protected API without using the browser:

```bash
EMAIL="devops-$(date +%s)@example.com"
PASSWORD="Pass1234!"

curl -s -X POST http://localhost:3000/api/signup \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" \
  | jq

curl -s -X POST http://localhost:3000/api/confirm-signup \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"code\":\"123456\"}" \
  | jq

TOKEN=$(curl -s -X POST http://localhost:3000/api/login \
  -H 'Content-Type: application/json' \
  -d "{\"username\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" \
  | jq -r '.AccessToken')

curl -s http://localhost:3000/api/me \
  -H "Authorization: Bearer $TOKEN" \
  | jq
```

Expected response:

```json
{
  "message": "Access token valid. API request authorized."
}
```

## Reset

Remove containers, the local Terraform state volume, and Floci's in-memory SSM parameters:

```bash
docker compose down -v
docker compose up -d --build
```

`-v` removes the Docker volume that stores local Terraform state. Restarting Floci also resets the local Parameter Store data.

## Architecture

### Sign-Up and Sign-In Flow

```mermaid
sequenceDiagram
    actor User as Final user
    participant Browser as Web app UI
    participant App as Express backend
    participant Cognito as Cognito / Floci

    User->>Browser: Enter email + password
    Browser->>App: POST /api/signup
    App->>Cognito: SignUp(ClientId, Username, Password, email)
    Cognito-->>App: UserSub + CodeDeliveryDetails + UserConfirmed=false
    App-->>Browser: Signup pending confirmation
    Browser-->>User: Ask for confirmation code

    User->>Browser: Enter code 123456
    Browser->>App: POST /api/confirm-signup
    App->>Cognito: ConfirmSignUp(ClientId, Username, ConfirmationCode)
    Cognito-->>App: Confirmation OK
    App-->>Browser: Account confirmed
    Browser-->>User: Ask user to sign in

    User->>Browser: Enter email + password
    Browser->>App: POST /api/login
    App->>Cognito: InitiateAuth USER_PASSWORD_AUTH
    Cognito-->>App: ID token + access token + refresh token
    App-->>Browser: Tokens
    Browser->>Browser: Store tokens in localStorage for demo
```

With Floci, the local confirmation code is `123456`. With real AWS Cognito, Cognito sends the confirmation code by email or SMS.

### Protected API Flow

```mermaid
sequenceDiagram
    actor User as Final user
    participant Browser as Web app UI
    participant App as Express backend
    participant Cognito as Cognito JWKS

    User->>Browser: Click "Call protected API"
    Browser->>App: GET /api/me with Bearer access_token
    App->>Cognito: Fetch JWKS public keys
    Cognito-->>App: Public signing keys
    App->>App: Verify token signature + issuer + client_id + token_use
    App-->>Browser: Authorized response + claims
    Browser-->>User: Show API response
```

## Cognito Concepts

- **User Pool**: Cognito user directory. It stores users, attributes, passwords, groups, and authentication policy.
- **App Client**: Application identity allowed to request tokens from the User Pool.
- **ID token**: JWT that describes the signed-in user. It is mainly useful for the frontend.
- **Access token**: JWT sent to APIs. APIs validate it before authorizing requests.
- **Refresh token**: Token used to renew a session.
- **JWKS**: Endpoint exposing the public keys used to verify JWT signatures.

## Terraform Role

The `terraform` service applies `infra/` and creates:

- `aws_cognito_user_pool.this`: Cognito User Pool.
- `aws_cognito_user_pool_client.web`: app client used by the web app.
- `aws_ssm_parameter.app_config`: runtime parameters consumed by the app.

Terraform does not create application users. Users are created by the app through Cognito `SignUp`, then confirmed with `ConfirmSignUp`.

Terraform uses a local backend stored in the Docker volume `terraform_state`. This keeps the lab plug and play. In a real team setup, use remote state with locking, such as an S3 backend, HCP Terraform, or an equivalent platform.

## SSM Parameter Store Role

SSM Parameter Store replaces a generated JSON config file and is closer to a real deployment pattern:

- Terraform publishes runtime values to Parameter Store.
- The app only knows the SSM prefix.
- At startup, the app reads parameters and turns them into environment variables.

In this lab, SSM parameters live inside Floci. On real AWS, the app would need an IAM role with read access to the selected SSM prefix.

## Floci and Docker Networking

Inside Docker, the app reaches Floci at:

```text
http://floci:4566
```

Floci tokens use an issuer shaped like:

```text
http://localhost:4566/<pool-id>
```

The app handles that split with two values:

- `AWS_ENDPOINT_URL`: internal endpoint used from Docker to call Floci.
- `COGNITO_ISSUER_BASE_URL`: issuer expected in JWTs.

Terraform writes both values to SSM, and `src/start.js` loads them before the server starts.

## Project Structure

```text
infra/
  apply.sh
  backend.tf
  main.tf
  outputs.tf
  providers.tf
  variables.tf
  versions.tf
public/
  app.js
  index.html
  styles.css
scripts/
src/
  server.js
  start.js
.dockerignore
.env.example
.gitignore
Dockerfile
docker-compose.yml
package-lock.json
package.json
README.md
```

## Documentation

| Resource | Description |
| --- | --- |
| [`infra/`](infra/) | Terraform code that creates the User Pool, App Client, and SSM parameters. |
| [`src/start.js`](src/start.js) | Startup loader that reads SSM parameters and maps them to environment variables. |
| [`src/server.js`](src/server.js) | Express server, Cognito login endpoint, and JWT verification middleware. |
| [`public/app.js`](public/app.js) | Browser demo that logs in, decodes tokens, and calls the protected API. |
| [`docker-compose.yml`](docker-compose.yml) | Local orchestration for Floci, Terraform, and the web app. |

## Useful Commands

List User Pools:

```bash
aws cognito-idp list-user-pools \
  --max-results 20 \
  --endpoint-url http://localhost:4566
```

Read app configuration exposed by Express:

```bash
curl -s http://localhost:3000/api/config | jq
```

List SSM parameters:

```bash
AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test aws ssm get-parameters-by-path \
  --path /floci-cognito-demo \
  --endpoint-url http://localhost:4566
```

Decode an access token payload from the shell:

```bash
PAYLOAD=$(printf '%s' "$TOKEN" | cut -d. -f2)
PADDED=$(printf '%s' "$PAYLOAD" | awk '{l=length($0)%4; if(l==2)$0=$0"=="; else if(l==3)$0=$0"="; gsub(/-/,"+"); gsub(/_/,"/"); print}')
printf '%s' "$PADDED" | base64 -d | jq
```

## Limitations

Floci is useful for local learning, but it is not a full replacement for AWS Cognito. To get closer to production behavior, repeat the same lab on AWS with:

- Hosted UI.
- Cognito domain.
- MFA.
- Real email and SMS delivery.
- OIDC/SAML federation.
- Lambda triggers.

With Floci `1.5.19`, the AWS provider can receive incomplete readback for `explicit_auth_flows`, which causes `Provider produced inconsistent result after apply`. This lab omits that Terraform attribute, and Floci still accepts `USER_PASSWORD_AUTH`.

The confirmation code is intentionally deterministic in Floci: use `123456` for this local lab. In real AWS Cognito, the confirmation code is delivered by email or SMS.

## FAQ

### Who creates Cognito in a real company?

In a real company, the application almost never creates its own User Pool or App Client at startup.

Common pattern:

- Terraform/OpenTofu, CloudFormation/CDK, Pulumi, or an internal platform provisions Cognito.
- CI/CD applies infrastructure before deploying the app.
- The app receives `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, issuer, and JWKS configuration through environment variables, secrets, config maps, or Parameter Store.
- The app logs users in, validates tokens, and calls APIs. It does not provision the identity provider.

This repository follows that model: Terraform provisions Cognito, then the app consumes the generated configuration and manages user signup at runtime.
