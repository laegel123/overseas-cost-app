/**
 * open_data_pr.sh — 자동 데이터 PR 생성 + 일시 오류 재시도 (ADR-112).
 * 실제 git(임시 bare 원격)으로 돌리고, gh·sleep 과 실패하는 git push 만 PATH 앞의 가짜 명령으로 대신한다.
 * TESTING.md §9-A.11 인벤토리.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const SCRIPT = path.join(__dirname, '..', 'open_data_pr.sh');
const REAL_GIT = execFileSync('which', ['git'], { encoding: 'utf-8' }).trim();
const BRANCH = 'auto/refresh-prices-outlier-123';
const DATA_FILES = ['data/all.json', 'data/cities/seoul.json', 'data/seed/all.json'];

// $STATE/fail-<이름> 의 숫자만큼 그 호출을 실패시킨다.
const FAKE_PRELUDE = `#!/usr/bin/env bash
take_failure() {
  local left; left=$(cat "$STATE/fail-$1" 2>/dev/null || echo 0)
  [ "$left" -gt 0 ] || return 1
  echo $((left - 1)) > "$STATE/fail-$1"
}
`;

const FAKE_GH = `${FAKE_PRELUDE}
opt() { local want=$1; shift; while [ $# -gt 0 ]; do [ "$1" = "$want" ] && { printf '%s' "$2"; return; }; shift; done; }
case "$1 $2" in
  "pr list")
    take_failure list && exit 1
    [ -f "$STATE/prs" ] && awk -F'|' -v head="$(opt --head "$@")" '$2 == head { print $1; exit }' "$STATE/prs"
    exit 0 ;;
  "pr create")
    take_failure create && { echo "unexpected end of JSON input" >&2; exit 1; }
    head=$(opt --head "$@")
    grep -q "|$head|" "$STATE/prs" 2>/dev/null && { echo "a pull request for branch already exists" >&2; exit 1; }
    number=$((100 + $(cat "$STATE/prs" 2>/dev/null | wc -l)))
    echo "$number|$head|$(opt --base "$@")|$(opt --title "$@")" >> "$STATE/prs"
    opt --body "$@" > "$STATE/body"
    take_failure create-response && { echo "unexpected end of JSON input" >&2; exit 1; }
    echo "https://github.com/o/r/pull/$number" ;;
  api\\ *)
    take_failure label && exit 1
    echo "$*" >> "$STATE/labels" ;;
  *) echo "unexpected gh call: $*" >&2; exit 99 ;;
esac
`;

const FAKE_GIT = `${FAKE_PRELUDE}
if [ "$1" = push ]; then
  take_failure push && { echo "fatal: unable to access: The requested URL returned error: 502" >&2; exit 128; }
fi
exec "${REAL_GIT}" "$@"
`;

const FAKE_SLEEP = `#!/usr/bin/env bash
echo "$1" >> "$STATE/sleeps"
`;

let tmp: string;
let repo: string;
let state: string;

const git = (cwd: string, ...args: string[]): string =>
  execFileSync(REAL_GIT, args, { cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const readState = (name: string): string[] => {
  const file = path.join(state, name);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf-8').trim().split('\n') : [];
};
const failTimes = (call: string, times: number): void =>
  fs.writeFileSync(path.join(state, `fail-${call}`), String(times));
const writeData = (cwd: string, value: string): void => {
  for (const file of DATA_FILES) {
    fs.mkdirSync(path.join(cwd, path.dirname(file)), { recursive: true });
    fs.writeFileSync(path.join(cwd, file), `${value}\n`);
  }
};
const run = () =>
  spawnSync('bash', [SCRIPT], {
    cwd: repo,
    encoding: 'utf-8',
    env: {
      ...process.env,
      PATH: `${path.join(tmp, 'bin')}:${process.env.PATH}`,
      STATE: state,
      GITHUB_REF_NAME: 'main',
      GITHUB_REPOSITORY: 'o/r',
      GH_TOKEN: 'fake',
      BRANCH,
      COMMIT_MESSAGE: 'data: weekly prices refresh (outliers)',
      TITLE: 'data: weekly prices refresh — review needed',
      BODY: '이상 변동 감지.\n\n변경 내역을 검토해주세요.\n',
      LABEL: 'outlier',
    },
  });

/** 원격 브랜치가 main 위의 커밋 하나이고 데이터 파일 3개만 새 값으로 바꿨는지 본다. */
const expectRemoteBranchHasData = (value = 'new'): void => {
  expect(git(repo, 'ls-remote', '--heads', 'origin', BRANCH)).not.toBe('');
  git(repo, 'fetch', '-q', 'origin', `+refs/heads/${BRANCH}:refs/remotes/check`);
  expect(git(repo, 'rev-list', '--count', 'origin/main..refs/remotes/check')).toBe('1');
  expect(git(repo, 'diff', '--name-only', 'origin/main', 'refs/remotes/check').split('\n')).toEqual(DATA_FILES);
  expect(git(repo, 'show', 'refs/remotes/check:data/all.json')).toBe(value);
};
const expectOneLabeledPr = (): void => {
  expect(readState('prs')).toEqual([`100|${BRANCH}|main|data: weekly prices refresh — review needed`]);
  expect(readState('labels')).toHaveLength(1);
  expect(readState('labels')[0]).toContain('repos/o/r/issues/100/labels');
  expect(readState('labels')[0]).toContain('labels[]=outlier');
};

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'open-data-pr-'));
  repo = path.join(tmp, 'work');
  state = path.join(tmp, 'state');
  fs.mkdirSync(state);
  fs.mkdirSync(path.join(tmp, 'bin'));
  for (const [name, body] of [['gh', FAKE_GH], ['git', FAKE_GIT], ['sleep', FAKE_SLEEP]] as const) {
    fs.writeFileSync(path.join(tmp, 'bin', name), body, { mode: 0o755 });
  }
  git(tmp, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  git(tmp, 'clone', '-q', path.join(tmp, 'origin.git'), 'work');
  git(repo, 'config', 'user.name', 'github-actions[bot]');
  git(repo, 'config', 'user.email', 'github-actions[bot]@users.noreply.github.com');
  git(repo, 'checkout', '-q', '-B', 'main');
  writeData(repo, 'old');
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'base');
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  writeData(repo, 'new');
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('open_data_pr.sh', () => {
  it('첫 시도에 성공하면 데이터 파일만 담은 PR 하나를 열고 기다리지 않는다', () => {
    fs.writeFileSync(path.join(repo, 'stray.txt'), 'x');
    const result = run();
    expect(result.status).toBe(0);
    expectRemoteBranchHasData();
    expectOneLabeledPr();
    expect(readState('body')).toEqual(['이상 변동 감지.', '', '변경 내역을 검토해주세요.']);
    expect(readState('sleeps')).toEqual([]);
  });

  it.each([
    ['push', 'push 실패 — 원격에 브랜치가 없는 상태에서 재시도'],
    ['list', 'PR 조회 실패'],
    ['create', 'PR 생성 실패 — 브랜치만 push 된 상태 (실행 49531290533)'],
    ['create-response', 'PR 은 만들어졌는데 응답이 깨짐 — 중복 PR 금지'],
    ['label', '라벨 실패 — PR 이 이미 열린 상태'],
  ])('%s 가 한 번 실패해도 30초 뒤 재시도로 PR 하나만 남는다 (%s)', (call) => {
    failTimes(call, 1);
    const result = run();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('::warning::');
    expectRemoteBranchHasData();
    expectOneLabeledPr();
    expect(readState('sleeps')).toEqual(['30']);
  });

  it('두 번 실패해도 세 번째 시도로 연다 (30초 → 60초 대기)', () => {
    failTimes('create', 2);
    expect(run().status).toBe(0);
    expectRemoteBranchHasData();
    expectOneLabeledPr();
    expect(readState('sleeps')).toEqual(['30', '60']);
  });

  it('세 번 모두 실패하면 ::error:: 를 남기고 실패로 끝난다 — 수집한 값은 브랜치에 남는다', () => {
    failTimes('create', 3);
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('::error::');
    expectRemoteBranchHasData();
    expect(readState('prs')).toEqual([]);
    expect(readState('sleeps')).toEqual(['30', '60']);
  });

  it('같은 실행을 Re-run 해 브랜치와 PR 이 이미 있으면 브랜치를 덮어쓰고 그 PR 을 그대로 쓴다', () => {
    expect(run().status).toBe(0);
    fs.rmSync(path.join(state, 'labels'));
    git(repo, 'checkout', '-q', 'main');
    git(repo, 'branch', '-D', BRANCH);
    writeData(repo, 'newer');
    expect(run().status).toBe(0);
    expectRemoteBranchHasData('newer');
    expectOneLabeledPr();
  });

  it('바뀐 데이터가 없으면 빈 PR 을 열지 않고 실패한다', () => {
    writeData(repo, 'old');
    expect(run().status).not.toBe(0);
    expect(git(repo, 'ls-remote', '--heads', 'origin', BRANCH)).toBe('');
    expect(readState('prs')).toEqual([]);
  });
});
