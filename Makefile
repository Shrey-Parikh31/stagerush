-include .env
POSTGRES_PORT ?= 5432
export POSTGRES_PORT
export STAGERUSH_DATABASE_URL ?= postgresql+psycopg://stagerush:stagerush@127.0.0.1:$(POSTGRES_PORT)/stagerush
# Shows sign-in codes on the page, since no text messages are sent. Only for this computer.
export STAGERUSH_DEMO_CODES ?= true
COMPOSE = docker compose -f deploy/compose/compose.yaml
API = cd services/api &&

.PHONY: site e2e up down run reset rush verify test lint types secrets docker-ready

up: docker-ready ## database on, tables made
	$(COMPOSE) up -d --wait
	$(API) uv run alembic upgrade head

OPENS_IN ?= 60
reset: ## eight pretend shows, deleting all orders: make reset OPENS_IN=10
	$(API) uv run python -m stagerush.seed --reset --opens-in $(OPENS_IN)

site: ## build the pages, which the Python server then hands out
	cd web && npm ci --no-audit --no-fund --silent && npm run build --silent

# Waiting pages ask every 20 to 60 seconds, so a connection must stay open longer than that.
run: site ## open http://127.0.0.1:8000
	$(API) uv run uvicorn --factory stagerush.main:serve --host 127.0.0.1 --port 8000 --workers 2 --timeout-keep-alive 75

rush: ## 500 pretend fans at once (needs k6 and a running site)
	k6 run load/rush.js

verify: ## ask the database whether every promise held
	$(API) uv run python -m stagerush.verify

test: docker-ready site ## rules, database and server
	$(API) uv run pytest

# Its own database and port, so it never touches the shop on port 8000.
E2E_DB = stagerush_e2e
PSQL = $(COMPOSE) exec -T postgres psql -q -U stagerush
e2e: up site ## a robot customer tries every page
	$(PSQL) -c "DROP DATABASE IF EXISTS $(E2E_DB) WITH (FORCE)" -c "CREATE DATABASE $(E2E_DB)"
	$(API) export STAGERUSH_DATABASE_URL="$(dir $(STAGERUSH_DATABASE_URL))$(E2E_DB)" && uv run alembic upgrade head && uv run python -m stagerush.seed --reset --opens-in 3600
	$(PSQL) -d $(E2E_DB) -c "CREATE TABLE test_seats (id bigint PRIMARY KEY)"
	cd web && npx playwright install --only-shell $(if $(filter safari,$(BROWSER)),webkit,chromium) && STAGERUSH_DATABASE_URL="$(dir $(STAGERUSH_DATABASE_URL))$(E2E_DB)" npx playwright test

lint:
	uvx pre-commit@4.7.0 run --all-files

types:
	$(API) uv run mypy

secrets: docker-ready ## scan all history, which the commit hook does not
	docker run --rm -v "$(CURDIR):/repo" ghcr.io/gitleaks/gitleaks:v8.30.1 git /repo --no-banner

down: ## database off, data kept
	$(COMPOSE) down

docker-ready:
	@docker info >/dev/null 2>&1 || { echo "Docker is not running. Start Docker Desktop and try again."; exit 1; }
