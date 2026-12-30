// The pyramid's story, told by what is in its lockers. Pure data: no imports. Each entry is one locker's contents:
//   floor   which floor of the pyramid it is found on (level.tower)
//   owner   whose locker it was, and what they did
//   title   what the thing is
//   text    what it says: short, a few sentences at most. \n starts a new line
//   reward  what else is in the locker: { uranium, scrap, organic } (any may be missing)
//   open    true: the locker has no lock (the player's own)
// The order within a floor is the order the lockers are numbered in. The story runs from the top floor down:
// Calder Meridian sold a "clean skyline": not one of its towers vents to the open air. The exhaust goes indoors instead, into
// the top floors of its own pyramid, which were then emptied and sealed. A botanist, Ines Calloway, wanted to scrub the air with
// plants; her project was cut because plants are cheap. She took a broom and went down the pyramid ahead of the player, leaving
// the locker codes on notes where her soot ivy would uncover them.
export const COMPANY = 'Calder Meridian';
export const LORE = [
  // ── Floor 1: the summit (floor 300)
  { id: 'order', floor: 1, open: true, owner: 'You · Facilities', title: 'Work order 000001',
    text: 'Site: Calder Meridian Pyramid, floors 300 to 296.\nTask: clear refuse, restore breathable air.\nCrew assigned: 1. Tools issued: broom.\nWelcome aboard.', reward: {} },
  { id: 'gymbag', floor: 1, owner: 'A. Rennick · Chief Executive', title: 'Card in a gym bag',
    text: 'The summit is sealed on Friday. Take anything you want kept.\nThe view will still be there. We just won’t be.', reward: { uranium: 5 } },
  // ── Floor 2 (floor 299)
  { id: 'skyline', floor: 2, owner: 'P. Okonjo · Marketing', title: 'The Clean Skyline Guarantee',
    text: 'Not one Calder Meridian tower vents to the open air. Customers look up and see blue.\nWhere it goes instead is an Engineering question. Do not ask Engineering.', reward: { scrap: 60 } },
  { id: 'ducts', floor: 2, owner: 'T. Brandt · Engineering', title: 'Duct schedule, revision 9',
    text: 'Reactor exhaust: floors 290 to 300.\nFabrication exhaust: floors 290 to 300.\nIn pencil: “These are the executive floors?”\nIn pen: “They have agreed to move down.”', reward: { uranium: 5 } },
  // ── Floor 3 (floor 298)
  { id: 'canopy', floor: 3, owner: 'Dr. I. Calloway · Botany', title: 'Project Canopy, a proposal',
    text: 'One potted fern clears a cubic metre of this muck a day and asks only for water.\nI am requesting forty thousand ferns.', reward: { organic: 80 } },
  { id: 'declined', floor: 3, owner: 'M. Varga · Finance', title: 'Re: Canopy',
    text: 'Our Scrubber Division sells filters at 900 a unit. Ferns sell at 4. Declined.\nPlease stop sending ferns to my office. They are thriving and it is unsettling.', reward: { scrap: 80 } },
  { id: 'postcard', floor: 3, owner: 'J. Abara · Fabrication', title: 'A postcard, never sent',
    text: 'Mum, they have moved us down eleven floors again. They say the air upstairs is resting.\nYou can’t see the sun from here, but the posters of it are nice.', reward: { uranium: 6 } },
  // ── Floor 4 (floor 297)
  { id: 'pellets', floor: 4, owner: 'Reactor Hall · Notice', title: 'On fuel pellets',
    text: 'Pellets found outside the reactor hall are to be reported, not pocketed.\nThey are warm because they are working.\nAdded by hand: “A broom is acceptable.”', reward: { uranium: 8 } },
  { id: 'ivy', floor: 4, owner: 'Dr. I. Calloway · Botany', title: 'Soot ivy, field note 12',
    text: 'It eats the black off the walls and leaves the paper.\nSo I have started leaving the locker codes where it grows. If you can read this, you grew some.\nGood. Keep going down.', reward: { organic: 120 } },
  { id: 'settling', floor: 4, owner: 'Security · Night log', title: 'Incident, floor 300',
    text: '03:10 Lights on. No badge on the floor.\n03:12 Sound of sweeping.\n03:15 Logged as “building settling”.', reward: { scrap: 100 } },
  // ── Floor 5 (floor 296)
  { id: 'draft', floor: 5, owner: 'A. Rennick · Chief Executive', title: 'All staff, draft',
    text: 'Effective today the Pyramid runs itself above floor 200.\nThank you for your years of', reward: { uranium: 8 } },
  { id: 'zero', floor: 5, owner: 'Facilities · Dispatch', title: 'Work order 000000',
    text: 'Crew assigned: 1. Name: I. Calloway.\nStatus: descended.\nDo not reassign her broom.', reward: { uranium: 8 } },
  { id: 'broom', floor: 5, owner: 'Dr. I. Calloway', title: 'For whoever has the broom',
    text: 'There are three hundred floors, and I am one person with a watering can.\nThe lift goes all the way down. So do I.\nBring plants.', reward: { uranium: 12, organic: 150 } },
];
export const loreOn = floor => LORE.filter(e => e.floor === floor);
