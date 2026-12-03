import { describe, expect, it } from 'vitest';
import charlotte from '../../src/data/households/charlotte.json';
import { freshDocument } from '../../src/live/document.js';
import { INSTRUCTIONS, coachContext } from '../../src/live/coachInstructions.js';
import { firstPerson, voiceOf } from '../../src/live/coach.js';

// Issue B39: the live coach never speaks as itself. Issue B35: Willow Yoga's classes, from fixtures
// Appendix A ("Charlotte's time"), reach the live coach, so a move goes only to a class that exists.

describe('the live coach speaks as nobody (B39)', () => {
  it('tells the coach never to say "I", and its own examples never do', () => {
    expect(INSTRUCTIONS).toContain('Never speak as yourself.');
    expect(INSTRUCTIONS).toContain('Edward can\'t get Mallory at 2:30pm this Thursday. Moving yoga to the 12:15pm class lets you collect Mallory yourself.');
    expect(INSTRUCTIONS).not.toContain('I\'d move your yoga to the 12:15 class');
  });

  it('flags a line in the first person and still passes the button labels', () => {
    expect(firstPerson({ text: "I'd have you pick Mallory up yourself." })).toBe(true);
    expect(firstPerson({ message: { text: 'so that is my recommendation.' } })).toBe(true);
    expect(firstPerson({ text: 'Edward answered "No, I can\'t" to the 2:30pm pickup.' })).toBe(false);
    expect(firstPerson({ text: 'Moving yoga to the 12:15pm class lets you collect Mallory yourself.' })).toBe(false);
    expect(voiceOf({ text: "I'd have you pick Mallory up yourself." }).rules).toContain('first-person');
  });
});

describe('Willow Yoga\'s classes (B35)', () => {
  it('are in the seed as Appendix A gives them', () => {
    const willow = charlotte.places.find((place) => place.id === 'willow');
    expect(willow.classes).toEqual([
      { day: 'thu', startTime: '12:15', endTime: '13:15' },
      { day: 'thu', startTime: '14:15', endTime: '15:15' },
      { day: 'sat', startTime: '08:30' },
    ]);
  });

  it('reach the coach\'s context', () => {
    const context = coachContext(charlotte, freshDocument(charlotte, 'C-02'));
    expect(context).toContain('## Places');
    expect(context).toContain('- Willow Yoga. Classes every week: Thursday 12:15pm to 1:15pm; Thursday 2:15pm to 3:15pm; Saturday 8:30am.');
  });
});
