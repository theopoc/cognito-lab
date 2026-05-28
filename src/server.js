import {
  ConfirmSignUpCommand,
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
  SignUpCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import express from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";

const app = express();

const config = {
  endpoint: process.env.AWS_ENDPOINT_URL ?? "http://localhost:4566",
  issuerBaseUrl: process.env.COGNITO_ISSUER_BASE_URL ?? "http://localhost:4566",
  region: process.env.AWS_REGION ?? "us-east-1",
  port: Number(process.env.APP_PORT ?? 3000),
  userPoolId: process.env.COGNITO_USER_POOL_ID,
  clientId: process.env.COGNITO_CLIENT_ID,
};

if (!config.userPoolId || !config.clientId) {
  console.error("Missing COGNITO_USER_POOL_ID or COGNITO_CLIENT_ID.");
  console.error("Run `docker compose up -d --build` so Terraform can publish Cognito config to SSM.");
  process.exit(1);
}

const issuer = `${config.issuerBaseUrl}/${config.userPoolId}`;
const jwksUrl = `${config.endpoint}/${config.userPoolId}/.well-known/jwks.json`;
const jwks = createRemoteJWKSet(new URL(jwksUrl));
const cognito = new CognitoIdentityProviderClient({
  endpoint: config.endpoint,
  region: config.region,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "test",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "test",
  },
});

app.use(express.json());
app.use(express.static("public"));

app.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.get("/api/config", (_request, response) => {
  response.json({
    endpoint: config.endpoint,
    region: config.region,
    userPoolId: config.userPoolId,
    clientId: config.clientId,
    issuer,
    jwksUrl,
    source: "ssm-parameter-store",
  });
});

function getAwsError(error) {
  return {
    error: error.name ?? "CognitoError",
    message: error.message ?? "Cognito request failed",
  };
}

app.post("/api/signup", async (request, response) => {
  const { email, password } = request.body;

  if (!email || !password) {
    response.status(400).json({ error: "email and password required" });
    return;
  }

  try {
    const signup = await cognito.send(
      new SignUpCommand({
        ClientId: config.clientId,
        Username: email,
        Password: password,
        UserAttributes: [{ Name: "email", Value: email }],
      }),
    );

    response.status(201).json({
      userConfirmed: signup.UserConfirmed,
      userSub: signup.UserSub,
      codeDeliveryDetails: signup.CodeDeliveryDetails,
    });
  } catch (error) {
    response.status(400).json(getAwsError(error));
  }
});

app.post("/api/confirm-signup", async (request, response) => {
  const { email, code } = request.body;

  if (!email || !code) {
    response.status(400).json({ error: "email and code required" });
    return;
  }

  try {
    await cognito.send(
      new ConfirmSignUpCommand({
        ClientId: config.clientId,
        Username: email,
        ConfirmationCode: code,
      }),
    );

    response.json({ confirmed: true });
  } catch (error) {
    response.status(400).json(getAwsError(error));
  }
});

app.post("/api/login", async (request, response) => {
  const { username, password } = request.body;

  if (!username || !password) {
    response.status(400).json({ error: "username and password required" });
    return;
  }

  try {
    const auth = await cognito.send(
      new InitiateAuthCommand({
        AuthFlow: "USER_PASSWORD_AUTH",
        ClientId: config.clientId,
        AuthParameters: {
          USERNAME: username,
          PASSWORD: password,
        },
      }),
    );

    response.json(auth.AuthenticationResult);
  } catch (error) {
    response.status(401).json(getAwsError(error));
  }
});

async function requireAccessToken(request, response, next) {
  const authorization = request.get("authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";

  if (!token) {
    response.status(401).json({ error: "missing bearer token" });
    return;
  }

  try {
    const result = await jwtVerify(token, jwks, {
      issuer,
    });

    if (result.payload.token_use !== "access") {
      response.status(403).json({ error: "wrong token type", expected: "access" });
      return;
    }

    if (result.payload.client_id !== config.clientId) {
      response.status(403).json({ error: "wrong client_id" });
      return;
    }

    request.auth = result.payload;
    next();
  } catch (error) {
    response.status(401).json({ error: "invalid token", message: error.message });
  }
}

app.get("/api/me", requireAccessToken, (request, response) => {
  response.json({
    message: "Access token valid. API request authorized.",
    claims: request.auth,
  });
});

app.listen(config.port, () => {
  console.log(`Demo app: http://localhost:${config.port}`);
  console.log(`Issuer: ${issuer}`);
});
