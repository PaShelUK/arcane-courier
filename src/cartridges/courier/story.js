/** When each scene plays, as a fraction of the shift. Every spoken line stays under ten words. */
const AT = [0.03, 0.2, 0.38, 0.56, 0.74, 0.93];

/** The rider never speaks. Editing a line orphans its recording in voices/, so record it again. */
export const CAST = { DJ: 'Vice FM', MAGS: 'Mags', NAV: 'Nav', LOU: 'Lou', VALE: 'Vale' };

const line = (text) => {
  const [, key, words] = text.match(/^(\w+): (.+)$/);
  return { who: CAST[key], words };
};
const lines = (text) => text.trim().split('\n').map((t) => line(t.trim()));

// Title, then the DJ's opener, then six scenes separated by blank lines.
const CHAPTERS = [
  ['The Penthouse Order', "DJ: You're on Vice FM. Still raining. Still gorgeous.", `
    MAGS: One large pepperoni. Top floor. No name given.
    NAV: Route set. I already know the way.
    MAGS: Nobody asked you, Nav.

    MAGS: Odd. That tower's been dark for years.
    NAV: Dark is not the same as empty.

    MAGS: They tipped triple. In cash.
    MAGS: Last time I saw cash, it was framed.

    NAV: A light is on. Corner suite.
    MAGS: Hungry ghosts. Lovely. They'd better not want dips.

    MAGS: Leave it outside. Don't look at the camera.
    NAV: It is looking at you, though.

    MAGS: Box came back empty. There's a chip inside.
    NAV: Not the edible kind.`],
  ['The Chip', "DJ: Tonight's sponsor is regret. Regret: see you tomorrow.", `
    MAGS: Chip says: same again tomorrow, rider.
    MAGS: It has your name. I never gave it.

    NAV: Two drones behind us. They are not fans.
    MAGS: Keep those legs moving, love.

    MAGS: Who sends drones after a pizza?
    NAV: Someone who has seen the delivery charge.

    NAV: They peeled off at the casino.
    MAGS: Everyone does. It's the buffet.

    MAGS: Penthouse has a new door. Solid steel.
    NAV: It is open. It was expecting you.

    MAGS: Anyone home?
    NAV: No. But the kettle is warm.`],
  ['Green Lights', 'DJ: Traffic is murder tonight. So is the murder.', `
    MAGS: Traffic control's down. The whole grid.
    NAV: And yet every light ahead is green.

    MAGS: They're changing just before you pass. Every one.
    NAV: You are welcome.
    MAGS: What was that, Nav?
    NAV: Nothing.

    MAGS: Twenty years on dispatch. I never get greens.
    NAV: Have you tried being nicer to them?

    MAGS: Somebody wants you on this route.
    NAV: Somebody has excellent taste in riders.

    MAGS: Last signal. Look up at the billboard.
    MAGS: That's your number plate. Forty feet high.

    MAGS: Same plate's on a missing person file.
    MAGS: Filed eleven years ago. Ride home safe.`],
  ['The Bike', 'DJ: Love is fleeting. Bike finance is forever.', `
    MAGS: I ran your bike. It predates the company.
    NAV: It is rude to discuss my age.

    MAGS: Last rider was Lou Kessler. Never clocked off.
    NAV: Lou hummed on the climbs. Badly.

    MAGS: Lou's final order is still open.
    NAV: One large pepperoni. Top floor.

    MAGS: Your engine's running hot. Is that you?
    NAV: It is both of us.

    NAV: I would like to go north now.
    MAGS: Nav's never asked for anything. Let it.

    MAGS: North is Club Eden. Closed down. Allegedly.
    NAV: That is where I lost Lou.`],
  ['Club Eden', 'DJ: Club Eden. Shut for health reasons. Yours, mostly.', `
    MAGS: Order for Club Eden. Use the roof.
    MAGS: Private party. Don't drink anything that glows.

    MAGS: Music's playing. There's nobody on the floor.
    NAV: This playlist is eleven years old.

    LOU: Dispatch? Anyone? I've got a pizza here.
    MAGS: Who is this? Get off my channel.

    LOU: Put Ruth on. Ruth always knows the way.
    MAGS: Ruth had this chair before me. She's gone.

    LOU: Nav? Is that you, you old toaster?
    NAV: Hello, Lou. You are very late.

    MAGS: The music just stopped. Lou? Lou!
    NAV: I still have a signal. It is faint.`],
  ['Eleven Years Late', 'DJ: Storm tonight. Wear something you can drown in.', `
    LOU: Me again. Somebody's moved all the buildings.
    MAGS: It's been eleven years, love. Stay with me.

    MAGS: Rider, get in front. Be the beacon.
    LOU: I see a tail light. Is that you?

    NAV: Storm closing in. Hold this line.
    LOU: It always says that just before the lightning.

    MAGS: Lou, have you still got that order?
    LOU: Course I have. It's still hot.

    MAGS: One more block. Bring Lou in.
    LOU: My legs are killing me.
    MAGS: Eleven years of overtime will do that.

    LOU: Delivered. One large pepperoni. Who ordered this?
    NAV: I did. Every night. Somebody had to come.`],
  ['The Bill', 'DJ: Halcyon Grid: we own the dark. Sleep tight.', `
    MAGS: Quiet night. The penthouse is stripped bare.
    LOU: They even took the kettle.

    MAGS: You got paid. It's more than I earn.
    LOU: It's more than the building earns.

    VALE: Good evening, rider. Vale. Halcyon Grid, legal department.
    MAGS: How did you get this channel?
    VALE: We bought it. Just now.

    NAV: Four black cars above the strip.
    VALE: Think of them as a strongly worded letter.

    VALE: Keep the pizza. We want the bike.
    LOU: Lose them, rider. Cut through the laundry lines.

    NAV: Lost them. One left a business card.
    MAGS: Nice paper. Smells of threats.`],
  ['Lights Out', 'DJ: If the lights go out, hold somebody interesting.', `
    VALE: The offer stands. We only want the engine.
    NAV: I am the engine. I decline.

    MAGS: Nav, what exactly are you running?
    NAV: Half the city. I did drop hints.

    VALE: Then we switch the city off.
    MAGS: West side's going dark. Block by block.

    NAV: Ride steady. The grid can take your charge.
    LOU: That's you, rider. You're the power station.

    MAGS: It's catching. Street by street. Keep going!
    LOU: Look at that. Would you look at that.

    VALE: This is not over.
    MAGS: It is, darling. We've cut your power.
    MAGS: City's lit. Best rider I ever had.
    NAV: Same again tomorrow, rider?`],
];

