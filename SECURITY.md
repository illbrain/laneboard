# Security

Laneboard keeps your data on your own computer: no accounts, no server, no analytics. It only goes
online when you open a link from your notes.

## Reporting a vulnerability

Please don't open a public issue. Report it privately through
[GitHub's private vulnerability reporting](https://github.com/illbrain/laneboard/security/advisories/new)
(Security tab › "Report a vulnerability"). Say what you found, how to reproduce it, and which
version you used (Settings › About).

You'll get an answer within a week. Once it's fixed, a release goes out and the advisory is
published, with credit if you want it.

## Supported versions

Only the latest release gets fixes. Laneboard is a single portable exe: replace it with the new one,
and your data in `%APPDATA%\Laneboard` stays as it is.

## What counts

In scope: the app (`Laneboard.exe`), its command and MCP server, and the release builds on GitHub.
For example:
- a note, import file, or backup that runs code or reaches files outside Laneboard's folder;
- an agent getting around the rules (deleting over MCP, say);
- a release exe that wasn't built from this repository.

Out of scope: someone who can already run programs as you on your computer. They can read
`%APPDATA%\Laneboard` directly.
