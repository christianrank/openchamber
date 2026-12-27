import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadSourceSections, parseSource, sourceKey } from '../walkthrough/sources.js';
import { getCommitDiff } from './service.js';

let repository;
const commits = {};

const git = (...args) => execFileSync('git', args, {
  cwd: repository,
  encoding: 'utf8',
  env: { ...process.env, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_SYSTEM: os.devNull },
}).trim();

const write = (name, content) => fs.writeFileSync(path.join(repository, name), content);

const commit = (name) => {
  write(`${name}.txt`, `${name}\n`);
  git('add', '.');
  git('commit', '-m', name);
  commits[name] = git('rev-parse', 'HEAD');
};

const rangePatch = async (from, to) => {
  const { sections } = await loadSourceSections(repository, parseSource({ kind: 'range', from, to }));
  return sections.map((section) => section.patch).join('');
};
const changedFiles = (patch) => [...patch.matchAll(/^diff --git a\/(\S+)/gm)].map((match) => match[1]).sort();

// root - first - second - third - merge(side) - last, with uncommitted work on top.
beforeAll(() => {
  repository = fs.mkdtempSync(path.join(os.tmpdir(), 'openchamber-commit-range-'));
  git('init', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  commit('root');
  commit('first');
  git('checkout', '-b', 'side');
  commit('side');
  git('checkout', 'main');
  commit('second');
  commit('third');
  git('merge', '--no-ff', 'side', '-m', 'merge');
  commits.merge = git('rev-parse', 'HEAD');
  commit('last');
  write('first.txt', 'uncommitted\n');
  write('untracked.txt', 'untracked\n');
  git('checkout', '--orphan', 'unrelated');
  git('commit', '-m', 'unrelated', '--only', 'root.txt');
  commits.unrelated = git('rev-parse', 'HEAD');
  git('symbolic-ref', 'HEAD', 'refs/heads/main');
});

afterAll(() => fs.rmSync(repository, { recursive: true, force: true }));

describe('commit range walkthroughs', () => {
  it('covers both ends and nothing before, after or uncommitted', async () => {
    const patch = await rangePatch(commits.second, commits.third);
    expect(changedFiles(patch)).toEqual(['second.txt', 'third.txt']);
    expect(patch).not.toContain('uncommitted');
  });

  it('starts from an empty tree when the first commit is the root', async () => {
    expect(changedFiles(await rangePatch(commits.root, commits.first))).toEqual(['first.txt', 'root.txt']);
  });

  it('reads one commit, merges included, exactly as the commit source does', async () => {
    for (const hash of [commits.root, commits.second, commits.merge]) {
      expect(await rangePatch(hash, hash)).toBe(await getCommitDiff(repository, { hash }));
    }
  });

  it('brings in what a merge inside the range merged', async () => {
    expect(changedFiles(await rangePatch(commits.third, commits.last))).toEqual(['last.txt', 'side.txt', 'third.txt']);
  });

  it('refuses a first commit that is not in the history of the last', async () => {
    for (const [from, to] of [[commits.third, commits.second], [commits.side, commits.third], [commits.unrelated, commits.last]]) {
      await expect(rangePatch(from, to)).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('not part of the history') });
    }
  });

  it('takes full hashes only, in one spelling', () => {
    const { first, last } = commits;
    for (const [from, to] of [['HEAD', last], [first, 'main'], [first.slice(0, 12), last], [undefined, last], [[first], last], [first, `${last}^`]]) {
      expect(() => parseSource({ kind: 'range', from, to })).toThrow(expect.objectContaining({ statusCode: 400 }));
    }
    expect(sourceKey(parseSource({ kind: 'range', from: first.toUpperCase(), to: last }))).toBe(`range:${first}..${last}`);
  });
});
