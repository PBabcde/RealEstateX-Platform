---
name: Disposable PostgreSQL sockets
description: A sandbox-specific requirement for local temporary PostgreSQL test clusters.
---

Disposable PostgreSQL clusters in this workspace need an explicit Unix socket directory. The default `/run/postgresql` may not exist even when the server binaries are installed.

**Why:** a temporary server can start successfully, but clients fail to connect if PostgreSQL tries to create its socket in the absent default directory.

**How to apply:** create a `socket` directory inside the temporary cluster directory and pass it with PostgreSQL's `-k` option; keep the cluster and socket under the disposable test directory.
