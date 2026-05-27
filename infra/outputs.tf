output "user_pool_id" {
  description = "Cognito user pool ID."
  value       = aws_cognito_user_pool.this.id
}

output "user_pool_client_id" {
  description = "Cognito user pool client ID."
  value       = aws_cognito_user_pool_client.web.id
}

output "issuer" {
  description = "Expected JWT issuer."
  value       = "${var.cognito_issuer_base_url}/${aws_cognito_user_pool.this.id}"
}

output "ssm_parameter_prefix" {
  description = "SSM Parameter Store prefix used by the demo app."
  value       = var.ssm_parameter_prefix
}
