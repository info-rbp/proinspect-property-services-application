variable "project_id" {
  description = "Existing, billing-enabled dedicated marketing environment project ID."
  type        = string
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Provide a valid Google Cloud project ID."
  }
}

variable "environment" {
  type = string
  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "Choose staging or production; never share their state."
  }
}

variable "region" {
  type    = string
  default = "australia-southeast1"
  validation {
    condition     = var.region == "australia-southeast1"
    error_message = "Initial approved region proposal is Sydney; changing region requires review."
  }
}

variable "production_image_readers" {
  description = "Staging registry read-only members: production deployer and Cloud Run service agent, both serviceAccount: principals."
  type        = list(string)
  default     = []
  validation {
    condition     = alltrue([for m in var.production_image_readers : can(regex("^serviceAccount:[a-zA-Z0-9._@-]+$", m))])
    error_message = "Only explicit service account members are allowed."
  }
}
