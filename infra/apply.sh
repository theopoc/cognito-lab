#!/bin/sh
set -eu

terraform init -reconfigure -backend-config=path=/terraform-state/terraform.tfstate

attempt=1
while [ "$attempt" -le 60 ]; do
  if terraform apply -auto-approve; then
    exit 0
  fi

  echo "Waiting for Floci Cognito ($attempt/60)..."
  attempt=$((attempt + 1))
  sleep 1
done

exit 1
