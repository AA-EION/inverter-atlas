.PHONY: all research verify-profile build test verify audit
CFLAGS = -std=c99 -Wall -Wextra -Werror -O2

all: test

# This study runs independently of the browser, vendor images and Ghidra.
research:
	mkdir -p dist
	$(CC) $(CFLAGS) research/hesp/profile.c src/settings/settings.c -o dist/profile
	./dist/profile

verify-profile: research
	node tests/hesp/profile.cjs --local

build:
	node tools/build.cjs

test: research
	node tests/hesp/profile.cjs
	python3 -B tests/records.py
	$(CC) $(CFLAGS) tests/settings.c src/settings/settings.c -o dist/settings-test
	./dist/settings-test
	$(MAKE) build
	node tests/public.cjs

verify: verify-profile build
	node tests/hesp/boot.cjs
	node tests/hesp/calibration-test.cjs
	node tests/hesp/dispatch-test.cjs
	node tests/hesp/reserve-test.cjs
	node tests/hesp/access-test.cjs
	node tests/hesp/history-test.cjs
	@if [ "$$ATLAS_ID" = hesp-832 ]; then \
	  set -e; node tests/hesp/electrical-test.cjs; node tests/hesp/limits-test.cjs; \
	  $(CC) $(CFLAGS) tests/check-settings.c src/settings/settings.c -o dist/compare; \
	  python3 -B tests/compare.py; fi

audit:
	python3 -B tools/audit.py

.PHONY: archive
archive: test
	python3 -B tools/audit.py --archive

.PHONY: mac mac-check
mac: build
	bash tools/build-mac.sh

mac-check: mac
	"dist/Inverter Atlas.app/Contents/MacOS/InverterAtlas" --self-test
