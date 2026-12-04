/*
TEST DATA (development only): the "Replace with test data" button on the report page.
It appears only with `npm run dev` and is left out of the live site's build.
- testReport: for EVERY section, a realistic and consistent entry: rating, every
  checklist answer, comments, notes, and for Marginal/Defective items a recommendation
  and urgency. It replaces what the report had.
- testPhotos: 5 or 6 real photos per section (2 for sections not inspected),
  downloaded in the browser from Wikimedia Commons (free licences; each file's page
  names its author and licence). The photos were picked by hand and checked to show
  what each section is about, and each has a short caption written for it (PHOTOS).
  If a photo can't be downloaded, a plain drawn "Test photo" picture fills in.
For trying the AI descriptions and the PDFs only; never for a real client's report.
*/
import { suggestedComments } from "../model/report-model.js";

const DEFAULT_REC =
  "Have a qualified contractor evaluate and repair as needed.";

// House inspection checklist: one consistent picture of a 1998 detached home in
// Ontario, inspected in December.
const SAMPLE = {
  "exterior.overview": {
    rating: "pass",
    fields: { overall: "Good", access: "Fully accessible", safety: "no" },
    comments: ["Lot well maintained"],
    notes:
      "Two-storey detached home with brick and vinyl cladding and an attached two-car garage. The lot is landscaped, with a paved driveway and front walkway.",
  },
  "exterior.grading": {
    rating: "marginal",
    fields: { grading: "Slopes toward house", drainage: "Ponding observed" },
    comments: [
      "Negative grading toward house",
      "Water ponding near foundation",
    ],
    notes:
      "At the rear left corner the soil slopes toward the house, and water was pooling beside the foundation. The downspout there empties right at the wall.",
    rec: "Regrade the soil so it slopes away from the house for at least 1.8 m, and add a downspout extension.",
    urgency: "soon",
  },
  "exterior.walls": {
    rating: "pass",
    fields: { cladding: "Brick", condition: "Good", water: "no" },
    comments: ["Caulking intact around windows"],
    notes:
      "Brick veneer on the lower floor and vinyl siding above. Mortar joints and siding are in good condition, with caulking intact around windows and pipes.",
  },
  "exterior.windows": {
    rating: "marginal",
    fields: {
      windows: "Functional",
      seals: "Condensation observed",
      doors: "Functional",
    },
    comments: ["Failed seal — fogged glass", "Missing weatherstripping"],
    notes:
      "Two windows in the front bedroom show fogging between the panes. Weatherstripping at the rear patio door is worn.",
    rec: "Replace the two failed sealed glass units and the patio door weatherstripping.",
    urgency: "monitor",
  },
  "exterior.decks": {
    rating: "defective",
    fields: { structure: "Sound", railings: "Loose" },
    comments: ["Loose or missing railing", "Loose stairs"],
    notes:
      "The handrail on the front steps is loose and moves when pushed, and the bottom tread is loose.",
    rec: "Have a carpenter secure the handrail and the loose tread before moving in.",
    urgency: "immediate",
  },
  "exterior.garage": {
    rating: "pass",
    fields: { door: "Functional", separation: "yes" },
    comments: ["Auto-reverse tested and working"],
    notes:
      "Attached two-car garage. The door opener reversed when tested, and the door into the house is a self-closing fire door.",
  },
  "roof.covering": {
    rating: "marginal",
    fields: {
      material: "Asphalt shingles",
      condition: "Curling or cracking",
      method: "Drone",
      age: "18–20 years",
    },
    comments: [
      "Curling or cracked shingles",
      "Granule loss",
      "Near end of service life",
    ],
    notes:
      "Asphalt shingles, about 18 to 20 years old, viewed by drone. Shingles on the south slope are curling and lifting, with granule loss in places.",
    rec: "Have a roofer repair the lifted shingles now, and plan to replace the roof within 2 to 5 years.",
    urgency: "soon",
  },
  "roof.flashing": {
    rating: "pass",
    fields: { penetrations: "Properly sealed", flashing: "Good" },
    comments: ["Sealant intact at vents"],
    notes:
      "Flashing at the chimney, plumbing vents and roof-to-wall joints is in place and sealed.",
  },
  "roof.gutters": {
    rating: "marginal",
    fields: { gutters: "Clogged", discharge: "Too close to foundation" },
    comments: ["Clogged gutters", "Missing extensions"],
    notes:
      "The rear gutters are full of leaves, and two downspouts empty right beside the foundation.",
    rec: "Clean the gutters and add downspout extensions that carry water at least 1.8 m from the house.",
    urgency: "soon",
  },
  "roof.chimney": {
    rating: "not_inspected",
    reason: "Weather conditions",
    comments: ["Snow cover on the roof"],
    notes:
      "The chimney crown could not be seen from the ground or by drone because of snow cover.",
  },
  "structure.foundation": {
    rating: "marginal",
    fields: { type: "Poured concrete", cracks: "Moderate", water: "no" },
    comments: ["Vertical crack", "Efflorescence"],
    notes:
      "A crack about 3 mm wide runs down from the corner of the east basement window. It was dry today, with light white deposits beside it.",
    rec: "Seal the crack and watch it; have a foundation specialist look at it if it widens or leaks.",
    urgency: "monitor",
  },
  "structure.basement": {
    rating: "marginal",
    fields: { moisture: "Efflorescence", framing: "Sound" },
    comments: ["Damp walls"],
    notes:
      "White mineral deposits on the lower wall of the storage room show that moisture has come through the wall in the past. The framing is sound.",
    rec: "Fix the grading and downspouts outside, and check this wall after heavy rain.",
    urgency: "monitor",
  },
  "interior.living": {
    rating: "pass",
    fields: { ceiling: "Good", flooring: "Good" },
    comments: ["No stains on ceilings"],
    notes:
      "Walls, ceilings and floors in the living areas and bedrooms are in good condition for the age of the home. Windows open and close normally.",
  },
  "interior.kitchen": {
    rating: "pass",
    fields: {
      cabinets: "Good",
      countertops: "Good",
      appliances: "Operational",
    },
    comments: ["Appliances tested and working"],
    notes:
      "Cabinets and countertops are in good condition. The stove, fridge, dishwasher and range hood worked when tested, and the counter receptacles are GFCI-protected.",
  },
  "interior.bathrooms": {
    rating: "marginal",
    fields: {
      toilet: "Loose",
      sink: "Functional",
      pressure: "Normal",
      moisture: "no",
    },
    comments: ["Loose toilet", "Failed caulking at tub"],
    notes:
      "Three bathrooms. The main bathroom toilet is loose at the floor and the tub caulking is cracked. Fixtures worked and the water pressure was normal.",
    rec: "Have a plumber reset the toilet with a new seal, and recaulk the tub.",
    urgency: "soon",
  },
  "interior.stairs": {
    rating: "pass",
    fields: { stairs: "Stable", handrail: "Secure", riser: "7.5", tread: "10" },
    comments: ["Handrails secure"],
    notes:
      "The main stairs are stable, with even risers and secure handrails on both flights.",
  },
  "hvac.heating": {
    rating: "pass",
    fields: {
      type: "Forced-air furnace",
      fuel: "Natural gas",
      combustion: "Safe",
      age: "12 years",
    },
    comments: ["Service recommended"],
    notes:
      "Natural gas forced-air furnace, about 12 years old. It started, ran and shut down normally, and the venting looked normal. Annual servicing is recommended.",
  },
  "hvac.cooling": {
    rating: "not_inspected",
    reason: "Weather conditions",
    comments: ["Too cold to run the air conditioner"],
    notes:
      "The outdoor temperature was below 15 °C, so the air conditioner was not run to avoid damaging it.",
  },
  "hvac.ventilation": {
    rating: "pass",
    fields: { exhaust: "Functional", hrv: "Not present" },
    comments: ["Kitchen fan vents outside"],
    notes:
      "Bathroom and kitchen exhaust fans work. There is no heat recovery ventilator (HRV).",
  },
  "hvac.distribution": {
    rating: "marginal",
    fields: { ducts: "Good", filter: "Dirty" },
    comments: ["Dirty filter"],
    notes:
      "The metal ductwork is in good condition, but the furnace filter is dirty.",
    rec: "Replace the furnace filter now and check it every 3 months.",
    urgency: "soon",
  },
  "electrical.panel": {
    rating: "defective",
    fields: {
      panel: "Breaker panel",
      capacity: "200 Amp",
      grounding: "Properly grounded",
      exposed: "yes",
    },
    comments: ["Missing knockout covers", "Double-tapped breaker"],
    notes:
      "200 A breaker panel, properly grounded. One knockout on the right side has no cover, leaving an opening into the panel, and one breaker has two wires under one screw.",
    rec: "Have a licensed electrician install a knockout filler plate and correct the double-tapped breaker.",
    urgency: "immediate",
  },
  "electrical.wiring": {
    rating: "pass",
    fields: { type: "Copper", condition: "Good", splices: "no" },
    comments: ["Cables secured"],
    notes:
      "Copper branch wiring where visible, properly secured, with no open splices or loose cables.",
  },
  "electrical.receptacles": {
    rating: "defective",
    fields: {
      receptacles: "Loose",
      gfciKitchen: "pass",
      gfciBathroom: "defective",
      gfciExterior: "pass",
    },
    comments: ["GFCI does not trip", "Loose receptacle"],
    notes:
      "Receptacles were tested in every room. The receptacle next to the main bathroom sink is not GFCI-protected, and one bedroom receptacle is loose in the wall.",
    rec: "Have an electrician add GFCI protection for the bathroom receptacle and secure the loose one.",
    urgency: "immediate",
  },
  "electrical.lighting": {
    rating: "pass",
    fields: { lighting: "Functional", fixtures: "Secure" },
    comments: ["All lights tested"],
    notes:
      "Lights and ceiling fans worked when tested, and fixtures are secure.",
  },
  "electrical.alarms": {
    rating: "defective",
    fields: { smoke: "Present & tested", co: "Missing" },
    comments: ["Missing CO alarm", "Alarms not interconnected"],
    notes:
      "Smoke alarms are on every level and sounded when tested, but there is no carbon monoxide alarm near the bedrooms although the furnace and water heater burn gas.",
    rec: "Install a carbon monoxide alarm outside the sleeping area right away.",
    urgency: "immediate",
  },
  "plumbing.supply": {
    rating: "pass",
    fields: { material: "Copper", shutoff: "Functional", leaks: "no" },
    comments: ["Main shut-off works"],
    notes:
      "Copper supply pipes. The main shut-off valve in the basement works, and no leaks were seen.",
  },
  "plumbing.drains": {
    rating: "pass",
    fields: { flow: "Normal", corrosion: "None" },
    comments: ["Drains flowed normally"],
    notes:
      "ABS plastic drain pipes. All fixtures drained normally, with no leaks at the traps.",
  },
  "plumbing.heater": {
    rating: "defective",
    fields: {
      fuel: "Natural gas",
      capacity: "50 gal",
      age: "9 years",
      valve: "Missing discharge pipe",
    },
    comments: ["Missing discharge pipe"],
    notes:
      "50-gallon natural gas water heater, about 9 years old. The temperature and pressure relief valve has no discharge pipe.",
    rec: "Have a plumber add a discharge pipe ending about 150 mm above the floor.",
    urgency: "immediate",
  },
  "plumbing.sump": {
    rating: "pass",
    fields: { present: "yes", operation: "Operational (float tested)" },
    comments: ["Check valve present"],
    notes:
      "Sump pump in the basement. It started when the float was lifted and pumped the water outside.",
  },
  "attic.space": {
    rating: "marginal",
    fields: { access: "Entered", moisture: "Staining" },
    comments: ["Water stains on sheathing", "Bathroom fan vents into attic"],
    notes:
      "The attic was entered. There is dark staining on the roof boards near the bathroom fan, whose duct ends in the attic. The boards were dry when tested with a moisture meter.",
    rec: "Connect the bathroom fan duct to a roof or wall vent so the moist air goes outside.",
    urgency: "soon",
  },
  "attic.insulation": {
    rating: "pass",
    fields: { type: "Blown fibreglass", depth: "12", ventilation: "Adequate" },
    comments: ["Soffit vents clear"],
    notes:
      "Blown fibreglass, about 12 inches deep and evenly spread. Soffit and roof vents give good ventilation.",
  },
  "specialist.radon-measurement": {
    rating: "pass",
    fields: {
      result: "Within normal range",
      measurement: "165 Bq/m³ over 48 hours",
    },
    comments: ["Below the 200 Bq/m³ guideline"],
    notes:
      "48-hour radon test in the basement: 165 Bq/m³, below the Canadian guideline of 200 Bq/m³. A 3-month winter test would confirm the yearly level.",
  },
  "specialist.thermal-imaging": {
    rating: "marginal",
    fields: {
      result: "Needs attention",
      measurement: "North bedroom ceiling about 6 °C cooler",
    },
    comments: ["Missing insulation", "Air leakage"],
    notes:
      "The thermal scan from inside shows cold areas at the north bedroom ceiling and around the attic hatch, which suggests missing insulation and air leaks.",
    rec: "Add insulation above the north bedroom and weatherstrip the attic hatch.",
    urgency: "monitor",
  },
  "specialist.drone-aerial-inspection": {
    rating: "pass",
    fields: {
      result: "Within normal range",
      measurement: "All roof slopes photographed",
    },
    comments: ["All slopes visible from the drone"],
    notes:
      "Drone photographs cover every roof slope, the chimney area and the gutters.",
  },
};

