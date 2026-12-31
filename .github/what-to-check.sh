#!/bin/bash
# Says which checks this commit needs, as lines for $GITHUB_OUTPUT:
#   code: lint, types and unit tests   site: browser tests and Docker   updates: the scripts that install new versions
# $1: pull_request or push. $2: the branch of the pull request, or the one that was pushed.
set -euo pipefail

say() { printf 'code=%s\nsite=%s\nupdates=%s\n' "$1" "$2" "$3"; exit; }

if [ "$1" = pull_request ]; then
  # GitHub checks out the pull request as already merged: HEAD^1 is the branch it goes into, HEAD^2 the pull request.
  case $2 in
    # Every push to these is checked already. Only a merge that adds something else is new.
    milestone-0-foundations | update/* | release) if git diff --quiet HEAD^2 HEAD; then say false false false; fi ;;
  esac
  since=HEAD^1
elif [ "$2" = release ]; then
  if git merge-base --is-ancestor HEAD^2 origin/tested 2> /dev/null && git diff --quiet HEAD^2 HEAD; then say false false false; fi
  say true true true
else
  # Not since the last push: a newer push can cancel the checks of the one before it.
  since=origin/tested
  git merge-base --is-ancestor "$since" HEAD 2> /dev/null || say true true true
fi

code=false site=false updates=false
while read -r file; do
  case $file in
    docs/* | *.md) ;;
    infra/* | Dockerfile | .dockerignore | .github/*) code=true site=true updates=true ;;
    apps/mobile/*) code=true ;;
    *) code=true site=true ;;
  esac
done < <(git diff --name-only --no-renames "$since" HEAD)
say $code $site $updates
