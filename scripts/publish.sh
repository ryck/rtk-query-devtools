#!/usr/bin/env bash
# The Release workflow's publish step, run by changesets/action once the
# "Version Packages" PR is merged.
#
# Publishes with npm rather than `changeset publish`, which goes through
# `pnpm publish`. npm's CLI authenticates through npm trusted publishing
# (GitHub's OIDC token, no stored secret) and is documented to; pnpm's support
# isn't, and the 0.6.0 release showed `pnpm publish` exiting 0 without
# uploading anything, which changesets then reported as a success.
#
# `changeset git-tag` then creates the git tag and reports it to
# changesets/action, which pushes it and creates the GitHub release.
set -euo pipefail

pkg=packages/core
name=$(node -p "require('./$pkg/package.json').name")
version=$(node -p "require('./$pkg/package.json').version")

# Whether the registry has this version, asked fresh rather than from cache.
on_npm() {
  [ -n "$(npm view "$name@$version" version --prefer-online 2>/dev/null)" ]
}

# This step runs on every push to main without pending changesets, so most
# runs find the version already published.
if on_npm; then
  echo "$name@$version is already on npm"
else
  # Provenance and public access come from publishConfig in package.json.
  (cd "$pkg" && npm publish)
  # Fail the run if the registry doesn't have it, rather than trusting an exit
  # code again. A new version can take a minute or two to show up.
  published=
  for _ in $(seq 12); do
    if on_npm; then
      published=1
      break
    fi
    sleep 10
  done
  if [ -z "$published" ]; then
    echo "npm publish exited 0, but $name@$version isn't on the registry" >&2
    exit 1
  fi
  echo "Published $name@$version"
fi

pnpm changeset git-tag
