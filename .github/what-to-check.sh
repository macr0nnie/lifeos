#!/bin/bash
# Says which checks this commit needs, as lines for $GITHUB_OUTPUT. docs/hosting.md explains the three levels.
#   code: lint, types, unit and API tests   docker: start the images, back up, restore   updates: the scripts that install new versions
#   browser: which parts of the browser tests, as a list for the job matrix ([] is none, ["critical"] the ones tagged @critical)
#   specs: test files to run besides the critical ones
# $1: pull_request or push. $2: the branch of the pull request, or the one that was pushed.
set -euo pipefail
ALL='["1/4","2/4","3/4","4/4"]'

say() { printf 'code=%s\nbrowser=%s\nspecs=%s\ndocker=%s\nupdates=%s\n' "$@"; exit; }
nothing() { say false '[]' '' false false; }
everything() { say true "$ALL" '' true true; }

if [ "$1" = pull_request ]; then
  # GitHub checks out the pull request as already merged: HEAD^1 is the branch it goes into, HEAD^2 the pull request.
  case $2 in
    # Every push to these is checked already. Only a merge that adds something else is new.
    dev | prod | milestone-0-foundations | release) if git diff --quiet HEAD^2 HEAD; then nothing; fi ;;
  esac
  since=HEAD^1
elif [ "$2" = prod ] || [ "$2" = release ]; then
  if git merge-base --is-ancestor HEAD^2 origin/tested 2> /dev/null && git diff --quiet HEAD^2 HEAD; then nothing; fi
  everything
else
  # Not since the last push: while checks run, only the newest of the pushes after it is checked next.
  since=origin/tested
  git merge-base --is-ancestor "$since" HEAD 2> /dev/null || everything
fi

code=false site=false risky=false docker=false updates=false specs=
while read -r file; do
  case $file in
    docs/* | *.md) continue ;;
    apps/mobile/*) code=true; continue ;;
  esac
  code=true site=true
  case $file in apps/web/* | packages/ui/*) specs+=" e2e/screens.spec.ts" ;; esac # one shared style can change every page
  case $file in
    infra/* | Dockerfile | .dockerignore | .github/*) docker=true updates=true ;;
    # Who can sign in and see what, and the database: always everything.
    apps/api/src/auth/* | apps/api/src/account/* | apps/api/src/common/* | apps/api/src/connections/secret.ts | apps/api/src/mobile/mobile-auth.ts | \
    apps/web/app/login/* | 'apps/web/app/(app)/settings/account/'* | 'apps/web/app/(app)/settings/people/'* | packages/db/* | pnpm-lock.yaml) risky=true ;;
    apps/api/src/*/*) ;;
    apps/api/src/*) risky=true ;; # how the API starts, with its guards
    apps/web/e2e/*.spec.ts) [ ! -e "$file" ] || specs+=" ${file#apps/web/}" ;;
    # A page brings its own tests: money/ has e2e/money*.spec.ts.
    'apps/web/app/(app)/'*)
      page=${file#'apps/web/app/(app)/'}
      [[ $page = */* ]] || page=home/
      for spec in apps/web/e2e/"${page%%/*}"*.spec.ts; do [ ! -e "$spec" ] || specs+=" ${spec#apps/web/}"; done ;;
  esac
done < <(git -c core.quotePath=false diff --name-only --no-renames "$since" HEAD)

browser='[]'
if [ $site = true ]; then
  browser='["critical"]'
  if [ $risky = true ] || [ "$1" = push ]; then browser=$ALL docker=true specs=; fi
fi
say $code "$browser" "$(tr ' ' '\n' <<< "$specs" | sort -u | xargs)" $docker $updates
