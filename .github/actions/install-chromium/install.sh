#!/usr/bin/env bash
# Installs Chromium for playwright-core and its system packages. See action.yml
# for why; issue #737 for what went wrong without it.
#
# Cache hit:  apt-get install the cached .debs from disk, with no sources; the
#             browser is already on disk.
# Cache miss: playwright-core install-deps + install, each attempt under its own
#             clock, one retry, and apt told to give up on a stalled mirror
#             rather than wait on it. The .debs apt fetched are kept for the
#             cache.
set -euo pipefail

debs="$HOME/.cache/chromium-debs"

# Per attempt. A healthy miss measures ~20 s for both installs together, so
# this is several times the real duration and still far inside the calling
# step's `timeout-minutes`, which bounds the four attempts in total.
ATTEMPT_SECONDS="${CHROMIUM_ATTEMPT_SECONDS:-90}"

# Runs "$@" under the attempt clock, and once more if that fails or times out.
#
# `--root` runs the clock itself as root. That is load-bearing for apt: measured
# on a stalled mirror, a clock running as `runner` killed playwright-core but
# not the root apt-get it had started under sudo, so the retry died at once on
# "Unable to lock directory /var/lib/apt/lists/" with the first apt still
# hanging. GNU timeout signals its whole process group, and as root that signal
# reaches apt-get and its download workers.
with_retry() {
  local clock=(timeout --kill-after=10 "$ATTEMPT_SECONDS")
  if [ "$1" = "--root" ]; then
    clock=(sudo "${clock[@]}")
    shift
  fi
  local what="$1"
  shift
  for attempt in 1 2; do
    local started=$SECONDS status=0
    "${clock[@]}" "$@" || status=$?
    if [ "$status" -eq 0 ]; then
      echo "$what: attempt $attempt succeeded in $((SECONDS - started)) s"
      return 0
    fi
    if [ "$status" -eq 124 ] || [ "$status" -eq 137 ]; then
      echo "::warning::$what: attempt $attempt timed out after ${ATTEMPT_SECONDS} s"
    else
      echo "::warning::$what: attempt $attempt failed with exit $status after $((SECONDS - started)) s"
    fi
    # A killed apt can leave dpkg half-configured, which would fail the retry
    # for a reason that has nothing to do with the mirror.
    sudo dpkg --configure -a || true
  done
  echo "::error::$what failed twice (each attempt capped at ${ATTEMPT_SECONDS} s) — see #737"
  return 1
}

if [ "${CHROMIUM_CACHE_HIT:-}" = "true" ]; then
  echo "cache hit: installing system packages from $debs, no sources"
  shopt -s nullglob
  packages=("$debs"/*.deb)
  if [ "${#packages[@]}" -gt 0 ]; then
    # Through apt, never a bare `dpkg -i`. The set is what apt fetched on a
    # machine in exactly this package state (the key says so), and that can
    # include *upgrades* of packages the image already has: whatever the
    # archive shipped after the image was baked. An upgrade only goes in
    # cleanly in the order apt plans. On 2 Dec 2026 `dpkg -i` took the glob's
    # alphabetical order instead, unpacked libasound2-data 1.2 before
    # libasound2t64 1.2, and the data package's `Breaks: libasound2t64
    # (<< 1.2)` hit the image's 1.1: every shard that hit the cache went red,
    # on the very image the cache was saved from. apt orders the unpacks, and
    # deconfigures where it must, exactly as it did when it fetched them.
    #
    # apt is shown no sources, only this machine and the cached files, so it
    # cannot reach a mirror. A set that does not fit is refused while
    # planning, before dpkg has touched anything: a package the cache lacks is
    # an unmet dependency, --no-remove refuses taking one away, and -y without
    # --allow-downgrades refuses a cached package older than the installed one.
    # (Not --no-download: apt counts reading a local .deb as a download and
    # refuses the whole set, measured on this PR's first run.)
    # --no-install-recommends is what `install-deps` passes, so the plan is the
    # one the cache was made from.
    no_sources=$(mktemp -d)
    sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y \
      -o Dir::Etc::SourceList=/dev/null -o Dir::Etc::SourceParts="$no_sources" \
      --no-remove --no-install-recommends "${packages[@]}"
    echo "installed ${#packages[@]} cached packages"
  else
    echo "no cached packages: this image needed none"
  fi
  # A no-op when the cached browser is intact; downloads it if not.
  with_retry "browser install" pnpm exec playwright-core install chromium
  exit 0
fi

echo "cache miss: installing through apt"

# A stalled mirror is a connection that stops sending, and apt's default is to
# wait on it far longer than the attempt clock. Fail the fetch instead, so apt's
# own retries and then ours get a go. Keep what it downloads for the cache.
sudo tee /etc/apt/apt.conf.d/99-chromium-ci > /dev/null << 'EOF'
Acquire::http::Timeout "20";
Acquire::https::Timeout "20";
Acquire::Retries "2";
APT::Keep-Downloaded-Packages "true";
Binary::apt::APT::Keep-Downloaded-Packages "true";
EOF

# Start from an empty archive so what is left afterwards is exactly what this
# install fetched.
sudo apt-get clean

# As root, by absolute path: sudo resets PATH, and playwright-core then runs
# apt-get directly rather than through a sudo of its own.
with_retry --root "system packages" "$(command -v node)" node_modules/playwright-core/cli.js install-deps chromium
with_retry "browser install" pnpm exec playwright-core install chromium

mkdir -p "$debs"
shopt -s nullglob
fetched=(/var/cache/apt/archives/*.deb)
if [ "${#fetched[@]}" -gt 0 ]; then
  cp "${fetched[@]}" "$debs/"
fi
echo "kept ${#fetched[@]} packages for the cache"
