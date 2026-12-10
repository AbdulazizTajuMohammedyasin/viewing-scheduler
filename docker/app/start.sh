#!/bin/sh
# Starts the Next.js server in the `app` container.
#
# Takes only the anon key (public by design) from this clone's generated
# secrets. The other secrets in the file, such as the service-role key, are not
# read and never enter the server's environment.
set -eu

SECRETS_FILE=/run/stack-secrets/stack.env

anon_key=$(sed -n 's/^ANON_KEY=//p' "$SECRETS_FILE")
if [ -z "$anon_key" ]; then
  echo "ERROR: ANON_KEY not found in $SECRETS_FILE." >&2
  exit 1
fi
export SUPABASE_ANON_KEY="$anon_key"
unset anon_key

# Docker sets HOSTNAME to the container id; the server must listen on all interfaces.
export HOSTNAME=0.0.0.0
exec node server.js
