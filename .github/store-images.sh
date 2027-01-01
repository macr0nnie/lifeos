#!/bin/bash
# Stores the images built on this machine under the code they came from and the kind of processor.
set -euo pipefail
echo "$GH_TOKEN" | docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin
for s in web api backup; do
  image=ghcr.io/macr0nnie/lifeos-$s:$(git rev-parse 'HEAD^{tree}')-$(dpkg --print-architecture)
  docker tag "lifeos-$s" "$image" && docker push -q "$image"
done
