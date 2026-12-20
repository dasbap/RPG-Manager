# Security Policy

## Supported versions

Security fixes are applied to the latest version on the `main` branch. Older releases may not receive security updates.

## Reporting a vulnerability

Do not report security vulnerabilities in public issues or pull requests.

Use GitHub's private vulnerability reporting feature for this repository when it is enabled. Include:
- A description of the affected component and impact.
- Reproduction steps or a proof of concept that does not access other users' data.
- The versions, commit, and environment affected.
- Any suggested mitigation.

Please allow maintainers reasonable time to investigate and prepare a fix before public disclosure.

## Secret exposure

If a credential is exposed, revoke or rotate it immediately. Removing it from the current branch is not sufficient because it may remain in Git history, forks, logs, or artifacts.
