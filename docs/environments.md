# Branches, sites and Docker on one page

```mermaid
flowchart LR
  feature["feature/…, fix/…"] -- "pull request, short checks" --> dev
  dev -- "all checks pass: moves by itself" --> stage
  dev -- "you merge: a release, v1.x" --> prod
  feature -. "you start it" .-> D["Dev<br>localhost:3001"]
  stage -- "within 15 minutes" --> T["Test<br>Tailscale address :8443"]
  prod -- "within 15 minutes" --> L["Live<br>Tailscale address"]
  prod -- "every night" --> F["Friends<br>Oracle server"]
```

| Site | Branch | Runs on | In Docker | Data |
|---|---|---|---|---|
| Dev | Any | The laptop | `lifeos-dev` | Made up |
| Test | `stage` | The laptop | `lifeos-test` | A copy of live, without the connected accounts |
| Live | `prod` | The laptop | `lifeos-live` | Real |
| Friends | `prod` | The Oracle server | `lifeos` | Their own |

- **In Docker Desktop** each site is one group with a `web`, `api`, `db` and `backup` container, such as `lifeos-live-web-1`. Their images are named
  the same way (`lifeos-live-web`). An image tagged `before` is the previous version, kept for going back.
- **The data is not in Docker.** It is in `infra/data` of each site's own folder, so deleting a container or an image loses nothing.
- **Which site and version am I looking at?** At the bottom of Settings.
- **`release` and `tested`** are the old names of `prod` and `stage`. GitHub moves them along for sites that still look at them. Don't merge into them.

**Release:** open a [pull request from `dev` into `prod`](https://github.com/macr0nnie/lifeos/compare/prod...dev) and merge it with *Create a merge commit*.
Each site then makes a backup, installs the new version, checks itself and goes back if it doesn't start.

**The images** are built once, by GitHub, after a merge into `dev`. Sign-in, private data, sync, backups and updates are tested in them, and only then
can the sites download them: the laptop and the Oracle server run exactly what was tested. If a download fails, a site builds the version itself.
They are listed under [Packages](https://github.com/macr0nnie?tab=packages&repo_name=lifeos).

**Undo:** on the merged release pull request, choose **Revert** and merge that into `prod`. Details, and what to do when the database changed, are in
[hosting.md](hosting.md), "Releasing a feature".

**Once, on a laptop where the live site is still called `lifeos` in Docker:** `bash infra/name-live-site.sh` in the live site's folder. It makes a backup
first, and LifeOS is away for about a minute.
