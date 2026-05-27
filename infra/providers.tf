provider "aws" {
  access_key                  = "test"
  region                      = var.aws_region
  s3_use_path_style           = true
  secret_key                  = "test"
  skip_credentials_validation = true
  skip_metadata_api_check     = true
  skip_requesting_account_id  = true

  endpoints {
    cognitoidp = var.aws_endpoint_url
    ssm        = var.aws_endpoint_url
  }
}
