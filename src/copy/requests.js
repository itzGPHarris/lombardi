// Interface copy for requests, from fixtures section 4, "Requests".
export const to = 'To {person}';
export const addNoteFor = 'Add a note for {person}';
export const afterAnswering = 'Charlotte can see your answers. If anything changes, change your answer here.';
export const afterAnsweringWeb = 'Charlotte can see your answer. If anything changes, change your answer here.';
export const change = 'Change';
export const yourNote = 'Your note:';
export const notificationNo = "{person} can't do {day}.";
export const notificationArrived = '{person} asked you about';
// Notification when someone answers, as the fixtures write each one (C-02, C-04b and C-06b).
export const notificationYes = {
  'req-edward-thu': 'Edward: yes to both pickups this Thursday.',
  'req-edward-library': 'Edward: yes to this Saturday.',
  'req-min-jung-thu': 'Min-jung: yes to tomorrow.',
  'req-reyes-fri': 'Ms. Reyes: yes to this Friday.',
};
export const notificationChanged = '{person} changed his answer for {day}.';
export const send = 'Send';
export const sendFrom = 'Send from {app}';
export const sent = 'Sent {time}';
// On a later day the day comes first, such as "Sent yesterday, 8:52pm" or "Sent this Monday, 6:40am".
export const sentOnDay = 'Sent {day}, {time}';
export const noMvpNeeded = "You don't need MVP to answer.";
export const textMessage = 'Charlotte sent you a request through MVP. You can answer here:';
export const yesICan = 'Yes, I can';
export const noICant = "No, I can't";
export const sendAnswer = 'Send answer';
export const linkBase = 'mvp.example/r/';
export const statusAsked = 'Asked {person}';
export const statusYes = '{person}: yes';
export const statusCant = "{person} can't";
// Fixtures section 4, "Requests": the web page when a link no longer opens (issue B19).
export const linkExpired = "This link has expired or isn't complete. Ask the person who sent it to send it again.";
