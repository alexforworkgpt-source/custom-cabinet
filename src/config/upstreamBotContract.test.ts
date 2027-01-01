import { afterEach, expect, it, vi } from 'vitest';
import {
  hasBot53Contract,
  hasBot54Contract,
  hasRenewalOperationContract,
  hasTargetBotContract,
} from './upstreamBotContract';

const bot520Sha = '0fb7453a1f606c51e4ad92fa155436eb06e04081';
const bot521Sha = '4425f348070800e3bf9fb760f9ec787b8e6c5dc4';
const bot530Sha = '64beb370e6d69b23d3b651f91033f3b72e9e1f56';
const bot540Sha = 'bbcdac1cd47729b848e125e47917fb25e36794bd';
const previousSha = '5bda3c56f0afd9f4813e9c6fa48934948b05ebae';

afterEach(() => vi.unstubAllEnvs());

it.each([
  // SHA, development override, target, renewal, Bot 5.3, Bot 5.4
  [bot520Sha, '', true, false, false, false],
  [bot521Sha, '', true, true, false, false],
  [bot530Sha, '', true, true, true, false],
  [bot540Sha, '', true, true, true, true],
  [bot530Sha, '5.4.0', true, true, true, false],
  [bot540Sha, '5.2.0', true, true, true, true],
  [previousSha, '5.2.0', false, false, false, false],
  [previousSha, '5.4.0', false, false, false, false],
  ['', '5.2.0', true, false, false, false],
  ['', '5.2.1', true, true, false, false],
  ['', '5.3.0', true, true, true, false],
  [undefined, '5.4.0', true, true, true, true],
  ['', '5.5.0', false, false, false, false],
  ['', '', false, false, false, false],
  [undefined, undefined, false, false, false, false],
] as const)(
  'selects Bot capabilities for SHA %s before the development override %s',
  (sha, override, target, renewal, bot53, bot54) => {
    vi.stubEnv('VITE_UPSTREAM_BOT_SHA', sha);
    vi.stubEnv('VITE_UPSTREAM_BOT_CONTRACT', override);

    expect({
      target: hasTargetBotContract(),
      renewal: hasRenewalOperationContract(),
      bot53: hasBot53Contract(),
      bot54: hasBot54Contract(),
    }).toEqual({ target, renewal, bot53, bot54 });
  },
);
