import type { DialogueLibrary } from "./DialogueService";
export const DIALOGUES: DialogueLibrary = {
  vesna: {
    speaker: "Vesna · Keeper of Rain Names",
    text: "My family kept rain records, not royal histories. The bell warned the houses below. Read our ledger, open the three-channel sluice, and sound the Inverted Bell. Tell me whether we should listen again.",
    choices: [
      { label: "I will trace the warning.", action: "accept:rain-names" },
      {
        label: "I can search Hushroot for your dry pages.",
        action: "accept:dry-pages",
      },
      { label: "Here is the bell’s account.", action: "turnin:rain-names" },
      { label: "I found the dry case.", action: "turnin:dry-pages" },
      { label: "Who guards the bell court?", next: "vesna_warden" },
      { label: "Until the rain returns." },
    ],
  },
  vesna_warden: {
    speaker: "Vesna",
    text: "The Flood Warden let the last family leave, then sealed the road against a flood that never came. Its crown brightens before every committed strike. Step aside, let the blow fall, answer during the long recovery.",
    choices: [
      { label: "I will end its watch.", action: "accept:bell-warden" },
      { label: "Not yet." },
    ],
  },
  ilyan: {
    speaker: "Ilyan · Salvage Listener",
    text: "I used to strip these towers for metal. Then I heard names in their tide register. Ground the relay, recover the Lowtide Archive, and align the Broken Meridian. The future should learn to listen.",
    choices: [
      {
        label: "Let us recover the station’s last record.",
        action: "accept:quiet-shore",
      },
      { label: "I will steady the lamps first.", action: "accept:grounded" },
      { label: "Here is the shore’s account.", action: "turnin:quiet-shore" },
      { label: "The grounding key is reset.", action: "turnin:grounded" },
      { label: "Keep a light for me." },
    ],
  },
  ruel: {
    speaker: "Ruel · Stone Mender",
    text: "We leave a gap in every arcade. Rain must have somewhere to go. The old builders forgot that, once.",
    choices: [{ label: "I will watch the channels." }],
  },
  cassi: {
    speaker: "Cassi · Thread Courier",
    text: "The western cedar trail bends under Hushroot. Keep the dry case above the waterline.",
    choices: [{ label: "Thank you." }],
  },
  nen: {
    speaker: "Nen · Tide Gardener",
    text: "Salt palms grow toward the broken rings. The machines shade their roots, even now.",
    choices: [{ label: "A useful ruin, then." }],
  },
  pella: {
    speaker: "Pella · Lamplighter",
    text: "The plaza lamps pulse when the grounding key is loose. They are asking for repair, not worship.",
    choices: [{ label: "I know a listener who can help." }],
  },
  mira_intro: {
    speaker: "Mira • Cartographer",
    text: "A blank survey book? Good. This valley has enough people convinced they already know it. I am Mira. Last night, the Helios relay sent us tomorrow’s rainfall. Will you help me find out who is listening?",
    choices: [
      { label: "Tell me about the relay.", next: "mira_history" },
      {
        label: "I’ll chart the route.",
        action: "accept:unsent",
        next: "mira_route",
      },
      { label: "Not just yet." },
    ],
  },
  mira_history: {
    speaker: "Mira • Cartographer",
    text: "Windchime was built around a Star-Singer maintenance well. Helios came later, bolted onto their buried water network. Nothing there should still transmit. Cross the Sunbreeze ring, still one of the wandering constructs, then read the terminal above the eastern ramp.",
    choices: [
      {
        label: "I’ll bring back a record, not a rumor.",
        action: "accept:unsent",
        next: "mira_route",
      },
      { label: "I need more time." },
    ],
  },
  mira_route: {
    speaker: "Wayfarer",
    text: "One route, one honest record. I will return with what the relay remembers.",
    choices: [{ label: "Set out." }],
  },
  mira_active: {
    speaker: "Mira • Cartographer",
    text: "The crossing lies north of here. Stay light on your feet around the constructs. Once one is still, inspect the Helios terminal. Your journal marks the route; your infusion will mend a bad landing.",
    choices: [{ label: "I’ll keep the pages dry." }],
  },
  mira_return: {
    speaker: "Mira • Cartographer",
    text: "The Seed is not forecasting rain. It is asking us to clear the old channels before the rain comes. Someone left a warning with no one to receive it. How should we keep their message?",
    choices: [
      {
        label: "Share the warning with Windchime.",
        action: "finish:share",
        next: "mira_end",
      },
      {
        label: "Preserve the original; publish our account.",
        action: "finish:archive",
        next: "mira_end",
      },
    ],
  },
  mira_end: {
    speaker: "Mira • Cartographer",
    text: "Then that is what the atlas will say. Keep the capsule and take my Chimekeeper blade. We found a request, not an enemy. Tomorrow, we can decide who sent it. Tonight, there is a place for you at the chimes.",
    choices: [{ label: "A first page worth keeping." }],
  },
  mira_shared: {
    speaker: "Mira • Cartographer",
    text: "Your warning is being copied for every household. The old channels will stay open. There is a new survey in your journal, whenever the road calls again.",
    choices: [{ label: "Until then, Mira." }],
  },
  mira_archived: {
    speaker: "Mira • Cartographer",
    text: "The untouched record is safe with you; our account is on the well board. A good atlas tells people what it knows, and what it does not.",
    choices: [{ label: "Until then, Mira." }],
  },
  oren_intro: {
    speaker: "Oren • Chimewright",
    text: "Hear that? The third chime is flat. No, not the one above us—the well. Put your hand near its rim and listen. Bring me a reading and I can spare a good coat lining.",
    choices: [
      { label: "I’ll listen at the well.", action: "accept:well" },
      { label: "Perhaps later." },
    ],
  },
  oren_active: {
    speaker: "Oren • Chimewright",
    text: "The well is just here in the square. Use F at the rim, then come back. A patient ear beats a new hammer.",
    choices: [{ label: "I’ll try patience first." }],
  },
  oren_return: {
    speaker: "Oren • Chimewright",
    text: "A low note under the water? Then the channel is open. You have saved me a muddy afternoon. Take the windwoven lining; it takes the sting out of a construct’s blade.",
    choices: [{ label: "Thank you, Oren.", action: "turnin:well" }],
  },
  oren_done: {
    speaker: "Oren • Chimewright",
    text: "That note is steady now. Fine work. Some people leave a town with fewer coins; you have left it with one less worry.",
    choices: [{ label: "Keep the chimes ringing." }],
  },
  lumi: {
    speaker: "Lumi • Seedkeeper",
    text: "Everyone asks what grew here before the ruins. I ask what will grow after us. Pick a kind path through the flowers, traveler.",
    choices: [{ label: "I will." }],
  },
  tavi: {
    speaker: "Tavi • Runner",
    text: "If the relay blinks twice, I blink back. Hasn’t answered me yet. Maybe it needs someone taller.",
    choices: [{ label: "I’ll tell you if it answers." }],
  },
  sena: {
    speaker: "Sena • Night watch",
    text: "A quiet watch is a successful one. If you see light on the mesa, mark its time. Do not mistake a warning for a welcome.",
    choices: [{ label: "Understood." }],
  },
  elio: {
    speaker: "Elio • Ruin observer",
    text: "These stairs were worn down before Helios had a name. The valley is not a broken machine. It is several unfinished conversations.",
    choices: [{ label: "Perhaps we can finish one." }],
  },
};
