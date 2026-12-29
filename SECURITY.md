# Security and privacy

The default launcher supports one trusted user on a local machine. It binds the host port to 127.0.0.1. In Docker, the process listens on the container network. Keep that network private, use a local Docker engine, and do not attach other containers or expose ports externally. Local mode has no user authentication. Local processes can read and modify data. Keep it off shared hosts, reverse proxies and public networks.

Site mode is a separate trust boundary for a private API. It requires a bearer token and checks the actual worker and publisher peer addresses. Do not expose it directly to browsers. Provide a trusted authentication proxy, restrict service ports and use protected transport. Use a dedicated state directory, keep configuration outside the checkout and never share service tokens with browser code. MySQL requires verified TLS and a dedicated schema. Back up the independent Agent catalog with the database.

- Use a separate data directory for each trust boundary. Back up the entire workspace with the service stopped. Treat the database, WAL, attachments and backups as sensitive.
- Only point knowledgeDir at a trusted, stable directory of shareable project notes. Other local processes can read those notes. Keep secrets and untrusted writable paths outside it.
- Task JSON contains the brief, acceptance text, design and any pinned Agent definition. Review the payload before sharing it with a program or remote workflow. Execution and Git access use local authority. Choose trusted executables, repositories and isolated sandboxes.
- Observation exports contain project and Agent identifiers, run references, timestamps, delivery numbers and session fingerprints. These can be linked across exports. Review files before sharing.
- Keep credentials outside the checkout with owner-only permissions. Use HTTPS for remote workflow connections. Disable access for compromised credentials, rotate them and inspect prior executions.

For suspected vulnerabilities use the hosting platform's private vulnerability report or a private contact with a maintainer. Include the release version, platform and a minimal synthetic example. Avoid publishing credentials, personal notes, task databases or live endpoints.