// Photos for each section: Wikimedia Commons files picked by hand and checked to
// show what the section is about, each with a caption written for it.
// [file title on commons.wikimedia.org, caption]
const PHOTOS = {
  house: [
    ["Bigger single-family home.jpg", "Front of the house"],
    ["Big single-family home 2.jpg", "Front of the house"],
  ],
  "exterior.overview": [
    ["Big single-family home 2.jpg", "Front of the house and attached garage"],
    ["$1000000 house.jpg", "Front of the house"],
    ["1 million dollar home.jpg", "Front and side of the house"],
    ["McClure House.jpg", "View of the house from the street"],
    ["Sayers-Larson Residence IDM 16326.jpg", "House and front lawn"],
    ["Bigger single-family home.jpg", "Front elevation"],
  ],
  "exterior.grading": [
    ["Downspout (43647598595).jpg", "Downspout emptying next to the wall"],
    [
      "Downspout, Ashland (Henry Clay Estate), Sycamore Road and Richmond Road, Ashland Park, Lexington, KY.jpg",
      "Downspout at the foundation",
    ],
    ["Back-garden.JPG", "Rear yard"],
    [
      "Anacortes - downspout on port building 01.jpg",
      "Downspout and base of the wall",
    ],
    [
      "003 2019 09 26 Regenwasserableitung.jpg",
      "Rainwater outlet at ground level",
    ],
    [
      "GEORGE HARCOURT RESIDENCE 2012-09-10 18-37-35.jpg",
      "Lot and lawn around the house",
    ],
    ["Adare House 2.jpg", "Side yard"],
    [
      "Anacortes - downspout on port building 02.jpg",
      "Downspout discharge at the wall",
    ],
  ],
  "exterior.walls": [
    ["Voegwerk geknipt 1010129.jpg", "Brick veneer and mortar joints"],
    [
      "2008 06 04 - Russett - Concord Park inner wall 1.JPG",
      "Vinyl siding on the wall",
    ],
    ["Vinyl-siding.jpg", "Vinyl siding close-up"],
    ["Muro de ladrillo.jpg", "Brick wall close-up"],
    [
      "2008 06 04 - Russett - Concord Park inner wall 2.JPG",
      "Vinyl siding and trim",
    ],
    ["10x12 Vinyl Manor.jpg", "Vinyl siding and window trim"],
  ],
  "exterior.windows": [
    ["CondensInDubbelGlas.jpg", "Fogging between the panes of a sealed window"],
    ["Tears inside window's glass.JPG", "Condensation inside the glass unit"],
    ["Upvc Patio doors.JPG", "Rear patio door"],
    ["Buée.jpg", "Fogged window"],
    ["Double glazed Units.JPG", "Double-glazed window"],
    ["Bleekman zimmer.jpg", "Bedroom windows"],
    ["Sprossenfenster 03.jpg", "Condensation on a window"],
  ],
  "exterior.decks": [
    [
      "223 King Street East Kingston side entrance.JPG",
      "Entrance steps and railing",
    ],
    ["Front Porch of Cold Comfort Farm.jpg", "Front porch and handrail"],
    [
      "Porch center steps at farmhouse at Kelvin A. Lewis farm in Creeds.jpg",
      "Worn porch steps",
    ],
    ["Newfoundland 2012 (8208291511).jpg", "Porch steps"],
    [
      "White house with a porch and a picket fence, Quebec City.jpg",
      "Front porch",
    ],
    [
      "House porch with flowers and a red chair, Quebec City.jpg",
      "Porch and steps",
    ],
    [
      "Hawthorne Cottage Brigus Newfoundland August 2012 (4).jpg",
      "Porch railing",
    ],
  ],
  "exterior.garage": [
    [
      "House with a brick ground floor and a garage, Quebec City.jpg",
      "Attached garage",
    ],
    [
      "Oak sectional garage door with wireless remote control opening.jpg",
      "Sectional garage door",
    ],
    ["Electric eye for garage door opener.jpg", "Garage door safety sensor"],
    ["Garage door opener.jpg", "Garage door opener"],
    ["Manitoba garage door.jpg", "Garage door"],
    [
      "LiftMaster Security+ 2.0 P3 Garage Door Motor Opener.jpg",
      "Garage door opener motor",
    ],
    ["20 Kenninghall Boulevard (6108737476).jpg", "Garage and driveway"],
  ],
  "roof.covering": [
    ["Asphalt shingles damage.jpg", "Damaged asphalt shingles"],
    [
      "Faster wear of asphalt shingles along eaves.JPG",
      "Worn shingles along the eaves",
    ],
    [
      "Failure of asphalt shingles allowing roof leakage.JPG",
      "Lifted and failed shingles",
    ],
    ["Damaged shingles.jpg", "Curling shingles"],
    ["Gloeocapsa Magma on Shingles.jpg", "Algae staining on the shingles"],
    ["Shingle Roof 1 2017-04-21.jpg", "Asphalt shingle roof slope"],
    ["Shingle Roof 2 2017-04-21.jpg", "Asphalt shingle roof slope"],
  ],
  "roof.flashing": [
    [
      "-2020-02-28 Lead flashing around a chimney stack, Trimingham.JPG",
      "Flashing around the chimney",
    ],
    [
      "Backside chimney through flashing counter flashing (245174019).jpg",
      "Chimney counter-flashing",
    ],
    [
      "Gambrel rake to skirt roof flash or site art (245181685).jpg",
      "Roof-to-wall flashing",
    ],
    ["Solar Cool Attic Vent.jpg", "Roof vent"],
    [
      "NPS mason installs copper flashing between the reconstructed brick chimney and the soon to be installed cedar roof. (0648403b-6dc3-4235-9dfd-7e7bbf6e075c).jpg",
      "Flashing at the chimney",
    ],
    ["Chimney in Graz.jpg", "Chimney and roof joint"],
  ],
  "roof.gutters": [
    ["Gutter in need of cleaning.jpg", "Gutter full of leaves"],
    ["Dachkasten1.jpg", "Gutter and fascia"],
    ["Dachkasten3.jpg", "Gutter and downspout outlet"],
    ["Dachkasten4.jpg", "Gutter at the eave"],
    ["Cleaned gutter.jpg", "Front gutter, clear"],
    [
      "2008 06 04 - Russett - Concord Park inner wall 2.JPG",
      "Downspout on the wall",
    ],
  ],
  "roof.chimney": [
    ["1145, Côte des Érables (3).JPG", "Chimney seen from the ground"],
    ["Chimneys.JPG", "Brick chimney"],
    ["Chimney 5166 ubt.JPG", "Chimney above the roof"],
    ["Chimney red.jpg", "Brick chimney and roof"],
  ],
  "structure.foundation": [
    [
      "Detail of vertical crack in concrete retaining wall at Medway Park Sports Centre, Gillingham, Kent, England.jpg",
      "Vertical crack in the concrete wall",
    ],
    ["Crack (2136639056).jpg", "Crack close-up"],
    [
      "Concrete wall cracking as steel reinforcing corrodes and swells 9058.jpg",
      "Crack in the concrete wall",
    ],
    [
      "Filled foundation cracks by subsidence in Baba, Kohoku.jpg",
      "Patched foundation cracks",
    ],
    [
      "Concrete wall cracking as its steel reinforcing cracks and swells 9061v.jpg",
      "Crack with staining",
    ],
    [
      "Concrete wall cracking as its steel reinforcing cracks and swells 9061.jpg",
      "Crack along the wall",
    ],
  ],
  "structure.basement": [
    [
      "Secondary efflorescence 1 of 2.jpg",
      "White mineral deposits on the wall",
    ],
    ["Efflorescence0663253.JPG", "Efflorescence on the lower wall"],
    ["Secondary efflorescence 2 of 2.jpg", "Efflorescence close-up"],
    [
      "University National Bank building - unfinished basement room and rear stairway.jpg",
      "Unfinished basement room",
    ],
    [
      "Robert moses secondary efflorescence 2.jpg",
      "Efflorescence on the concrete",
    ],
    ["Ausblühungen fd (1).JPG", "Mineral deposits on the wall"],
    ["Ausblühungen fd (2).JPG", "Mineral deposits close-up"],
  ],
  "interior.living": [
    ["Calgary East Village Airbnb (38265369586).jpg", "Living room"],
    [
      "Black California shutters fitted to living room window in Toronto.jpg",
      "Living room window",
    ],
    ["Furnished living room. (Unsplash).jpg", "Family room"],
    ["Living Room 1 (2098584527).jpg", "Living room"],
    ["Living Room 2 (2099364614).jpg", "Living room"],
    ["Living Room (3650655376).jpg", "Living room"],
  ],
  "interior.kitchen": [
    ["Kitchen with island.jpg", "Kitchen and island"],
    ["FROMM3.jpg", "Kitchen"],
    ["Kitchen stone countertops.jpg", "Countertops"],
    ["Kitchen cabinets drawers installed.jpg", "Cabinets and drawers"],
    ["California Kitchen Range Hood.jpg", "Range hood"],
    ["Kitchen cabinet display 2009 with bend.jpg", "Cabinets and backsplash"],
  ],
  "interior.bathrooms": [
    ["Residential Bathroom.jpg", "Main bathroom"],
    [
      "9 Irving A 2014 new flooring in bathroom.JPG",
      "Toilet and bathroom floor",
    ],
    ["Toilet and tub, in-use bathroom, Highwic.jpg", "Toilet and tub"],
    ["Old bathroom with subway tiles.JPG", "Tub surround"],
    [
      "JP 日本 Japan 京都四条河原町FORZA酒店 Hotel Forza Kyoto Shijo Kawaramachi room toilet n bathroom June 2026 N13P 08.jpg",
      "Bathtub and fixtures",
    ],
    [
      "HK Central IFC 21th Floor - Double Cove Show Flat toilet bathroom Oct-2012.jpg",
      "Toilet and vanity",
    ],
  ],
  "interior.stairs": [
    ["Holztreppe 2.jpg", "Main stairs"],
    ["Bolestraszyce, pałac Michałowskich, schody.JPG", "Stairs and handrail"],
    ["Dagupan55jf.JPG", "Stair railing"],
    ["2014-04-21 IMG 7233 최광모.JPG", "Stair treads"],
    [
      "Bunde - Steinhausstraße - 64Steinhaus in 02 ies.jpg",
      "Stairs to the upper floor",
    ],
    ["Rybnik, Raciborska 11, wnętrze.jpg", "Stairwell"],
  ],
  "hvac.heating": [
    ["Condensing Forced Air Gas Furnace.jpg", "Gas forced-air furnace"],
    ["Gasfurnace.jpg", "Furnace"],
    ["Condensing Furnace Outlet.jpg", "Furnace vent pipes outside"],
    ["Aardgasfornuisvlam.jpg", "Gas burner flame"],
    ["Digital thermostat wall.JPG", "Thermostat"],
    ["A touch-screen programmable thermostat.jpg", "Programmable thermostat"],
    ["Central heating unit.jpg", "Heating unit"],
  ],
  "hvac.cooling": [
    [
      "Condenser unit for central air conditioning.JPG",
      "Air conditioner outdoor unit",
    ],
    ["Air Conditioning Units circa 1995.JPG", "Outdoor condenser units"],
    ["AC outdoor.jpg", "Air conditioner outdoor unit"],
  ],
  "hvac.ventilation": [
    ["Bathroom ceiling with vent.jpg", "Bathroom exhaust fan"],
    [
      "Panasonic ELECTRIC BATHROOM DRYER VENTILATION FAN FV-54BDT2C.jpg",
      "Bathroom fan",
    ],
    ["Broan Range Hood.jpg", "Kitchen range hood"],
    [
      "General Electric Oven Exhaust Hood Model N320 003AD, IMG01.jpg",
      "Range hood fan and light",
    ],
    ["Range hood exhaust pipe.jpg", "Range hood duct"],
    ["Four-blade ceiling ventilator.jpg", "Exhaust fan"],
  ],
  "hvac.distribution": [
    ["A dirty cabin filter.jpg", "Dirty air filter"],
    ["Assorted ducting.jpg", "Metal ductwork"],
    ["Air duct.jpg", "Supply duct"],
    ["Ductos UMA.JPG", "Ductwork"],
    ["Air filter, opel astra(2).JPG", "Air filter"],
    ["Construction jury rigs galore.jpg", "Ductwork in the ceiling"],
  ],
  "electrical.panel": [
    ["ElectricalPanel.jpg", "Main electrical panel"],
    ["Electrical panel opened.jpg", "Panel with the cover removed"],
    [
      "Inside a residential electrical control panel.jpg",
      "Breakers and wiring inside the panel",
    ],
    [
      "Electrical panel with exposed wiring in a residential setting.jpg",
      "Panel wiring",
    ],
    [
      "Electrical panel and subpanel with cover removed from subpanel.jpg",
      "Panel and subpanel",
    ],
    ["EEUU(GE)BreakerpanelInnards.jpg", "Breaker connections"],
    ["OpenClosedPanelboardEEUU(GE)CloseupTop.jpg", "Breakers close-up"],
  ],
  "electrical.wiring": [
    ["Electrical-wiring-rough-in.jpg", "Branch wiring in the framing"],
    ["Romex cable.agr.jpg", "Copper cable"],
    ["Wall Circuit Breaker and Wiring.jpg", "Wiring at the panel"],
    ["US electrical switches and breaker panel.jpg", "Wiring and switches"],
    ["Junction boxes Img 1 1720862763562.jpg", "Junction boxes"],
    ["Exposed Wall Wiring and Breaker Box.jpg", "Wiring at a breaker box"],
  ],
  "electrical.receptacles": [
    ["Receptacle tester demonstration.jpg", "Receptacle checked with a tester"],
    ["Residential GFCI receptacle.jpg", "GFCI receptacle"],
    ["Outlet (5605095046).jpg", "Standard receptacle, no GFCI"],
    ["Electrical outlet with label.jpg", "Receptacle"],
    ["USA receptacle tester.jpg", "Receptacle tester"],
    ["GFCIReceptacle.jpg", "GFCI receptacle"],
    ["Electrical-Outlet-8830c.jpg", "Receptacle"],
  ],
  "electrical.lighting": [
    ["Ceiling fan with lamp.jpg", "Ceiling fan and light"],
    [
      "Dining Room Fixture Ceiling Light 7546 Brushed Brass.jpg",
      "Dining room light",
    ],
    [
      "Light & Air - Ceiling fan with light, Mid-City New Orleans.jpg",
      "Ceiling fan with light",
    ],
    ["Electric residential lighting dimmer switch.JPG", "Dimmer switch"],
    ["How to wire ceiling light fixture.JPG", "Ceiling light"],
    ["Ceiling fan 2013-10-26 17-51.jpg", "Ceiling fan"],
  ],
  "electrical.alarms": [
    [
      "Smoke detector on the stretch ceiling (02).jpg",
      "Smoke alarm on the ceiling",
    ],
    ["Heimrauchmelder.jpg", "Smoke alarm"],
    ["Brandalarm.jpg", "Smoke alarm"],
    ["Smoke detector, Russia (12).jpg", "Smoke alarm"],
    [
      "Carbon monoxide alarm.jpg",
      "Carbon monoxide alarm, needed near the bedrooms",
    ],
    ["Détecteur de monoxyde de carbone.JPG", "Carbon monoxide alarm"],
    [
      "Carbon monoxide detector 1 2018-03-01.jpg",
      "Plug-in carbon monoxide alarm",
    ],
  ],
  "plumbing.supply": [
    ["Copper water pipes.jpg", "Copper supply pipes"],
    [
      "Copper Water Pipes and Water Line Shutoff.jpg",
      "Main water shut-off valve",
    ],
    ["Pipes-20080521.jpg", "Copper pipes"],
    ["Stopcock.jpg", "Shut-off valve"],
    ["Contador contador.jpg", "Water meter"],
    ["SinkPlumbing.jpg", "Supply lines under the sink"],
    [
      "Copper pipes with and without fibreglass insulation asj.jpg",
      "Copper pipes in the basement",
    ],
  ],
  "plumbing.drains": [
    ["Under Sink - PVC Piping.jpg", "Drain under the sink"],
    ["247 Home Rescue back of sink plumbing.jpg", "Sink drain and trap"],
    ["Brass P trap.jpg", "Sink trap"],
    ["Sifon.JPG", "Drain trap"],
    ["Siphon (fcm).jpg", "Sink drain"],
    ["Drain hole in the office garage.jpg", "Floor drain"],
  ],
  "plumbing.heater": [
    [
      "Rheem home gas water heater tank - newly installed.jpg",
      "Gas water heater",
    ],
    ["Rheem home gas water heater tank - Dial.jpg", "Water heater gas control"],
    ["Waterheater.jpg", "Water heater"],
    [
      "Water heater dial - Easy Set Thermostat, gas powered.jpg",
      "Temperature dial",
    ],
    ["Water heater .jpg", "Water heater and piping"],
    ["EnergyGuide Water Heater.jpg", "Water heater label"],
    ["Hot water heater with pipe.jpg", "Water heater piping"],
  ],
  "plumbing.sump": [
    [
      "2023-07-30 20 08 07 A newly-installed sump pump in the basement of a house along Aquetong Lane in the Mountainview section of Ewing Township, Mercer County, New Jersey.jpg",
      "Sump pump in the pit",
    ],
    [
      "2023-07-30 20 08 18 A newly-installed sump pump in the basement of a house along Aquetong Lane in the Mountainview section of Ewing Township, Mercer County, New Jersey.jpg",
      "Sump pump and discharge pipe",
    ],
    [
      "2023-07-30 20 08 25 A newly-installed sump pump in the basement of a house along Aquetong Lane in the Mountainview section of Ewing Township, Mercer County, New Jersey.jpg",
      "Sump pump float",
    ],
    ["Pump sump (3190648767).jpg", "Sump pit"],
    ["Sump pump AC.jpg", "Sump pump"],
    ["Steam Powered Sump Pump 1 (cropped).jpg", "Sump pump float switch"],
  ],
  "attic.space": [
    ["Rökerigatan 11, 2010c.jpg", "Attic framing"],
    ["Attic hatch in old house.jpg", "Attic hatch"],
    [
      "Wood moisture meter reading for wikipedia.jpg",
      "Moisture meter on the roof boards",
    ],
    ["Roof trusses, St Hilary's.jpg", "Roof trusses"],
    [
      "Bermuda (UK) image number 113 rafters at a bus stop.jpg",
      "Rafters and roof boards",
    ],
    ["Dakota Roos 2014-10-03 (Unsplash).jpg", "Roof framing"],
    ["Endelave kirke loft.jpg", "Attic space"],
  ],
  "attic.insulation": [
    ["AtticInsulation.jpg", "Attic insulation"],
    ["Housing insulation by Matthew Bisanz.JPG", "Fibreglass insulation"],
    ["Attic Organized 1.JPG", "Insulation between the joists"],
    ["Fiberglass in Ceiling.JPG", "Fibreglass insulation"],
    ["Insulating attic (49525467656).jpg", "Attic insulation"],
    [
      "Installing installation in an attic (9337).jpg",
      "Insulation in the attic",
    ],
  ],
  "specialist.radon-measurement": [
    ["Radon detector.jpg", "Radon monitor reading"],
    ["Radon test kit.jpg", "Radon test kit"],
    [
      "NSA Naples, Italy Radon Detector Collection (9333289).jpg",
      "Placing a radon detector",
    ],
    [
      "NSA Naples, Italy Radon Detector Collection (9333290).jpg",
      "Radon detector placement",
    ],
    ["Radon common entry points.jpg", "Where radon enters a house"],
    [
      "NSA Naples, Italy Radon Detector Collection (9333294).jpg",
      "Collecting the radon detectors",
    ],
  ],
  "specialist.thermal-imaging": [
    [
      "Passivhaus thermogram gedaemmt ungedaemmt.png",
      "Thermal image: insulated and uninsulated areas",
    ],
    [
      "FensterIR Blower Door.jpg",
      "Thermal image of a window during a blower door test",
    ],
    ["Elektroheizung Wärmebildkamera.jpg", "Thermal image of an interior wall"],
    ["Termovizní snímek rodinného domu.jpg", "Thermal image of the house"],
    ["Termopilt näitab soojuskadu.jpg", "Thermal image showing heat loss"],
    ["Termowizja.jpg", "Thermal and normal photo of the house"],
    ["Thermografie Giebelseite.jpg", "Thermal image of the gable wall"],
  ],
  "specialist.drone-aerial-inspection": [
    [
      "Top down view of Ainsley House in Campbell, California.jpg",
      "Roof from above",
    ],
    ["Drone view of houses (Unsplash).jpg", "Roofs from the drone"],
    [
      "Reddick Mansion House - Restored - Drone Photo.jpg",
      "Drone photo of the roof",
    ],
    ["Markham-suburbs aerial-edit2.jpg", "Aerial view of the street"],
    ["DJI Phantom 4K drone in action.jpg", "Inspection drone"],
    [
      "Drone inspection of Yaquina Head Lighthouse - overhead.jpg",
      "Drone overhead view",
    ],
    ["DJI Phantom 4 Drone (32285759641).jpg", "Drone"],
  ],
  "specialist.septic-system": [
    ["Septic tank image 01.jpg", "Septic tank access"],
    ["Jímka.JPG", "Septic tank lid"],
    ["Septic tank pumping.jpg", "Septic tank pumping"],
    ["Klamath Septic Leach Field.JPG", "Leaching bed area"],
    [
      "Infiltrator Quick4 leach field septic system.jpg",
      "Leaching bed chambers",
    ],
    ["Drain field in progress.jpg", "Leaching bed pipes"],
    ["Japanese septic tank installed.jpg", "Septic tank"],
    ["Septic tank 1.jpg", "Septic tank"],
  ],
  "specialist.well-water-testing": [
    [
      "Electric water well pump with control panel in Shimonomachi, Tosu.jpg",
      "Well pump and controls",
    ],
    ["Water well tank.JPG", "Well pressure tank"],
    ["Hydrophore and pump at sunset.jpg", "Pressure tank and pump"],
    ["Water well and pump in Ferrieres-Bas.jpg", "Well and pump"],
    [
      "Campagne FUTUNA - Echantillons d'eau pour l'analyse de la quantité de manganèse (Ifremer 00572-68448).jpg",
      "Water samples for the lab",
    ],
    [
      "Students Testing Water on World Water Monitoring Day (4049999797).jpg",
      "Water test",
    ],
  ],
  "specialist.mould-assessment": [
    ["Indoor Mold.jpg", "Mould on the wall"],
    [
      "Mold on Ceiling on House on Dublin Street New Orleans after Katrina.jpg",
      "Mould on the ceiling",
    ],
    ["Mold on wall1.jpg", "Mould spots on the wall"],
    [
      "Moldy Shower - Black Mold Growth in Bathroom (46195388355).jpg",
      "Black mould in the shower",
    ],
    ["MoistureMeter1.jpg", "Moisture meter reading"],
    [
      "Post-Katrina Mold in House on Dublin Street Carrollton New Orleans.jpg",
      "Mould growth on the wall",
    ],
  ],
  "specialist.phase-i-environmental-assessment": [
    ["Underground fuel storage tank.JPG", "Underground fuel tank"],
    [
      "Removing underground storage tank Main Street downtown Montpelier VT April 2019.jpg",
      "Old storage tank removal",
    ],
    [
      "Monitoring Well at Lake Richmond, Western Australia, January 2021.jpg",
      "Monitoring well",
    ],
    [
      "Monitoring Well, Morrison Dubuque - Arlington, MA.jpg",
      "Monitoring well cover",
    ],
    [
      "Groundwater monitoring well at Chelungpu Fault Preservation Park.jpg",
      "Groundwater monitoring well",
    ],
    [
      "Monitor Well - streethole cover - Cambridge, MA - DSC02450.jpg",
      "Monitoring well cover",
    ],
    [
      "Underground Storage Tank floated out of ground by flood.jpg",
      "Old underground tank",
    ],
  ],
  "specialist.phase-ii-environmental-assessment": [
    ["Soil Sampling By Ananta.jpg", "Soil sampling"],
    [
      "Justin Stewart takes a soil sample in Kazakhstan.png",
      "Taking a soil sample",
    ],
    ["Groundwater bailer with reel.jpg", "Groundwater bailer"],
    [
      "Collecting Groundwater Samples (08090011) (31702392507).jpg",
      "Collecting groundwater samples",
    ],
    ["Soil samples 29.jpg", "Soil sample"],
    [
      "Close-up view of the groundwater monitoring well at Chelungpu Fault Preservation Park.jpg",
      "Monitoring well",
    ],
  ],
  "specialist.accessibility-assessment": [
    ["Access Ramp 1.JPG", "Entrance ramp"],
    ["FirstBankofUS03.jpg", "Ramp and handrails"],
    ["Grab bar.jpg", "Washroom grab bar"],
    ["(Handicap) Door Push to Open Button.jpg", "Automatic door button"],
    ["Handicap Parking Spots - Accessible Parking.jpg", "Accessible parking"],
    [
      "Sign for accessible entrance (29015744308).jpg",
      "Accessible entrance sign",
    ],
    [
      "Access ramp co-located with stairs Adelaide Street Brisbane 01.jpg",
      "Ramp beside the stairs",
    ],
  ],
  // Commercial and multi-unit checklist sections.
  "exterior.roof": [
    ["EPDM Rubber flat roof Halifax.jpg", "Flat roof membrane"],
    ["EPDM rubber roof - Halifax.jpg", "Roof membrane"],
    [
      "Dornbirn-Flat roof rainwater outlet (flat roof drain)-02ASD.jpg",
      "Roof drain",
    ],
    [
      "Bregenz-Flat roof rainwater outlet (flat roof drain)-01ASD.jpg",
      "Roof drain and gravel",
    ],
    [
      "Dornbirn-Flat roof rainwater outlet (flat roof drain)-01ASD.jpg",
      "Roof drain",
    ],
    [
      "Dornbirn--simple emergency flat roof drainage system-01ASD.jpg",
      "Overflow drain on the flat roof",
    ],
  ],
  "interior.common": [
    ["Office hallway (94641918).jpg", "Corridor"],
    ["Chater House Office lobby 2015.jpg", "Main lobby"],
    [
      "Bell Works Interior Elevator Lobby inside Tower (December 2025).jpg",
      "Lobby",
    ],
    ["Elevator lobby of The Lalu Hotel-04.2024-05-09.jpg", "Elevator lobby"],
    ["Cathay Landmark Office Lobby 2020.jpg", "Lobby"],
    ["Apartment hallway.jpg", "Hallway"],
    [
      "Hallway at the entrance of an apartment building on Rue de Berri in Paris.jpg",
      "Entrance hallway",
    ],
  ],
  "electrical.elevator": [
    ["Elevator machine room.jpg", "Elevator machine room"],
    ["Elevator machine room (55106844062).jpg", "Elevator machine room"],
    [
      "Elevator Machine Room (27200572035).jpg",
      "Elevator machine and controller",
    ],
    [
      "Old elevator machine room with old controller.JPG",
      "Elevator controller",
    ],
    [
      "Superior floor elevators vestibule with flower bouquets at InterContinental Hotel Singapore.jpg",
      "Elevator lobby",
    ],
    [
      "Elevators vestibule with flower bouquets at InterContinental Hotel Singapore.jpg",
      "Elevator doors",
    ],
  ],
  "safety.exits": [
    ["Emergency exit UK 007.jpg", "Exit sign"],
    ["Emergency exit UK 001.jpg", "Exit sign over the door"],
    ["Fire Exit sign missing letters.jpg", "Damaged exit sign"],
    ["Emergency-exit door in NL-LI 2026.jpg", "Emergency exit door"],
    [
      "Sure-Lites emergency exit light 1.jpg",
      "Exit sign with emergency lights",
    ],
    ["Fire extinguisher in wall mount.jpg", "Fire extinguisher"],
  ],
};
// Sections that show the same things as a house section.
const SAME_PHOTOS = {
  "exterior.envelope": "exterior.walls",
  "interior.washrooms": "interior.bathrooms",
  "hvac.safety": "hvac.heating",
  "safety.alarms": "electrical.alarms",
};
// Any other section: photos of its category's main section.
const CATEGORY_PHOTOS = {
  exterior: "exterior.overview",
  roof: "roof.covering",
  structure: "structure.foundation",
  interior: "interior.living",
  hvac: "hvac.heating",
  electrical: "electrical.panel",
  plumbing: "plumbing.supply",
  attic: "attic.space",
  safety: "electrical.alarms",
};
const photosFor = (sectionId, categoryId) =>
  PHOTOS[sectionId] ||
  PHOTOS[SAME_PHOTOS[sectionId]] ||
  PHOTOS[CATEGORY_PHOTOS[categoryId]] ||
  [];

