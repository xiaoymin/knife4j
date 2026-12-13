#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mvn -q test-compile dependency:build-classpath -Dmdep.outputFile=target/preview-classpath
KNIFE4J_PREVIEW_PASSWORD=${KNIFE4J_PREVIEW_PASSWORD:-$(openssl rand -hex 12)}
export KNIFE4J_PREVIEW_PASSWORD
node preview/mock.mjs &
mock_pid=$!
java_pid=
stop() {
  kill "$mock_pid" 2>/dev/null || true
  if [ -n "$java_pid" ]; then kill "$java_pid" 2>/dev/null || true; fi
}
trap stop EXIT
trap 'exit 130' INT TERM
sleep 1
kill -0 "$mock_pid"
echo "http://localhost:3108/doc-mcp.html   preview / $KNIFE4J_PREVIEW_PASSWORD"
java -cp "target/test-classes:target/classes:$(cat target/preview-classpath)" preview.McpPreview --spring.config.location=file:preview/application.yml &
java_pid=$!
wait "$java_pid"
