#!/usr/bin/env bash
# Brings this blog up to date with blog-md (https://github.com/nickjhouse/blog-md).
# Run by .github/workflows/update-from-blog-md.yml once a day and on demand
# (Actions → "Update from blog-md" → Run workflow). Lives here rather than in
# the workflow file so that fixes to it arrive with the updates themselves.
#
# A copy made by the "Deploy to Cloudflare" button is a fresh repository with
# no git history in common with blog-md. On the first run this script finds the
# blog-md version the copy was made from; after that, the version the site is
# on is kept in .github/blog-md-version. Each update is a three-way merge
# between that version, the latest blog-md and your branch, so your own edits
# (and the names and IDs Cloudflare wrote into wrangler.jsonc) are kept.
#
# Settings (all optional), under Settings → Secrets and variables → Actions:
#   Variable BLOG_MD_UPDATES  auto (default): merge into your main branch, and
#                             Cloudflare redeploys the site.
#                             pull-request: open a pull request to review first.
#                             off: do nothing.
#   Secret   SYNC_TOKEN       Only needed if you want updates to blog-md's own
#                             .github/workflows files applied for you (GitHub's
#                             built-in token isn't allowed to change them).
#
# Needs: git, gh (preinstalled on GitHub's runners), GH_TOKEN, GITHUB_REPOSITORY.
set -euo pipefail

UPSTREAM="${UPSTREAM:-https://github.com/nickjhouse/blog-md.git}"
UPSTREAM_BRANCH="${UPSTREAM_BRANCH:-main}"
UPSTREAM_WEB="${UPSTREAM%.git}"
MODE="${BLOG_MD_UPDATES:-auto}"
SYNC_BRANCH="${SYNC_BRANCH:-sync/blog-md}"
HAS_SYNC_TOKEN="${HAS_SYNC_TOKEN:-false}"
REPO="${GITHUB_REPOSITORY:?}"
BASE="${DEFAULT_BRANCH:-main}"
# Files the Deploy button fills in with your own names and IDs (and this
# workflow, in case you changed its schedule or mode). When blog-md and your
# copy change the same lines, your lines win; other lines still update.
KEEP_OURS=(wrangler.jsonc public/brand/icon.svg .github/workflows/update-from-blog-md.yml)
# Files that always follow blog-md: this updater itself. (A site may have
# added its own copy before blog-md changed it, which would otherwise clash.)
TAKE_THEIRS=(scripts/update-from-blog-md.sh)

ISSUE_STUCK="blog-md update needs a hand"
ISSUE_WORKFLOWS="blog-md changed its GitHub workflow files"

case "$MODE" in
  off) echo "BLOG_MD_UPDATES is off. Nothing to do."; exit 0 ;;
  auto|pull-request) ;;
  *) echo "::error::BLOG_MD_UPDATES must be auto, pull-request or off (got '$MODE')."; exit 1 ;;
esac

if [ "$REPO" = "nickjhouse/blog-md" ]; then
  echo "This is blog-md itself. Nothing to do."; exit 0
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# ---- GitHub helpers (REST only) ------------------------------------------------

# Number of the open issue with this exact title, or empty.
find_issue() {
  gh api "repos/$REPO/issues?state=open&per_page=100" \
    --jq ".[] | select(.pull_request == null and .title == \"$1\") | .number" | head -n1
}

# Open an issue with this title and body file, or refresh the open one. If
# GitHub refuses, put the message in the run log and fail the run, so it shows
# as a red X (and GitHub emails the owner) instead of passing silently.
upsert_issue() {
  local title="$1" body_file="$2" n
  if n=$(find_issue "$title") && {
    if [ -n "$n" ]; then
      gh api -X PATCH "repos/$REPO/issues/$n" -F "body=@$body_file" >/dev/null && echo "Updated issue #$n: $title"
    else
      gh api "repos/$REPO/issues" -f "title=$title" -F "body=@$body_file" --jq '"Opened issue #\(.number): \(.title)"'
    fi
  }; then
    return 0
  fi
  echo "::error::Couldn't open the issue \"$title\". If this repository has a SYNC_TOKEN secret, give that token Issues: read and write (or delete the secret). The issue would have said:"
  cat "$body_file"
  exit 1
}