const filled = (v) => v !== undefined && v !== null && String(v).trim() !== "";

// An answer that matches the rating: the first option for Pass, worse ones otherwise.
function pick(field, rating) {
  if (field.type === "select" && field.options?.length) {
    const step = rating === "defective" ? 2 : rating === "marginal" ? 1 : 0;
    return field.options[Math.min(step, field.options.length - 1)];
  }
  if (field.type === "yesno") return "no";
  if (field.type === "rating")
    return rating === "defective" ? "marginal" : "pass";
  if (field.type === "number") return "10";
  return "Typical for the age of the home";
}
const fits = (field, value) =>
  filled(value) &&
  (field.type !== "select" || (field.options || []).includes(value));

// A sample for a section that has no hand-written one.
function generic(section, n) {
  const rating = n % 9 === 4 ? "defective" : n % 3 === 1 ? "marginal" : "pass";
  const problems = suggestedComments(section).slice(0, 2);
  return {
    rating,
    comments:
      rating === "pass"
        ? ["No problems seen"]
        : problems.slice(0, rating === "defective" ? 2 : 1),
    notes:
      rating === "pass"
        ? `${section.title}: in good condition for its age at the time of the inspection.`
        : `${section.title}: ${(problems[0] || "wear").toLowerCase()} noted during the inspection.`,
  };
}

