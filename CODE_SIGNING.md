# Code signing policy

> **Status:** releases are not signed yet. SignPath Foundation turned down the first application
> because the project is new; it will apply again once Laneboard is more widely used
> ([#7](https://github.com/illbrain/laneboard/issues/7)). This policy is what applies from the
> first signed release on.

Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by
[SignPath Foundation](https://signpath.org/).

Only `Laneboard.exe` is signed: the app built from this repository's source by GitHub Actions
(`.github/workflows/release.yml`), for each release, and nothing built elsewhere. The signature shows
that the exe you downloaded is the one this repository's workflow made.

## Team

Laneboard is one person's project.

| Role | Who | What they do |
|---|---|---|
| Author | [@illbrain](https://github.com/illbrain) | Writes and changes the source. |
| Reviewer | [@illbrain](https://github.com/illbrain) | Reviews every pull request, including ones from others and from Dependabot, before it is merged. `main` only takes reviewed pull requests with green checks. |
| Approver | [@illbrain](https://github.com/illbrain) | Approves each signing request in SignPath, after checking that it comes from a release tag of this repository. |

Pull requests are written with help from an AI assistant (Claude Code), marked `Co-Authored-By`
in each commit; a person reviews and merges every one. Everyone with access to the repository or
to SignPath uses multi-factor authentication.

## Privacy

Laneboard keeps all its data on your computer and has no accounts, analytics, or telemetry. It
reaches other systems only in these cases:

- **Update check:** once a day at start, Laneboard asks GitHub
  (`api.github.com/repos/illbrain/laneboard/releases/latest`) for its latest version. The request
  carries the app's version in its user agent and nothing else about you or your data. Turn it off
  in *Settings › General › Check for updates*. GitHub's own
  [privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement)
  applies to the request.
- **Updating:** when you click *Update and restart*, Laneboard downloads the new release from
  GitHub.
- **Links:** web and mail links in your notes open in your browser or mail program when you click
  them.

## Reporting

Found a signed file that this repository didn't build, or a security problem? See
[SECURITY.md](SECURITY.md).
