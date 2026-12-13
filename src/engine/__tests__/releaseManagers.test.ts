import { describe, expect, it } from 'vitest';
import type { Contract } from '@/types/game';
import { releaseManagers } from '../contractEngine';
import { makeWrestler } from './fixtures';

const contract = (wrestlerId: string, promotionId: string): Contract => ({
  id: `c-${wrestlerId}`,
  wrestlerId,
  promotionId,
  type: 'Exclusive',
  wagePerMonth: 1000,
  expiresWeek: 52,
});

describe('releaseManagers', () => {
  const client = makeWrestler('c', { managerId: 'm' });
  const manager = makeWrestler('m');

  it('keeps the pair when both are under contract with the same promotion', () => {
    const out = releaseManagers([client, manager], [contract('c', 'p'), contract('m', 'p')]);
    expect(out[0]).toBe(client);
  });

  it('drops the link when the manager left, signed elsewhere or no longer exists', () => {
    expect(releaseManagers([client, manager], [contract('c', 'p')])[0]?.managerId).toBeUndefined();
    expect(releaseManagers([client, manager], [contract('c', 'p'), contract('m', 'q')])[0]?.managerId).toBeUndefined();
    expect(releaseManagers([client], [contract('c', 'p'), contract('m', 'p')])[0]?.managerId).toBeUndefined();
  });

  it('drops the link when the client left', () => {
    expect(releaseManagers([client, manager], [contract('m', 'p')])[0]?.managerId).toBeUndefined();
  });

  it('does not mutate its input', () => {
    releaseManagers([client, manager], []);
    expect(client.managerId).toBe('m');
  });
});