// Every section, filled in completely. Replaces what the report had.
export function testReport(draft) {
  const sections = [],
    photos = [];
  let n = 0;
  for (const category of draft.categories)
    for (const section of category.sections) {
      n++;
      const sample = SAMPLE[section.id] || generic(section, n);
      const { rating } = sample;
      const finding = rating === "marginal" || rating === "defective";
      const fields = {};
      if (rating !== "not_inspected")
        for (const field of section.fields || []) {
          const own = sample.fields?.[field.key];
          fields[field.key] = fits(field, own) ? own : pick(field, rating);
        }
      sections.push({
        sectionId: section.id,
        value: {
          rating,
          reason:
            rating === "not_inspected" ? sample.reason || "Not accessible" : "",
          fields,
          comments: sample.comments || [],
          description: sample.notes || "",
          recommendation: finding ? sample.rec || DEFAULT_REC : "",
          urgency: finding
            ? sample.urgency || (rating === "defective" ? "immediate" : "soon")
            : "",
          captured: true,
          skipped: "",
        },
      });
      photos.push({
        sectionId: section.id,
        title: section.title,
        files: photosFor(section.id, category.id),
        count: rating === "not_inspected" ? 2 : rating === "defective" ? 6 : 5,
      });
    }
  return {
    sections,
    photos,
    house: { title: "House", files: PHOTOS.house, count: 1 },
  };
}

