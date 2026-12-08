/**
 * build_data.mjs CLI — `--keep-generated-at` (ADR-095).
 * CLI 는 `import.meta.url` 로 저장소 루트를 잡으므로 jest 에서 import 하지 않고, 임시 git 저장소에
 * 스크립트와 도시 파일을 복사해 node 로 실행한다.
 * TESTING.md §9-A.11 인벤토리.
 */
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const REPO = path.join(__dirname, '..', '..');
const HEAD_GENERATED_AT = '2026-01-02T03:04:05.678Z';
const HEAD_FX_BASE_DATE = '2026-01-02';

let dir: string;

function git(...args: string[]): void {
  execFileSync('git', args, { cwd: dir, stdio: 'pipe' });
}

function build(...args: string[]): void {
  execFileSync('node', ['scripts/build_data.mjs', ...args], { cwd: dir, stdio: 'pipe' });
}

function readAll(rel = 'data/all.json'): { generatedAt: string; fxBaseDate: string; cities: Record<string, { rent: { studio: number } }> } {
  return JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf-8'));
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-data-'));
  fs.mkdirSync(path.join(dir, 'scripts', 'refresh'), { recursive: true });
  fs.copyFileSync(path.join(REPO, 'scripts', 'build_data.mjs'), path.join(dir, 'scripts', 'build_data.mjs'));
  fs.copyFileSync(
    path.join(REPO, 'scripts', 'refresh', '_common.mjs'),
    path.join(dir, 'scripts', 'refresh', '_common.mjs'),
  );
  fs.cpSync(path.join(REPO, 'data', 'cities'), path.join(dir, 'data', 'cities'), { recursive: true });
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'test');
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function commitHeadBuild(): void {
  build();
  for (const rel of ['data/all.json', 'data/seed/all.json']) {
    const file = path.join(dir, rel);
    const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
    data.generatedAt = HEAD_GENERATED_AT;
    data.fxBaseDate = HEAD_FX_BASE_DATE;
    fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  }
  git('add', '-A');
  git('commit', '-q', '-m', 'head');
}

function bumpAmsterdamStudio(): number {
  const file = path.join(dir, 'data', 'cities', 'amsterdam.json');
  const city = JSON.parse(fs.readFileSync(file, 'utf-8'));
  city.rent.studio += 1;
  fs.writeFileSync(file, JSON.stringify(city, null, 2) + '\n');
  return city.rent.studio;
}

describe('build_data.mjs', () => {
  it('플래그 없음 — generatedAt·fxBaseDate 를 빌드 시각으로 새로 쓴다 (main 직접 커밋 경로)', () => {
    commitHeadBuild();
    build();
    const all = readAll();
    expect(all.generatedAt).not.toBe(HEAD_GENERATED_AT);
    expect(all.fxBaseDate).toBe(all.generatedAt.slice(0, 10));
  });

  it('--keep-generated-at — HEAD 의 두 값을 유지하고 도시 변경만 반영, all.json 과 시드 동일', () => {
    commitHeadBuild();
    const studio = bumpAmsterdamStudio();
    build('--keep-generated-at');

    const all = readAll();
    expect(all.generatedAt).toBe(HEAD_GENERATED_AT);
    expect(all.fxBaseDate).toBe(HEAD_FX_BASE_DATE);
    expect(all.cities.amsterdam?.rent.studio).toBe(studio);
    expect(fs.readFileSync(path.join(dir, 'data/seed/all.json'), 'utf-8')).toBe(
      fs.readFileSync(path.join(dir, 'data/all.json'), 'utf-8'),
    );

    // PR diff 에 generatedAt·fxBaseDate 줄이 없어야 한다.
    const diff = execFileSync('git', ['diff', 'HEAD', '--', 'data/all.json', 'data/seed/all.json'], {
      cwd: dir,
      encoding: 'utf-8',
    });
    expect(diff).toContain('"studio"');
    expect(diff).not.toMatch(/^[+-]\s*"(generatedAt|fxBaseDate)"/m);
  });

  it('--keep-generated-at — HEAD 에 data/all.json 이 없으면 exit 1 (조용히 넘어가지 않음)', () => {
    fs.writeFileSync(path.join(dir, 'README'), 'x');
    git('add', 'README');
    git('commit', '-q', '-m', 'empty');
    expect(() => build('--keep-generated-at')).toThrow();
  });
});
