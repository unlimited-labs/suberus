variable "REGISTRY" {}

variable "IMAGE_NAME" {
  default = "suberus/app"
}

variable "TAG" {
  default = "dev"
}

# Instances pull `latest`. Only the release workflow sets this, and only for master.
variable "LATEST" {
  default = "false"
}

variable "CALVER" {
  default = ""
}

variable "GIT_COMMIT" {
  default = "unknown"
}

variable "BUILD_DATE" {
  default = "unknown"
}

# Set by GitHub Actions. Never cache to our registry: BuildKit's registry cache export
# opens blob PUTs before taking a connection slot, so they idle past proxy timeouts.
variable "CI" {
  default = ""
}

function "tags" {
  params = [image]
  result = [for t in concat(
    [TAG],
    equal(LATEST, "true") ? ["latest"] : [],
    notequal("", CALVER) ? [CALVER] : [],
  ) : "${REGISTRY}/${image}${t}"]
}

function "cache_from" {
  params = [scopes]
  result = equal(CI, "true") ? [for s in scopes : "type=gha,scope=${s}"] : []
}

function "cache_to" {
  params = [scope]
  result = equal(CI, "true") ? ["type=gha,scope=${scope},mode=max"] : []
}

group "default" {
  targets = ["app", "migrate", "pdf-api", "docx-api", "planner"]
}

target "_labels" {
  labels = {
    "org.opencontainers.image.revision" = GIT_COMMIT
    "org.opencontainers.image.created"  = BUILD_DATE
  }
}

target "app" {
  inherits   = ["_labels"]
  context    = "."
  dockerfile = "Dockerfile"
  tags       = tags("${IMAGE_NAME}:")
  args = {
    GIT_COMMIT = "${GIT_COMMIT}"
    BUILD_DATE = "${BUILD_DATE}"
  }
  cache-from = cache_from(["app"])
  cache-to   = cache_to("app")
}

target "migrate" {
  inherits   = ["_labels"]
  context    = "."
  dockerfile = "Dockerfile"
  target     = "migrate"
  tags       = tags("${IMAGE_NAME}:migrate-")
  cache-from = cache_from(["migrate"])
  cache-to   = cache_to("migrate")
}

target "pdf-api" {
  inherits   = ["_labels"]
  context    = "./services/pdf-api"
  contexts   = { admission = "./services/common/admission" }
  dockerfile = "Dockerfile"
  tags       = tags("suberus/pdf-api:")
  cache-from = cache_from(["pdf-api"])
  cache-to   = cache_to("pdf-api")
}

target "docx-api" {
  inherits   = ["_labels"]
  context    = "./services/docx-api"
  contexts   = { admission = "./services/common/admission" }
  dockerfile = "Dockerfile"
  target     = "runtime"
  tags       = tags("suberus/docx-api:")
  cache-from = cache_from(["docx-api"])
  cache-to   = cache_to("docx-api")
}

target "planner" {
  inherits   = ["_labels"]
  context    = "./services/planner-api"
  contexts   = { admission = "./services/common/admission" }
  dockerfile = "Dockerfile"
  tags       = tags("suberus/planner:")
  cache-from = cache_from(["planner"])
  cache-to   = cache_to("planner")
}
