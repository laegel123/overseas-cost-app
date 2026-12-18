#!/usr/bin/env bash
#
# 자동 갱신 결과를 PR 로 연다 — refresh-*.yml 의 `Create PR for …` step 이 부른다 (ADR-112).
#
# GitHub 일시 오류로 push·PR 생성·라벨 중 하나가 실패하면 30초, 60초 기다려 최대 3번 시도한다.
# 커밋은 한 번만 만들고, 이미 push 된 브랜치와 이미 열린 PR 은 그대로 쓰므로 다시 해도 PR 은 하나다.
# 3번 모두 실패하면 exit 1 — 워크플로가 실패로 끝난다.
#
# 환경변수: GH_TOKEN BRANCH COMMIT_MESSAGE TITLE BODY LABEL (GITHUB_* 는 Actions 기본값)
set -euo pipefail

git checkout -b "$BRANCH"
git add data/cities/ data/all.json data/seed/all.json
git commit -m "$COMMIT_MESSAGE"

open_pr() {
  local pr
  # 브랜치 이름에 run_id 가 있어 이 실행만 쓴다. --force 는 같은 실행을 Re-run 했을 때 앞선 커밋을 바꾸기 위한 것.
  git push --force origin "HEAD:refs/heads/$BRANCH" || return 1
  pr=$(gh pr list --head "$BRANCH" --state open --json number --jq '.[0].number // empty') || return 1
  if [ -z "$pr" ]; then
    pr=$(gh pr create --base "$GITHUB_REF_NAME" --head "$BRANCH" --title "$TITLE" --body "$BODY") || return 1
  fi
  # gh pr create 는 번호가 아니라 URL 을 돌려준다 — 마지막 조각이 번호.
  gh api --silent "repos/$GITHUB_REPOSITORY/issues/${pr##*/}/labels" -f "labels[]=$LABEL" || return 1
  echo "PR: $pr"
}

for attempt in 1 2 3; do
  if open_pr; then exit 0; fi
  if [ "$attempt" -lt 3 ]; then
    echo "::warning::PR 생성 시도 $attempt 실패 — $((attempt * 30))초 뒤 다시 시도"
    sleep $((attempt * 30))
  fi
done
echo "::error::PR 생성 3번 모두 실패 ($BRANCH) — docs/AUTOMATION.md §7.5 로 복구"
exit 1
