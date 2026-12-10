# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Izzuddin Stonewall Slaton (with Gemini)

output "hosting_url" {
  description = "Live Firebase Hosting default URL"
  value       = google_firebase_hosting_site.app.default_url
}

output "web_app_id" {
  description = "Registered Firebase Web App ID"
  value       = google_firebase_web_app.app.app_id
}

output "ml_models_bucket_url" {
  description = "GCS TensorFlow / LiteRT model artifacts bucket URL when enable_ml_models_bucket = true"
  value       = var.enable_ml_models_bucket ? google_storage_bucket.ml_models[0].url : null
}

output "telemetry_apis_enabled" {
  description = "Enabled Google Cloud OpenTelemetry and observability APIs"
  value       = keys(google_project_service.telemetry_apis)
}