close_issue() {
  local n
  n=$(find_issue "$1")
  [ -z "$n" ] && return 0
  gh api "repos/$REPO/issues/$n/comments" -f "body=$2" >/dev/null || return 0
  gh api -X PATCH "repos/$REPO/issues/$n" -f state=closed >/dev/null || return 0
  echo "Closed issue #$n: $1"
}

# ---- Fetch blog-md --------------------------------------------------------------

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git remote remove upstream 2>/dev/null || true
git remote add upstream "$UPSTREAM"
git fetch --no-tags --quiet upstream "$UPSTREAM_BRANCH"
UP="upstream/$UPSTREAM_BRANCH"
up_sha=$(git rev-parse "$UP")

git checkout --quiet -B blog-md-update "origin/$BASE"

# ---- Which blog-md version is this site on? ------------------------------------
#
# Updates land as ONE ordinary commit on top of your branch, never as a merge
# of blog-md's history: GitHub's built-in token refuses any push that carries
# commits touching .github/workflows, and blog-md's history has those. So the
# blog-md version the site is on is written down in VERSION_FILE instead.

VERSION_FILE=.github/blog-md-version
base=""
if [ -f "$VERSION_FILE" ]; then
  base=$(tr -d '[:space:]' <"$VERSION_FILE")
  if ! git cat-file -e "$base^{commit}" 2>/dev/null; then
    git fetch --no-tags --quiet upstream "$base" 2>/dev/null || base=""
  fi
  [ -n "$base" ] && echo "This site is on blog-md ${base:0:7} ($VERSION_FILE)."
fi
if [ -z "$base" ] && base=$(git merge-base HEAD "$UP" 2>/dev/null); then
  echo "This site shares history with blog-md; last common commit ${base:0:7}."
fi
if [ -z "$base" ]; then
  # A Deploy-button copy: a fresh repository whose first commit is blog-md as
  # it was that day, plus Cloudflare's names and IDs in wrangler.jsonc. Find
  # the blog-md commit that first commit matches best.
  root=$(git rev-list --max-parents=0 HEAD | tail -n1)
  bestn=999999
  # Newest first, so on a tie the newer blog-md commit wins.
  for c in $(git rev-list --max-count=500 "$UP"); do
    n=$(git diff --name-only "$c" "$root" | wc -l)
    if [ "$n" -lt "$bestn" ]; then base=$c bestn=$n; fi
    [ "$n" -eq 0 ] && break
  done
  echo "First update for this copy. Closest blog-md version: ${base:0:7} ($bestn file(s) differ)."
  if [ -z "$base" ] || [ "$bestn" -gt 25 ]; then
    {
      echo "The daily update from [blog-md]($UPSTREAM_WEB) couldn't work out which version of blog-md this site was copied from, so it hasn't changed anything. Your site keeps running as it is."
      echo
      echo "Ask for help in [blog-md's issues]($UPSTREAM_WEB/issues) and mention this message."
    } >"$tmp/body.md"
    upsert_issue "$ISSUE_STUCK" "$tmp/body.md"
    exit 0
  fi
fi

count=$(git rev-list --count --no-merges "$base..$UP")
if [ "$count" = "0" ]; then
  echo "Already up to date with blog-md."
  close_issue "$ISSUE_STUCK" "Up to date with blog-md again, so this no longer needs anything from you." || true
  exit 0
fi
echo "blog-md has $count new commit(s) since ${base:0:7}."

# ---- Merge (in memory; the working tree isn't touched) -------------------------

set +e
git merge-tree --write-tree --merge-base="$base" HEAD "$UP" >"$tmp/merge.out"
status=$?
set -e
if [ "$status" -gt 1 ]; then cat "$tmp/merge.out"; exit "$status"; fi
tree=$(head -n1 "$tmp/merge.out")

export GIT_INDEX_FILE="$tmp/index"
git read-tree "$tree"

# Field of the conflicted-file line for (stage, path): 1 mode, 2 object.
stage_field() {
  awk -F'\t' -v s="$1" -v f="$2" -v k="$3" '{ split($1, a, " ") } a[3] == s && $2 == f { print a[k] }' "$tmp/stages"
}

