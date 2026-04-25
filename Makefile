.PHONY: run stop status open compress-seed-data

BACKEND_PORT ?= 8000
FRONTEND_PORT ?= 5173
BACKEND_HEALTH_URL ?= http://localhost:$(BACKEND_PORT)/docs
FRONTEND_HEALTH_URL ?= http://localhost:$(FRONTEND_PORT)/

run:
	bash scripts/dev.sh

compress-seed-data:
	python3 scripts/compress_generated_seed_data.py

stop:
	@set -u; \
	if command -v lsof >/dev/null 2>&1; then \
		find_pids() { \
			port="$$1"; \
			pids="$$(lsof -ti tcp:$$port -sTCP:LISTEN 2>/dev/null)"; \
			rc="$$?"; \
			if [ "$$rc" -eq 0 ] || [ "$$rc" -eq 1 ]; then \
				printf '%s' "$$pids"; \
				return 0; \
			fi; \
			return 2; \
		}; \
	else \
		echo "No supported tool to find dev server processes (need lsof)." >&2; \
		exit 1; \
	fi; \
	ports="$(BACKEND_PORT) $(FRONTEND_PORT)"; \
	found=0; \
	for port in $$ports; do \
		pids="$$(find_pids $$port)" || rc="$$?"; \
		rc="$${rc:-0}"; \
		if [ "$$rc" -eq 2 ]; then \
			echo "Failed to inspect port $$port." >&2; \
			exit 1; \
		fi; \
		if [ -n "$$pids" ]; then \
			found=1; \
			echo "Stopping processes on port $$port: $$pids"; \
			kill $$pids 2>/dev/null || true; \
		fi; \
		rc=0; \
	done; \
	if [ "$$found" -eq 0 ]; then \
		echo "No dev servers detected."; \
	fi

status:
	@set -u; \
	port_listening() { \
		port="$$1"; \
		if command -v lsof >/dev/null 2>&1; then \
			lsof -ti tcp:$$port -sTCP:LISTEN >/dev/null 2>&1; \
			rc="$$?"; \
			if [ "$$rc" -eq 0 ]; then return 0; fi; \
			if [ "$$rc" -eq 1 ]; then return 1; fi; \
			return 2; \
		elif command -v nc >/dev/null 2>&1; then \
			nc -z 127.0.0.1 "$$port" >/dev/null 2>&1 && return 0; \
			return 1; \
		else \
			return 2; \
		fi; \
	}; \
	http_ok() { \
		url="$$1"; \
		if command -v curl >/dev/null 2>&1; then \
			curl -fsS --max-time 1 "$$url" >/dev/null 2>&1 && return 0; \
			return 1; \
		elif command -v wget >/dev/null 2>&1; then \
			wget -q --spider --timeout=1 "$$url" >/dev/null 2>&1 && return 0; \
			return 1; \
		else \
			return 2; \
		fi; \
	}; \
	port_listening $(BACKEND_PORT); backend_listen="$$?"; \
	port_listening $(FRONTEND_PORT); frontend_listen="$$?"; \
	if [ "$$backend_listen" -eq 2 ] || [ "$$frontend_listen" -eq 2 ]; then \
		echo "STATUS=UNKNOWN"; \
		exit 0; \
	fi; \
	if [ "$$backend_listen" -ne 0 ] && [ "$$frontend_listen" -ne 0 ]; then \
		echo "STATUS=STOPPED"; \
		exit 0; \
	fi; \
	backend_health=0; \
	frontend_health=0; \
	if [ "$$backend_listen" -eq 0 ]; then \
		http_ok "$(BACKEND_HEALTH_URL)"; backend_health="$$?"; \
	fi; \
	if [ "$$frontend_listen" -eq 0 ]; then \
		http_ok "$(FRONTEND_HEALTH_URL)"; frontend_health="$$?"; \
	fi; \
	if [ "$$backend_health" -eq 1 ] || [ "$$frontend_health" -eq 1 ]; then \
		echo "STATUS=ERROR"; \
		exit 0; \
	fi; \
	if [ "$$backend_listen" -eq 0 ] && [ "$$frontend_listen" -eq 0 ]; then \
		echo "STATUS=RUNNING"; \
		exit 0; \
	fi; \
	echo "STATUS=DEGRADED"

open:
	@set -u; \
	url="$(FRONTEND_HEALTH_URL)"; \
	if command -v open >/dev/null 2>&1; then \
		open "$$url"; \
	elif command -v xdg-open >/dev/null 2>&1; then \
		xdg-open "$$url"; \
	elif command -v powershell.exe >/dev/null 2>&1; then \
		powershell.exe -NoProfile -Command "Start-Process '$$url'"; \
	else \
		echo "No supported command found to open $$url" >&2; \
		exit 1; \
	fi
