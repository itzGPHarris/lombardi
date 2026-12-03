import { createContext, useContext } from 'react';

// The live coach for the three capture bars and the Coach tab (spec §21, issue B5): null in the
// scripted demo, where every capture plays the moment's prepared step as before, and in live mode the
// calls src/live/useDataSource.js makes. Only the capture bars and what she is waiting on read it; what
// the coach adds reaches every screen through the seed (src/live/coachItems.js).
export const CoachContext = createContext(null);

export const useLiveCoach = () => useContext(CoachContext);