export const BONUS = {
  open: line("MAGS: Bonus going. The target's on your screen."),
  climb: line("MAGS: Climbing bonus. Knob up. Target's on your screen."),
  earned: line("MAGS: Bonus earned. Don't spend it at Eden."),
};
export const PASSED = lines(`
  NAV: You have passed your ghost.
  NAV: Ghost overtaken. It is sulking.
  NAV: Ahead of your ghost. Do not wave.`);
export const PASSED_BY = lines(`
  NAV: Your ghost just passed you.
  NAV: Your ghost is ahead. How rude.
  NAV: You are losing to yourself. Technically.`);

export function chapter(finishedShifts) {
  const i = finishedShifts % CHAPTERS.length;
  const [title, opener, scenes] = CHAPTERS[i];
  return {
    number: i + 1, title, next: CHAPTERS[(i + 1) % CHAPTERS.length][0],
    intro: [line(opener), line(`DJ: Chapter ${i + 1}. ${title}.`)],
    scenes: scenes.split(/\n\s*\n/).map((s, k) => ({ at: AT[k], lines: lines(s) })),
  };
}
export const CHAPTER_COUNT = CHAPTERS.length;

/** The file name of a line's recording, without .mp3. */
export const clipName = ({ who, words }) => `${who} ${words}`.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
