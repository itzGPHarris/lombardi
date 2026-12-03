import { createContext, useContext } from 'react';

// Where Send on a draft hands what she sent (spec §9, issue B4). In the scripted demo the outbox does
// nothing and Send only plays the moment's step. In live mode it writes the request as she sent it,
// and for a text message returns the sms: link the draft follows in the same tap. The draft doesn't
// know which it has. canSend says whether Send can go: always in the scripted demo, and in live mode
// only where it writes the request (issue B40).
export const scriptedOutbox = { send: () => null, canSend: () => true };

export const OutboxContext = createContext(scriptedOutbox);

export function useOutbox() {
  return useContext(OutboxContext);
}