// ---------- Photos from Wikimedia Commons ----------
const API = "https://commons.wikimedia.org/w/api.php";
const TYPES = ["image/jpeg", "image/png"];
const blobs = new Map();

async function get(url, as = "json") {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 20000);
  try {
    const res = await fetch(url, { signal: stop.signal });
    if (!res.ok) throw Error("HTTP " + res.status);
    return as === "json" ? await res.json() : await res.blob();
  } finally {
    clearTimeout(timer);
  }
}
// Once more after a short wait (Wikimedia sometimes says "too many requests").
const again = (load) =>
  load().catch(() => new Promise((done) => setTimeout(done, 1500)).then(load));
const query = (extra) =>
  `${API}?${new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    prop: "imageinfo",
    iiprop: "url|mime|size",
    iiurlwidth: "1280",
    ...extra,
  })}`;
// A caption from the file's own title: "File:Damaged_shingles.jpg" -> "Damaged shingles"
export function captionFrom(title) {
  const text = String(title || "")
    .replace(/^File:/i, "")
    .replace(/\.(jpe?g|png|webp)$/i, "")
    .replace(/_/g, " ")
    .replace(/\(\d{5,}\)/g, "")
    .replace(/^FEMA\s*-\s*\d+\s*-\s*/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
  return text ? text[0].toUpperCase() + text.slice(1) : "Photo";
}
// A photo the upload accepts and the AI can read (tall photos are fine).
function usable(page) {
  const info = page?.imageinfo?.[0];
  if (!info || !TYPES.includes(info.mime)) return null;
  const ratio = info.width / info.height;
  if (info.width < 400 || info.height < 280 || ratio < 0.5 || ratio > 2.2)
    return null;
  return info.thumburl || info.url;
}
const same = (a, b) =>
  String(a).replace(/_/g, " ").normalize("NFC") ===
  String(b).replace(/_/g, " ").normalize("NFC");

// The section's chosen photos, in order, each with its own caption. Only these
// hand-picked files are used: a free search brings back unrelated pictures.
async function candidates(spec) {
  const files = spec.files || [];
  if (!files.length) return [];
  const data = await again(() =>
    get(query({ titles: files.map(([file]) => "File:" + file).join("|") })),
  ).catch(() => null);
  const pages = Object.values(data?.query?.pages || {});
  // The API may rename a title (e.g. a first letter in lower case).
  const renamed = data?.query?.normalized || [];
  const found = [];
  for (const [file, caption] of files) {
    const asked = "File:" + file;
    const title = renamed.find((n) => same(n.from, asked))?.to || asked;
    const url = usable(pages.find((p) => same(p.title, title)));
    if (url) found.push({ url, caption: caption || captionFrom(file) });
  }
  return found;
}

// The file's real type from its first bytes (what the upload check looks at too).
async function sniff(blob) {
  const b = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50) return "image/png";
  return "";
}
function download(url) {
  if (!blobs.has(url))
    blobs.set(
      url,
      again(() => get(url, "blob"))
        .then(async (blob) => {
          const type = await sniff(blob);
          return type && blob.size <= 9 * 1024 * 1024
            ? new Blob([blob], { type })
            : null;
        })
        .catch(() => null),
    );
  return blobs.get(url);
}

