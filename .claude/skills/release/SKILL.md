---
name: release
description: Publish a new version of the plugin as a GitHub release
argument-hint: "[version]"
disable-model-invocation: true
---

# Release

Requested version: "$ARGUMENTS" (if empty, step 1 picks it).

Users install what this publishes, so each step is a gate: go on only when its **Done when** holds. Otherwise stop and say what is missing. `X.Y.Z` stands for the version, and its tag is `vX.Y.Z`.

## 1. Pick the version

Note the current branch, then run:

```sh
git fetch origin --tags
git status --short
git show origin/main:kiosk-satellite-plugin.json | jq -r .version
gh release list
git ls-remote --tags origin
```

If the working folder has open changes, show them and ask what to do with them.

A version is used up once it has a release or a tag. A tag outlives its deleted release, and publishing under it again would package the old commit.

- **The manifest's version is not used up:** release that one and skip step 2, unless another version was requested.
- **It is used up:** take the requested version. Without one, or if that is used up too, suggest the next from the commits since the last release and ask.

**Done when** the working folder is clean and the version is settled and not used up.

## 2. Raise the version

1. `git switch -c release-X.Y.Z origin/main`
2. Set `version` in `kiosk-satellite-plugin.json`, the only place that holds it. If the card uses newer Kiosk Satellite features since the last release, check that `minAppVersion` and the version in the README were raised too.
3. Run `node --test`.
4. Commit as `Plugin: version X.Y.Z`, push and open a pull request.
5. Run `gh pr checks --watch`. Right after the push it can fail because no check is reported yet: try again after a few seconds.
6. Ask the user to merge the pull request.

**Done when** `gh pr view release-X.Y.Z --json state` says `MERGED`.

## 3. Test the release commit

```sh
git fetch origin
git switch --detach origin/main
node --test
python3 tools/build.py
git rev-parse HEAD
```

This hash is the **release commit**. Ask the user whether they tried `dist/tape-player-X.Y.Z.zip` on a real kiosk, through **Plugin Manager > Developer Tools > Install from ZIP**. Publishing without that is their choice.

**Done when** the tests pass, the manifest in the release commit says `X.Y.Z`, and the user has answered.

## 4. Publish

Write the release notes from every commit since the last release, or from the whole history for the first one. They are for people who use the card: what looks or works differently for them.

Show the version, the release commit and the notes, and ask whether to publish. After a clear yes, save the notes to a temporary file outside the repository.

Check that `git ls-remote --tags origin refs/tags/vX.Y.Z` prints nothing: with an existing tag, GitHub ignores `--target`. If it prints a tag, go back to step 1. Otherwise run:

```sh
gh release create vX.Y.Z --target <release commit> --title "X.Y.Z" --notes-file <file>
```

**Done when** the command prints the link to the release.

## 5. Check what users get

Publishing starts `build.yml`, which attaches the package. Its run can take a few seconds to show up; take the one for `vX.Y.Z`.

```sh
gh run list --workflow build.yml --limit 3
gh run watch <run id> --exit-status
gh release view vX.Y.Z --json url,assets --jq '.url, .assets[].name'
```

If the run fails, read `gh run view <run id> --log-failed`:

- **A passing fault, such as the network:** `gh run rerun <run id> --failed`.
- **The code needs a fix:** the tag keeps the release commit, so the fix needs a new version. Ask the user what to do with the broken release.

**Done when** the release has `tape-player-X.Y.Z.zip`, `tape-player-X.Y.Z.zip.sha256` and `kiosk-satellite-plugin.json`. Then switch back to the branch from step 1 and give the user the link.
