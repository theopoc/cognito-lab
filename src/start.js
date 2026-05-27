import { GetParametersByPathCommand, SSMClient } from "@aws-sdk/client-ssm";

const parameterPrefix = process.env.SSM_PARAMETER_PREFIX ?? "/floci-cognito-demo";
const region = process.env.AWS_REGION ?? "us-east-1";
const endpoint = process.env.AWS_ENDPOINT_URL ?? "http://localhost:4566";

const envByParameterKey = {
  aws_endpoint_url: "AWS_ENDPOINT_URL",
  aws_region: "AWS_REGION",
  cognito_client_id: "COGNITO_CLIENT_ID",
  cognito_issuer_base_url: "COGNITO_ISSUER_BASE_URL",
  cognito_user_pool_id: "COGNITO_USER_POOL_ID",
  demo_username: "DEMO_USERNAME",
};

const ssm = new SSMClient({
  endpoint,
  region,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "test",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "test",
  },
});

async function loadSsmParameters() {
  const response = await ssm.send(
    new GetParametersByPathCommand({
      Path: parameterPrefix,
      Recursive: false,
      WithDecryption: true,
    }),
  );

  for (const parameter of response.Parameters ?? []) {
    const key = parameter.Name?.slice(parameterPrefix.length + 1);
    const envName = envByParameterKey[key];

    if (envName && parameter.Value) {
      process.env[envName] = parameter.Value;
    }
  }
}

await loadSsmParameters();
await import("./server.js");