// A plain "Test photo" picture, used when real photos can't be had.
function drawn(label) {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 960;
  const g = canvas.getContext("2d");
  const sky = g.createLinearGradient(0, 0, 0, 960);
  sky.addColorStop(0, "#9ab9d8");
  sky.addColorStop(1, "#e3ebf1");
  g.fillStyle = sky;
  g.fillRect(0, 0, 1280, 960);
  g.fillStyle = "#284c39";
  g.textAlign = "center";
  g.font = "bold 72px sans-serif";
  g.fillText("Test photo", 640, 440);
  g.font = "44px sans-serif";
  g.fillText(label, 640, 520);
  return new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
}

const slug = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "photo";

// `count` photo Files for a section, each with a caption. `used` keeps photos from
// repeating across sections (shared across one run).
export async function testPhotos(spec, used = new Set()) {
  const out = [];
  const list = await candidates(spec).catch(() => []);
  const ordered = [
    ...list.filter((p) => !used.has(p.url)),
    ...list.filter((p) => used.has(p.url)),
  ];
  for (const photo of ordered) {
    if (out.length >= spec.count) break;
    if (out.some((o) => o.url === photo.url)) continue;
    const blob = await download(photo.url);
    if (!blob) continue;
    used.add(photo.url);
    out.push({ ...photo, blob });
  }
  while (out.length < spec.count)
    out.push({
      caption: `${spec.title} (test photo ${out.length + 1})`,
      blob: await drawn(spec.title),
      drawn: true,
    });
  return out.map((p, i) => ({
    caption: p.caption,
    real: !p.drawn,
    file: new File(
      [p.blob],
      `${slug(spec.title)}-${i + 1}.${p.blob.type === "image/png" ? "png" : "jpg"}`,
      { type: p.blob.type || "image/jpeg" },
    ),
  }));
}
