import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { sendWrites } from '../../src/live/requests.js';
import { scriptedOutbox } from '../../src/live/OutboxContext.js';

// Issue B40: in live mode the draft's Send goes only where it writes the request. Issue B41: a
// recipient's switcher holds no households, moments, Play the next step or Reset.

describe('the draft\'s Send in live mode (B40)', () => {
  it('writes the request only when sending it is the moment\'s next step', () => {
    expect(sendWrites({ momentId: 'C-02', played: 0, requestId: 'req-edward-thu' })).toBe(true);
    // C-01 with every step played: the draft to Edward opens, but sending belongs to C-02.
    expect(sendWrites({ momentId: 'C-01', played: 3, requestId: 'req-edward-thu' })).toBe(false);
    expect(sendWrites({ momentId: 'C-02', played: 1, requestId: 'req-edward-thu' })).toBe(false);
    expect(sendWrites({ momentId: 'C-02', played: 0, requestId: 'req-someone-else' })).toBe(false);
  });

  it('leaves Send available in the scripted demo', () => {
    expect(scriptedOutbox.canSend('req-edward-thu')).toBe(true);
    expect(scriptedOutbox.send({ requestId: 'req-edward-thu', text: 'x' })).toBeNull();
  });

  it('disables the draft\'s Send when the outbox says it cannot go', () => {
    const draft = readFileSync(new URL('../../src/components/Requests/RequestDraft.jsx', import.meta.url), 'utf8');
    expect(draft).toContain('!outbox.canSend(view.id)');
  });
});

describe('a recipient\'s switcher (B41)', () => {
  const switcher = readFileSync(new URL('../../src/components/Demo/HouseholdSwitcher.jsx', import.meta.url), 'utf8');
  const source = readFileSync(new URL('../../src/live/useDataSource.js', import.meta.url), 'utf8');

  it('hides the households, moments, Play the next step and Reset for a recipient', () => {
    const guarded = switcher.split('{!recipient && (').slice(1).map((part) => part.split('\n        )}')[0]);
    expect(guarded).toHaveLength(2);
    expect(guarded[0]).toContain('households.map');
    expect(guarded[0]).toContain('<MomentList');
    expect(guarded[1]).toContain('words.playNextStep');
    expect(guarded[1]).toContain('words.reset');
    expect(switcher).toContain('const recipient = Boolean(data.recipient);');
  });

  it('never starts a household again from a recipient\'s phone', () => {
    expect(source).toMatch(/const startAgain = useCallback\(\(momentId\) => \{[\s\S]*?if \(asRecipient\) return;/);
  });

  it('shows no moment or demo time in a recipient\'s debug menu (B42)', () => {
    const menu = readFileSync(new URL('../../src/components/Demo/DebugMenu.jsx', import.meta.url), 'utf8');
    const guarded = menu.split('{!data.recipient && (')[1]?.split('\n      )}')[0] ?? '';
    expect(guarded).toContain('words.currentMoment');
    expect(guarded).toContain('words.demoTime');
  });
});
