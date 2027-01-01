# Replay a trace in two OTLP/HTTP JSON batches

A fictional lantern archivist declares two calls, `read_card` and `stamp_card`. Only the first has a recorded execution, and that span arrives in a later batch. These files are static evidence, not instructions to a model or a tool.

**What this exercises:** an actual import into a disposable local Branchlight project. For a read-only check with no database writes, use the project's import preflight at `/preflight` or run the offline fixture test below instead. Raw uploads (such as the `/learn` example) finalize immediately; OTLP batches do not.

## 1. Choose a disposable project

Follow the [local setup](../../README.md#local-setup) and sign in to the console on your own loopback instance. Create a fresh project, open **Setup**, and copy its ingest key when it is shown. Use that key only for this exercise. It is shown once, **not** limited to one request. Do not rotate an existing project's key to follow this guide.

Open **Bash** in the repository root. Supply the port on which your disposable instance is listening (for example, `3000`). The destination below is always `127.0.0.1`; you do not need an exporter, hosted service or model credentials. The prompt keeps the key out of shell history; leave shell tracing off.

```bash
set +x
read -rp 'Local Branchlight port: ' BL_PORT
read -rsp 'Disposable project ingest key: ' BL_KEY
printf '\n'

post_batch() {
  [[ $BL_PORT =~ ^[0-9]{1,5}$ && -n $BL_KEY ]] || {
    printf '%s\n' 'A numeric local port and a project key are required.' >&2
    return 1
  }
  printf 'Authorization: Bearer %s\n' "$BL_KEY" |
    curl --disable --noproxy '*' --silent --show-error \
      --header @- --header 'Content-Type: application/json' \
      --data-binary "@examples/otlp-split/$1" --write-out '\nHTTP %{http_code}\n' \
      "http://127.0.0.1:$BL_PORT/api/ingest/otlp"
}
```

## 2. Send the declaration, then the evidence

```bash
post_batch 01-declarations.json
```

Expect `{}` and HTTP 200. In **Runs**, refresh and open the trace starting with `f17c71`. It is **pending**: two nodes (an agent and a chat decision) and zero missing-call warnings. Select **chat lantern archivist** in the tree to see both unresolved declarations under **Declared tool calls**. A successful export does not mean the trace is complete.

```bash
post_batch 02-execution.json
post_batch 02-execution.json   # intentional retry of the exact same file
```

Both requests should return `{}` and HTTP 200. Refresh the Runs list and reopen the trace. There is still **one pending run**, now with **three distinct nodes**. Select the chat decision again: `read_card` shows **Observed attempt** for the matching call ID `call-read`; `stamp_card` stays unresolved. Re-sending the same trace ID and span ID did not create a second tool span.

## 3. Finalize only after both batches

Open the pending trace and select **Finalize run**. The tree still has three nodes. `read_card` remains paired, while `stamp_card` now has one missing-execution warning: no matching span was recorded, **not** proof that the tool never ran.

```bash
post_batch 02-execution.json   # now expect HTTP 409, error code: finalized
unset BL_KEY BL_PORT
unset -f post_batch
```

Replay uses fixed IDs intentionally. Use a fresh disposable project for another run, or delete only this sample run in the disposable project first. When finished, discard the disposable local environment or revoke its key; clearing the shell variable does not revoke a key.

**Offline check:** from the repository root, `node --test tests/otlp-split-example.test.mjs` loads these exact files and checks their relationships and verdicts with Branchlight's parser. It makes no HTTP requests and does not test database persistence.
