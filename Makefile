include .env
export
GOCACHE := $(CURDIR)/.local/go-cache
export GOCACHE

.PHONY: dev api worker web test build
build:
	mkdir -p .local
	cd backend && go build -o ../.local/api ./cmd/api
api: services build
	./.local/api
worker: services build
	./.local/api worker
web:
	cd apps/web && npm run dev -- -p $(WEB_PORT)
dev: services build
	@./.local/api & pid=$$!; ./.local/api worker & worker=$$!; trap 'kill $$pid $$worker 2>/dev/null || true' EXIT; sleep 1; kill -0 $$pid $$worker && $(MAKE) web
test:
	cd backend && go test ./...
	cd apps/web && npm run check

.PHONY: smoke
smoke: services build
	cd apps/web && API_PORT=18983 npm run build
	node --env-file=.env apps/web/check.mjs

.PHONY: services stop integration
services:
	docker compose up -d --wait
stop:
	docker compose down
integration: services
	cd backend && FRAMEFLOW_INTEGRATION=1 go test -count=1 -race ./...
