/** Radio calls as [fraction of the shift, words]. Every call stays under ten words. */
const AT = [0.03, 0.2, 0.38, 0.56, 0.74, 0.93];

const CHAPTERS = [
  ['The Wrong Address', 'Dispatch here. One pizza. Keep that oven lit.', 'Odd. This address burned down years ago.',
    'Someone just paid triple. In old brass.', 'There is a light on in the ruin.',
    'Leave it on the sill. Do not knock.', 'The box came back empty. With a note.'],
  ['The Note', 'The note says: same again tomorrow, courier.', 'It knows your name. I never gave it.',
    'Two lamps are following you. Keep moving.', 'They turned off at the bell tower.',
    'The ruin has a new front door.', 'It opened. Nobody was standing there.'],
  ['Lamplighters', 'No lamplighters on shift tonight. None at all.', 'So who is lighting the lamps ahead?',
    'They light just before you pass. Every one.', 'Somebody wants you to see this route.',
    'Last lamp. Look down. See the mark?', 'That mark is on your oven too.'],
  ['The Oven', 'I checked. That oven predates the guild.', 'Its last courier never clocked off.',
    'Their final order is still open. Forty years.', 'It is getting hotter. Did you stoke it?',
    'The fire is leaning north. Follow it.', 'North is the clock that never strikes.'],
  ['The Silent Clock', 'The clock tower. Quietly now. Climb steady.', 'Its hands are moving. Backwards.',
    'I can hear another courier on this channel.', 'They are asking for the dispatcher before me.',
    'They sound exactly like you.', 'The clock just struck. One.'],
  ['Forty Years Late', 'The other courier flies tonight. Stay close.', 'They are lost. Your fire is their beacon.',
    'Storm rolling in. Hold your line.', 'They have the old order. Still warm.',
    'One more roof. Bring them in.', 'Delivered. Forty years late. Sign here.'],
  ['The Bill', 'Quiet night. The ruin is gone. Just grass.', 'Your pay came. All in old brass.',
    'Somebody else saw that. Somebody with sails.', 'Black sails above the canal. Four of them.',
    'They want the oven. Lose them.', 'Lost them. They left you a card.'],
  ['The Card', 'The card says: we only want the fire.', 'That fire lit every lamp in the city.',
    'Lamps are dying in the west quarter.', 'Fly low. Let the fire touch them.',
    'They are catching. Street by street. Keep going!', 'City is lit. Best courier I ever had.'],
];

export function chapter(finishedShifts) {
  const i = finishedShifts % CHAPTERS.length;
  const [title, ...lines] = CHAPTERS[i];
  return { number: i + 1, title, next: CHAPTERS[(i + 1) % CHAPTERS.length][0], calls: lines.map((words, k) => ({ at: AT[k], words })) };
}
export const CHAPTER_COUNT = CHAPTERS.length;
