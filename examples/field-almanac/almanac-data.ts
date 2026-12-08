export type FactPair = [label: string, value: string];

export interface AlmanacChapter {
  ribbonLabel: string;
  title: string;
  tocSummary: string;
  summary: string;
  body: string;
  buttonLabel: string;
  targetSpread: number;
  footerNote: string;
  notes: FactPair[];
  specs: FactPair[];
}

export interface AlmanacEntry {
  season: string;
  category: string;
  title: string;
  shortLabel: string;
  observation: string;
  targetSpread: number;
}

export interface AlmanacData {
  coverTitle: string;
  coverSubtitle: string;
  spineTop: string;
  spineBottom: string;
  bookplateHeader: string;
  bookplateTitle: string;
  bookplateSubtitle: string;
  stationHeading: string;
  stationIntro: string[];
  watchStatusLabel: string;
  watchStatusTitle: string;
  watchStatusDetail: string;
  chapters: {
    optics: AlmanacChapter;
    weather: AlmanacChapter;
  };
  fieldSigns: AlmanacEntry[];
  ledgerHeading: string;
  ledgerIntro: string;
  ledgerItems: { label: string; detail: string; targetSpread: number }[];
  handoffHeading: string;
  handoffIntro: string;
  handoffLinks: [label: string, targetSpread: number][];
}

