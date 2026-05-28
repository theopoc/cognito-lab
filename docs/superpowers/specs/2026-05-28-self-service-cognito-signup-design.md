# Self-Service Cognito Signup Design

## Goal

Move the lab closer to a real application signup model:

- Terraform provisions Cognito infrastructure only.
- The application owns user registration and authentication flow.
- No demo user or demo password is pre-provisioned by Terraform.
- A user signs up with email and password, confirms the signup with a code, then signs in and calls the protected API.

## Current State

Terraform currently creates:

- Cognito User Pool.
- Cognito App Client.
- Demo user `alice@example.com`.
- SSM parameters consumed by the app.

The Express app currently supports:

- `POST /api/login`, using `InitiateAuthCommand`.
- `GET /api/me`, protected by JWT verification through JWKS.
- `GET /api/config`, exposing lab runtime config.

The browser UI currently supports:

- One login form with prefilled demo credentials.
- Token display.
- Protected API call.
- Token clearing.

## Floci Constraint

Floci supports Cognito `SignUp` and `ConfirmSignUp`. For local confirmation, Floci accepts a deterministic lab confirmation code. The compatibility test uses:

```text
123456
```

The lab should present this honestly:

- User experience models a real Cognito signup flow.
- No real email is delivered by Floci.
- `123456` is documented as the local lab confirmation code.

## Recommended Approach

Implement public signup, confirmation, and signin:

1. User enters email and password.
2. App calls Cognito `SignUp`.
3. User enters email and confirmation code.
4. App calls Cognito `ConfirmSignUp`.
5. User signs in with email and password.
6. App stores returned tokens in `localStorage` for demo purposes.
7. User calls the protected API with the access token.

This keeps the lab close to a real application while preserving deterministic local behavior.

## Terraform Changes

Remove demo-user provisioning:

- Delete `aws_cognito_user.demo`.
- Delete `demo_username` variable.
- Delete `demo_password` variable.
- Delete `demo_username` from SSM parameters.

Keep infrastructure provisioning:

- `aws_cognito_user_pool.this`.
- `aws_cognito_user_pool_client.web`.
- SSM parameters needed by the app:
  - `aws_endpoint_url`
  - `aws_region`
  - `cognito_client_id`
  - `cognito_issuer_base_url`
  - `cognito_user_pool_id`

User Pool behavior:

- Keep email as username: `username_attributes = ["email"]`.
- Keep email auto-verification intent: `auto_verified_attributes = ["email"]`.
- Allow app-driven signup. Remove `admin_create_user_config.allow_admin_create_user_only = true` so public signup can work.
- Keep password policy realistic enough for the lab.

App Client behavior:

- Keep using a public app client without a client secret.
- Keep `explicit_auth_flows` omitted for this lab because Floci `1.5.19` has known provider readback issues for that attribute. Verify that Floci still accepts `USER_PASSWORD_AUTH`, as it does in the current lab.

## API Design

Add:

### `POST /api/signup`

Request:

```json
{
  "email": "new-user@example.com",
  "password": "Pass1234!"
}
```

Behavior:

- Validate required fields.
- Call `SignUpCommand`.
- Send `ClientId`, `Username`, `Password`, and `UserAttributes` with email.
- Return `UserConfirmed`, `UserSub`, and `CodeDeliveryDetails`.

Errors:

- `400` for missing fields.
- Cognito errors mapped to `400` for user-correctable signup problems such as duplicate username or invalid password.

### `POST /api/confirm-signup`

Request:

```json
{
  "email": "new-user@example.com",
  "code": "123456"
}
```

Behavior:

- Validate required fields.
- Call `ConfirmSignUpCommand`.
- Return success state.

Errors:

- `400` for missing fields.
- Cognito errors mapped to `400` for invalid confirmation or unknown user.

Keep:

- `POST /api/login`.
- `GET /api/me`.
- `GET /api/config`.
- `GET /health`.

## UI Design

Use one compact auth panel with three explicit steps:

1. **Sign up**
   - Email input.
   - Password input.
   - Button: `Create account`.

2. **Confirm**
   - Email input, prefilled from signup when possible.
   - Confirmation code input with visible lab hint `123456`.
   - Button: `Confirm account`.
   - Short lab note near the field: `Floci local code: 123456`.

3. **Sign in**
   - Email input.
   - Password input.
   - Button: `Sign in`.

Existing token and API panels remain:

- Config.
- ID token payload.
- Access token payload.
- Protected API response.

State behavior:

- After successful signup, move focus/state to confirmation.
- After successful confirmation, show message telling user to sign in.
- After successful signin, store tokens in `localStorage` and render token payloads.
- Clear button removes tokens only; it does not delete Cognito users.

## Documentation Updates

Update README to explain:

- No pre-provisioned demo user exists.
- User creates an account in the app.
- Confirmation uses Floci lab code `123456`.
- Terraform creates identity infrastructure, not app users.
- API verification examples should first call signup and confirm, or instruct reader to sign up in the browser.

Update architecture diagram:

- Include `SignUp`.
- Include `ConfirmSignUp`.
- Then `InitiateAuth`.

## Testing Plan

Static checks:

```bash
npm run check
terraform -chdir=infra validate
docker compose config --quiet
```

Functional local check:

1. `docker compose down -v`
2. `docker compose up -d --build`
3. Sign up with a new email and password.
4. Confirm with code `123456`.
5. Sign in with the new user.
6. Call protected API and verify `Access token valid. API request authorized.`

API-only check:

1. `POST /api/signup`
2. `POST /api/confirm-signup` with `123456`
3. `POST /api/login`
4. `GET /api/me` with returned access token

## Non-Goals

- Real email delivery.
- Hosted UI.
- MFA.
- Password reset flow.
- User deletion UI.
- Production session storage.
- Refresh-token renewal flow.

These are useful future labs, but this change focuses on self-service signup and confirmation.