stuck=()
if [ "$status" -eq 1 ]; then
  # Conflicted file info: "<mode> <object> <stage>\t<path>" lines after the
  # tree id, up to the first blank line.
  awk 'NR > 1 && /^$/ { exit } NR > 1' "$tmp/merge.out" >"$tmp/stages"
  while IFS= read -r f; do
    [ -z "$f" ] && continue
    # Workflow files are put back as they were further down.
    if [ "$HAS_SYNC_TOKEN" != "true" ] && [[ "$f" == .github/workflows/* ]]; then continue; fi
    keep=false theirs=false
    for k in "${KEEP_OURS[@]}"; do [ "$f" = "$k" ] && keep=true; done
    for k in "${TAKE_THEIRS[@]}"; do [ "$f" = "$k" ] && theirs=true; done
    o=$(stage_field 2 "$f" 2) t=$(stage_field 3 "$f" 2) b=$(stage_field 1 "$f" 2) m=$(stage_field 2 "$f" 1)
    if $theirs && [ -n "$t" ]; then
      git update-index --cacheinfo "$(stage_field 3 "$f" 1),$t,$f"
      echo "Took blog-md's version of $f."
    elif $keep && [ -n "$o" ] && [ -n "$t" ]; then
      git cat-file blob "$o" >"$tmp/ours"
      git cat-file blob "$t" >"$tmp/theirs"
      if [ -n "$b" ]; then git cat-file blob "$b" >"$tmp/base"; else : >"$tmp/base"; fi
      git merge-file --ours "$tmp/ours" "$tmp/base" "$tmp/theirs" || true
      git update-index --cacheinfo "$m,$(git hash-object -w "$tmp/ours"),$f"
      echo "Kept this site's lines where both sides changed $f."
    else
      stuck+=("$f")
    fi
  done < <(awk -F'\t' '{ print $2 }' "$tmp/stages" | sort -u)
fi

if [ "${#stuck[@]}" -gt 0 ]; then
  unset GIT_INDEX_FILE
  {
    echo "blog-md has $count new update(s), but they change the same lines as edits made in this repository, so they couldn't be applied automatically. Your site keeps running as it is."
    echo
    echo "Files where someone needs to choose between the two versions:"
    echo
    for f in "${stuck[@]}"; do echo "- \`$f\`"; done
    echo
    echo "**To fix it**, undo your own changes to those files so they match [blog-md's version]($UPSTREAM_WEB/tree/$base) again, then run **Actions → Update from blog-md → Run workflow**. Or ask for help in [blog-md's issues]($UPSTREAM_WEB/issues)."
    echo
    echo "This issue closes itself once an update goes through."
  } >"$tmp/body.md"
  upsert_issue "$ISSUE_STUCK" "$tmp/body.md"
  exit 0
fi

# GitHub's built-in token can't change files in .github/workflows. Leave those
# as they are and say so, so the rest of the update still goes through.
workflow_changes=()
if [ "$HAS_SYNC_TOKEN" != "true" ]; then
  mapfile -t workflow_changes < <(git diff --cached --name-only HEAD -- .github/workflows)
  for f in "${workflow_changes[@]}"; do
    if git cat-file -e "HEAD:$f" 2>/dev/null; then
      git update-index --cacheinfo "$(git ls-tree HEAD -- "$f" | awk '{ print $1 "," $3 }'),$f"
    else
      git update-index --force-remove -- "$f"
    fi
  done
fi

mapfile -t new_migrations < <(git diff --cached --name-only --diff-filter=A HEAD -- 'supabase/migrations/*.sql' | sort)

echo "$up_sha" >"$tmp/version"
git update-index --add --cacheinfo "100644,$(git hash-object -w "$tmp/version"),$VERSION_FILE"
tree=$(git write-tree)
unset GIT_INDEX_FILE

commit=$(git commit-tree "$tree" -p HEAD -m "Update from blog-md (${up_sha:0:7}, $count new commit(s))

$UPSTREAM_WEB/compare/$base...$up_sha")
git reset --quiet --hard "$commit"

# ---- Write up what the update needs from you -----------------------------------

{
  echo "Brings in $count new commit(s) from [blog-md]($UPSTREAM_WEB/commits/$UPSTREAM_BRANCH), up to [\`${up_sha:0:7}\`]($UPSTREAM_WEB/commit/$up_sha)."
  if [ "${#new_migrations[@]}" -gt 0 ]; then
    echo
    echo "### Database update to run in Supabase"
    echo
    echo "This update adds database changes. The site keeps working without them, but the new features that need them stay off until they're applied."
    echo
    echo "**Easiest:** once the site has redeployed, open your blog's admin. A banner at the top offers **Update database**: click it, sign in to Supabase, done. (Admin → Updates shows the same.)"
    echo
    echo "**Or by hand:** open your project in the [Supabase dashboard](https://supabase.com/dashboard), go to **SQL Editor**, and for each file below, in order, start a new query, paste the SQL and click **Run**. Running one twice does no harm."
    for m in "${new_migrations[@]}"; do
      echo
      echo "<details><summary><code>$(basename "$m")</code></summary>"
      echo
      echo '```sql'
      git show "HEAD:$m"
      echo '```'
      echo
      echo "</details>"
    done
  fi
} >"$tmp/summary.md"

# ---- Deliver ---------------------------------------------------------------------

if [ "$MODE" = "auto" ]; then
  if ! git push --quiet origin "HEAD:$BASE"; then
    echo "::error::Couldn't push to $BASE. If the branch is protected, set the Actions variable BLOG_MD_UPDATES to pull-request."
    exit 1
  fi
  echo "Merged into $BASE. Cloudflare redeploys the site from here."
  close_issue "$ISSUE_STUCK" "The latest blog-md update went through, so this no longer needs anything from you." || true
  if [ "${#new_migrations[@]}" -gt 0 ]; then
    names=$(for m in "${new_migrations[@]}"; do basename "$m" .sql; done | paste -sd, - | sed 's/,/, /g')
    { echo "Your site was just updated from blog-md."; echo; cat "$tmp/summary.md"; echo; echo "Close this issue once the database is updated."; } >"$tmp/body.md"
    upsert_issue "Run the database update for blog-md ($names)" "$tmp/body.md"
  fi
else
  git push --quiet --force origin "HEAD:refs/heads/$SYNC_BRANCH"
  echo "Pushed the update to $SYNC_BRANCH."
  { cat "$tmp/summary.md"; echo; echo "Opened by \`scripts/update-from-blog-md.sh\`. Merging redeploys the site."; } >"$tmp/body.md"
  owner="${REPO%%/*}"
  open=$(gh api "repos/$REPO/pulls?state=open&head=$owner:$SYNC_BRANCH" --jq '.[0].number // empty')
  if [ -n "$open" ]; then
    gh api -X PATCH "repos/$REPO/pulls/$open" -F "body=@$tmp/body.md" >/dev/null
    echo "Updated pull request #$open."
  elif ! gh api "repos/$REPO/pulls" -f title="Update from blog-md" -f head="$SYNC_BRANCH" -f base="$BASE" \
         -F "body=@$tmp/body.md" --jq '"Opened pull request #\(.number)."'; then
    {
      echo "An update from blog-md is ready on the \`$SYNC_BRANCH\` branch, but GitHub didn't let this workflow open a pull request for it."
      echo
      echo "Turn on **Settings → Actions → General → Allow GitHub Actions to create and approve pull requests**, or [open the pull request yourself](https://github.com/$REPO/compare/$BASE...$SYNC_BRANCH)."
    } >"$tmp/stuck.md"
    upsert_issue "$ISSUE_STUCK" "$tmp/stuck.md"
    exit 0
  fi
  close_issue "$ISSUE_STUCK" "The latest blog-md update is in a pull request now." || true
fi

if [ "${#workflow_changes[@]}" -gt 0 ]; then
  {
    echo "blog-md updated these GitHub workflow files, which the update couldn't apply because GitHub's built-in token isn't allowed to change workflows. Everything else in the update was applied."
    echo
    for f in "${workflow_changes[@]}"; do echo "- [\`$f\`]($UPSTREAM_WEB/blob/$up_sha/$f)"; done
    echo
    echo "To apply them: open each link, copy the file's contents, and paste them over the same file in this repository (open it here on GitHub, click the pencil, paste, and commit). Or add a \`SYNC_TOKEN\` secret (see the top of \`.github/workflows/update-from-blog-md.yml\`) and future updates will include these files."
  } >"$tmp/body.md"
  upsert_issue "$ISSUE_WORKFLOWS" "$tmp/body.md"
fi
