COMPOSE := docker compose
SERVICE := briefline
TEST_DB := postgres://briefline:briefline@localhost:$${BRIEFLINE_TEST_DB_PORT:-5433}

.DEFAULT_GOAL := help
.PHONY: help env mail-cert build up down restart logs ps shell rebuild clean install db dev test-db test-db-down test test-e2e test-all check lint format

help: ## List the targets
	@grep -E '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "} {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

env: ## Create .env from .env.example when it is missing
	@test -f .env || (cp .env.example .env && echo "Created .env")

mail-cert: ## Create the self-signed certificate the local mailpit serves STARTTLS with
	@test -f data/mailpit/cert.pem || (mkdir -p data/mailpit && openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
		-subj /CN=mailpit -addext subjectAltName=DNS:mailpit -keyout data/mailpit/key.pem -out data/mailpit/cert.pem 2>/dev/null \
		&& echo "Created data/mailpit/cert.pem")

build: ## Build the Docker image
	$(COMPOSE) build

up: env mail-cert ## Start the app behind Traefik
	@mkdir -p data
	$(COMPOSE) up -d --build
	@echo "Briefline: http://$$(grep -E '^BRIEFLINE_DOMAIN=' .env | cut -d= -f2- | grep . || echo briefline.localhost)"

down: ## Stop the app
	$(COMPOSE) down

restart: ## Restart the app container
	$(COMPOSE) restart $(SERVICE)

rebuild: mail-cert ## Rebuild the image without cache and restart
	@mkdir -p data
	$(COMPOSE) build --no-cache
	$(COMPOSE) up -d

logs: ## Follow the app logs
	$(COMPOSE) logs -f $(SERVICE)

ps: ## Show container status
	$(COMPOSE) ps

shell: ## Open a shell in the running container
	$(COMPOSE) exec $(SERVICE) sh

clean: ## Stop the app and its containers; data/ and the database volume are kept
	$(COMPOSE) down --remove-orphans

install: ## Install dependencies locally
	pnpm install

db: env ## Start the local PostgreSQL that `pnpm dev` connects to
	$(COMPOSE) up -d --wait postgres

dev: ## Run the local dev server
	pnpm dev

test-db: ## Start the throwaway test PostgreSQL (in memory, port 5433)
	$(COMPOSE) --profile test up -d --wait postgres-test

test-db-down: ## Stop the test PostgreSQL; its data goes with it
	$(COMPOSE) --profile test down postgres-test

test: test-db ## Run the unit tests, the PostgreSQL ones included
	TEST_DATABASE_URL=$(TEST_DB)/briefline_test pnpm test

test-e2e: test-db ## Run the browser tests (Playwright) against the test PostgreSQL
	E2E_DATABASE_URL=$(TEST_DB)/briefline_e2e pnpm test:e2e

test-all: test test-e2e ## Run the unit and browser tests

check: ## Type check
	pnpm check

lint: ## Run Prettier and ESLint
	pnpm lint

format: ## Format the code
	pnpm format