export const FIELD_ALMANAC_DATA: AlmanacData = {
  coverTitle: 'COASTAL ALMANAC',
  coverSubtitle: 'NORTH HEAD STATION · VOL. IV',
  spineTop: 'COASTAL',
  spineBottom: 'ALMANAC',
  bookplateHeader: 'Station Desk Copy',
  bookplateTitle: 'North Head Light',
  bookplateSubtitle: 'Tides, Clockwork Lenses & Fog Signals',
  stationHeading: 'Watch Desk',
  stationIntro: [
    'Every four hours the relief keeper checks three things before sitting down: the brass drive weight in the tower shaft, the flame height on the inner wick, and the mercury glass beside the door. A steady beam eighteen miles out depends on small habits rather than dramatic rescues.',
  ],
  watchStatusLabel: 'Current Watch',
  watchStatusTitle: 'Evening Watch · Clear to 18 miles',
  watchStatusDetail: 'Barometer 29.84 inHg, falling slowly with a west swell',
  chapters: {
    optics: {
      ribbonLabel: 'Optics',
      title: 'Fresnel Lens',
      tocSummary: 'Clockwork weight drive, bullseye prisms, and lamp trim',
      summary: 'Six concentric glass rings bend stray flame into one horizontal sheet.',
      body: 'An open wick loses most of its light to the sky and the sea floor. Surrounding the burner with stepped crown-glass prisms gathers that wasted glow and throws a crisp flash across nineteen nautical miles. A brass weight descending inside the center column turns the entire carriage on chilled iron rollers.',
      buttonLabel: 'Read the keeper notes  →',
      targetSpread: 3,
      footerNote: 'Second-order revolving brass · 10-second flash interval',
      notes: [
        [
          'Morning polish',
          'Draw the linen sun-curtains before wiping salt film with jeweler rouge. Uncovered prisms focus morning sunlight hard enough to scorch the lamp table.',
        ],
        [
          'Clockwork governor',
          'Two drops of whale-free watch oil on the fly-vanes hold the ten-second flash within half a beat, even when January frost stiffens the gear train.',
        ],
        [
          'Wick shears',
          'Trim the charred rim flat across before sunset. One ragged corner throws a ribbon of soot onto the upper bullseye in twenty minutes.',
        ],
      ],
      specs: [
        ['Optic order', 'Second-order brass'],
        ['Horizon range', '19 nautical miles'],
        ['Winding cycle', 'Every 3 hours, 40 min'],
      ],
    },
    weather: {
      ribbonLabel: 'Squalls',
      title: 'Line Squalls',
      tocSummary: 'Backing swell, cloud shelves, and fast barometer drops',
      summary: 'Winter gales announce themselves an hour before the first gust hits.',
      body: 'Long before whitecaps show under the headland, a heavy cross-swell begins rolling in against the tide. Watch the western horizon for a low slate bank with a flat underside, and check whether the mercury drops two tenths inside an hour. Latch the lantern gallery hatch before the wind shifts.',
      buttonLabel: 'Open the field signs  →',
      targetSpread: 4,
      footerNote: 'Recorded across twelve winter seasons at North Head',
      notes: [
        [
          'Cross-swell at the bar',
          'When long groundswell cuts across local wind chop at forty degrees, a cold front is usually less than forty miles offshore.',
        ],
        [
          'Lantern draft vents',
          'Close the windward floor vents two notches before a squall arrives so sudden downdrafts do not flatten the mantle flame.',
        ],
        [
          'Gallery glass rime',
          'Keep warm vinegar water ready during sleet. Frozen salt crust cuts beam range in half faster than heavy rain.',
        ],
      ],
      specs: [
        ['Warning lead', '45 to 75 minutes'],
        ['Barometer drop', '0.20 inHg / hour'],
        ['Peak gusts', '55 to 68 knots NW'],
      ],
    },
  },
  fieldSigns: [
    {
      season: 'AUTUMN',
      category: 'BAROMETER',
      title: 'Fast rise after a south gale brings clear, sharp northwest gusts',
      shortLabel: 'Brisk clearing',
      observation:
        'Mariners relax too soon when rain stops; a steep rise in the glass often brings the hardest crosswind over the bar.',
      targetSpread: 5,
    },
    {
      season: 'WINTER',
      category: 'SOUND & FOG',
      title: 'Dense sea fog can mute the bronze bell dead upwind within half a mile',
      shortLabel: 'Sound shadows',
      observation:
        'Warm air riding over cold tide bends sound upward, so vessels close under the cliff hear the echo after boats two miles out.',
      targetSpread: 5,
    },
    {
      season: 'SPRING',
      category: 'NIGHT SKY',
      title: 'A wide grease-halo around the moon marks high ice before warm rain',
      shortLabel: 'Cirrus halo',
      observation:
        'Count the hours between the first pale ring and thickening altostratus; eight times out of ten, steady rain follows by dawn.',
      targetSpread: 5,
    },
    {
      season: 'SUMMER',
      category: 'TIDE RIP',
      title: 'Flat slicks curving past the reef show where ebb current meets cold upwelling',
      shortLabel: 'Kelp lines',
      observation:
        'Small launches lose steerage crossing the foam seam at half-ebb; hold two cables south until slack water settles.',
      targetSpread: 5,
    },
    {
      season: 'ALL YEAR',
      category: 'LANTERN',
      title: 'Blue tint at the wick base means clean draft; orange tails mean damp oil',
      shortLabel: 'Flame color',
      observation:
        'Condensation in the service tank settles overnight. Draw off half a cup from the brass sump tap before lighting up.',
      targetSpread: 6,
    },
    {
      season: 'WINTER',
      category: 'SEA BIRDS',
      title: 'Petrels holding inside the cove at noon signal rough water beyond the point',
      shortLabel: 'Lee shelter',
      observation:
        'Offshore feeders rarely come inside the breakwater unless steep swell is already stacking on the outer bank.',
      targetSpread: 6,
    },
  ],
  ledgerHeading: 'Station Stores',
  ledgerIntro:
    'Checked at the end of every relief week before the supply tender crosses from the harbor.',
  ledgerItems: [
    {
      label: 'Refined lamp oil',
      detail: '42 gallons in Tin Casks A & B',
      targetSpread: 2,
    },
    {
      label: 'Concentric cotton wicks',
      detail: '18 braided spools · dry locker',
      targetSpread: 2,
    },
    {
      label: 'Fog-bell clockwork cable',
      detail: 'Inspected & greased · zero frayed strands',
      targetSpread: 4,
    },
    {
      label: 'Spare ruby & clear panes',
      detail: '6 storm panes crated in cork',
      targetSpread: 3,
    },
  ],
  handoffHeading: 'Relief Handoff',
  handoffIntro:
    'Sign the desk log before stepping off watch, or jump back to any section using the silk ribbons below the fore-edge.',
  handoffLinks: [
    ['Return to Contents  →', 1],
    ['Review Fresnel Lens care  →', 2],
  ],
};
