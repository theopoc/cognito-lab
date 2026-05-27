resource "aws_cognito_user_pool" "this" {
  name = var.user_pool_name

  auto_verified_attributes = ["email"]
  username_attributes      = ["email"]

  admin_create_user_config {
    allow_admin_create_user_only = true
  }

  password_policy {
    minimum_length                   = 8
    require_lowercase                = true
    require_numbers                  = true
    require_symbols                  = true
    require_uppercase                = true
    temporary_password_validity_days = 7
  }
}

resource "aws_cognito_user_pool_client" "web" {
  name         = var.user_pool_client_name
  user_pool_id = aws_cognito_user_pool.this.id
}

resource "aws_cognito_user" "demo" {
  user_pool_id = aws_cognito_user_pool.this.id
  username     = var.demo_username
  password     = var.demo_password

  attributes = {
    email          = var.demo_username
    email_verified = "true"
  }

  message_action = "SUPPRESS"
}

locals {
  ssm_parameters = {
    aws_endpoint_url        = var.aws_endpoint_url
    cognito_issuer_base_url = var.cognito_issuer_base_url
    aws_region              = var.aws_region
    cognito_user_pool_id    = aws_cognito_user_pool.this.id
    cognito_client_id       = aws_cognito_user_pool_client.web.id
    demo_username           = var.demo_username
  }
}

resource "aws_ssm_parameter" "app_config" {
  for_each = local.ssm_parameters

  name  = "${var.ssm_parameter_prefix}/${each.key}"
  type  = "String"
  value = each.value
}
