/** Radio calls as [fraction of the shift, words]. Every call stays under ten words. */
const AT = [0.03, 0.2, 0.38, 0.56, 0.74, 0.93];

const CHAPTERS = [
  ['The Penthouse Order', 'Dispatch. One large, no name. Top floor.', "Odd. That tower's been dark for years.",
    'They tipped triple. In cash. Nobody has cash.', 'One window just lit up. Corner suite.',
    "Leave it outside. Don't look at the camera.", "Box came back empty. There's a chip inside."],
  ['The Chip', 'Chip says: same again tomorrow, rider.', 'It has your name. I never gave it.',
    'Two drones on your tail. Keep moving.', 'They peeled off at the casino.',
    'Penthouse has a new door. Solid steel.', 'It opened by itself. Nobody home.'],
  ['Green Lights', "Traffic control's down tonight. Whole grid.", "So who's turning the signals green ahead?",
    'They change just before you pass. Every one.', 'Somebody wants you on this route.',
    "Last signal. Check the billboard. That's your plate.", "Same plate's on a missing person file."],
  ['The Bike', 'Ran your bike. It predates the company.', 'Its last rider never clocked off.',
    'Their final order is still open. Eleven years.', "Your engine's running hot. Is that you?",
    'Nav is pulling north. Let it.', 'North is Club Eden. Closed down. Allegedly.'],
  ['Club Eden', 'Club Eden. Private party. Use the roof.', "Music's playing. There's nobody on the floor.",
    'I can hear another rider on this channel.', 'They keep asking for the dispatcher before me.',
    'They sound exactly like you.', 'The music just stopped. So did they.'],
  ['Eleven Years Late', 'The other rider is out tonight. Stay close.', "They're lost. Your tail light is their beacon.",
    'Storm coming in. Hold your line.', "They've got the old order. Still hot.",
    'One more block. Bring them in.', 'Delivered. Eleven years late. Sign here.'],
  ['The Bill', 'Quiet night. The penthouse is empty. Stripped bare.', "You got paid. It's more than I earn.",
    'Somebody noticed. Somebody with lawyers.', 'Black cars above the strip. Four of them.',
    'They want the bike. Lose them.', 'Lost them. They left you a business card.'],
  ['Lights Out', 'Card says: we only want the engine.', 'That engine runs half the city. Who knew?',
    "West side's going dark. Block by block.", 'Ride low. Let the grid take your charge.',
    "It's catching. Street by street. Keep going!", "City's lit. Best rider I ever had."],
];

export function chapter(finishedShifts) {
  const i = finishedShifts % CHAPTERS.length;
  const [title, ...lines] = CHAPTERS[i];
  return { number: i + 1, title, next: CHAPTERS[(i + 1) % CHAPTERS.length][0], calls: lines.map((words, k) => ({ at: AT[k], words })) };
}
export const CHAPTER_COUNT = CHAPTERS.length;
