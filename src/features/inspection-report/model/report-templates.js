/*
REPORT TEMPLATES: the checklists an inspector fills in when generating a report.
Each category holds sections; each section holds fields. "system" links a section
to the building-system services a client can book (Roof inspection, HVAC inspection…).
A qualified inspector should review these lists before launch.
Changing this file never rewrites existing reports: a report keeps a copy of the
sections it started with.
*/

const select = (key, label, options, required = true) => ({
  key,
  label,
  type: "select",
  options,
  required,
});
const yesNo = (key, label, required = true) => ({
  key,
  label,
  type: "yesno",
  required,
});
const number = (key, label, unit = "", required = false) => ({
  key,
  label,
  type: "number",
  unit,
  required,
});
const text = (key, label, placeholder = "", required = false) => ({
  key,
  label,
  type: "text",
  placeholder,
  required,
});
const rating = (key, label) => ({ key, label, type: "rating", required: true });
// Quick comments offered after taking photos: mostly the common issues for each
// section. Inspectors can pick several and add their own.
export const GENERIC_COMMENTS = [
  "Damaged",
  "Worn or aging",
  "Moisture or water damage",
  "Loose or missing parts",
  "Further evaluation recommended",
];
const COMMENTS = {
  // Exterior
  "exterior.overview": [
    "Trip hazard at walkway",
    "Vegetation touching the building",
    "Damaged fencing or gates",
    "Poor site drainage",
    "Safety concern noted",
  ],
  "exterior.grading": [
    "Negative grading toward house",
    "Water ponding near foundation",
    "Soil erosion",
    "Soil too close to siding",
    "Window well needs cover or drain",
  ],
  "exterior.walls": [
    "Cracked or loose siding",
    "Failed or missing caulking",
    "Rot at trim",
    "Water staining",
    "Gaps around pipes and wires",
  ],
  "exterior.windows": [
    "Failed seal — fogged glass",
    "Rot at frame or sill",
    "Difficult to open or close",
    "Damaged screens",
    "Missing weatherstripping",
  ],
  "exterior.decks": [
    "Loose or missing railing",
    "Rot at posts or boards",
    "Missing ledger flashing",
    "Loose stairs",
    "Improper footings",
  ],
  "exterior.garage": [
    "Auto-reverse not working",
    "Damaged door panels",
    "Fire door not self-closing",
    "Cracked floor slab",
    "Opening in fire separation",
  ],
  "exterior.roof": [
    "Ponding water",
    "Membrane blistering",
    "Open seams",
    "Clogged roof drains",
    "Damaged flashing",
  ],
  "exterior.envelope": [
    "Cracked masonry",
    "Spalling concrete",
    "Failed sealant joints",
    "Efflorescence",
    "Signs of water intrusion",
  ],
  // Roof
  "roof.covering": [
    "Missing shingles",
    "Curling or cracked shingles",
    "Granule loss",
    "Moss or debris",
    "Near end of service life",
  ],
  "roof.flashing": [
    "Lifted flashing",
    "Failed sealant",
    "Rusted flashing",
    "Missing kick-out flashing",
    "Exposed nail heads",
  ],
  "roof.gutters": [
    "Clogged gutters",
    "Leaking joints",
    "Loose or sagging gutters",
    "Downspout drains at foundation",
    "Missing extensions",
  ],
  "roof.chimney": [
    "Cracked crown",
    "Spalling bricks",
    "Missing rain cap",
    "Deteriorated mortar",
    "Chimney leaning",
  ],
  // Structure and attic
  "structure.foundation": [
    "Vertical crack",
    "Step cracking",
    "Efflorescence",
    "Water staining",
    "Horizontal crack — engineer review",
  ],
  "structure.basement": [
    "Damp walls",
    "Standing water",
    "Sagging joists",
    "Wood rot",
    "Mould-like growth",
  ],
  "attic.space": [
    "Water stains on sheathing",
    "Mould-like growth",
    "Damaged framing",
    "Signs of pests",
    "Bathroom fan vents into attic",
  ],
  "attic.insulation": [
    "Insulation level low",
    "Compressed insulation",
    "Blocked soffit vents",
    "Possible vermiculite",
    "Missing baffles",
  ],
  // Interior
  "interior.living": [
    "Water stain on ceiling",
    "Cracked drywall",
    "Uneven floors",
    "Damaged flooring",
    "Bedroom window too small to exit",
  ],
  "interior.common": [
    "Water-stained ceiling tiles",
    "Damaged flooring",
    "Cracked walls",
    "Trip hazard",
    "Damaged door hardware",
  ],
  "interior.kitchen": [
    "Loose cabinet doors",
    "Water damage under sink",
    "Appliance not working",
    "Missing anti-tip bracket",
    "No GFCI at counter",
  ],
  "interior.bathrooms": [
    "Loose toilet",
    "Slow drain",
    "Leak under sink",
    "Failed caulking at tub",
    "Exhaust fan not working",
  ],
  "interior.washrooms": [
    "Leaking fixture",
    "Loose toilet",
    "Low water pressure",
    "Exhaust fan not working",
    "Accessibility concern",
  ],
  "interior.stairs": [
    "Loose handrail",
    "Missing handrail",
    "Uneven risers",
    "Baluster gaps too wide",
    "Damaged treads",
  ],
  // HVAC
  "hvac.safety": [
    "Missing equipment guards",
    "Blocked clearances",
    "Gas odour noted",
    "No service records",
    "Equipment not secured",
  ],
  "hvac.heating": [
    "Rust near heat exchanger",
    "Dirty burners",
    "Improper venting",
    "Near end of service life",
    "Service recommended",
  ],
  "hvac.cooling": [
    "Not cooling",
    "Damaged condenser fins",
    "Missing pipe insulation",
    "Unit not level",
    "Near end of service life",
  ],
  "hvac.ventilation": [
    "Exhaust fan not working",
    "Fan vents into attic",
    "HRV needs service",
    "Dirty filters",
    "Weak airflow",
  ],
  "hvac.distribution": [
    "Dirty filter",
    "Disconnected duct",
    "Leaking ductwork",
    "Missing duct insulation",
    "Weak airflow at registers",
  ],
  // Electrical
  "electrical.panel": [
    "Double-tapped breaker",
    "Missing knockout covers",
    "Rust in panel",
    "Improper grounding",
    "Overheated breaker",
  ],
  "electrical.wiring": [
    "Open junction box",
    "Exposed splices",
    "Aluminum branch wiring",
    "Knob and tube wiring",
    "Loose or unsupported cables",
  ],
  "electrical.receptacles": [
    "Reverse polarity",
    "Open ground",
    "GFCI does not trip",
    "Loose receptacle",
    "Missing cover plates",
  ],
  "electrical.lighting": [
    "Light not working",
    "Loose fixture",
    "Ceiling fan wobbles",
    "Missing globe or cover",
    "Exposed bulb in closet",
  ],
  "electrical.alarms": [
    "Missing smoke alarm",
    "Missing CO alarm",
    "Alarm not working",
    "Alarm past expiry date",
    "Alarms not interconnected",
  ],
  "electrical.elevator": [
    "Inspection certificate expired",
    "Car not levelling",
    "Machine room not secured",
    "Abnormal noise",
    "Emergency phone not working",
  ],
  // Plumbing
  "plumbing.supply": [
    "Corrosion",
    "Active leak",
    "Low water pressure",
    "Polybutylene piping",
    "Shut-off valve seized",
  ],
  "plumbing.drains": [
    "Slow drain",
    "Leak at trap",
    "Corroded drain pipe",
    "Missing cleanout cap",
    "Improper venting",
  ],
  "plumbing.heater": [
    "Rust at tank base",
    "Missing discharge pipe",
    "Near end of service life",
    "Improper venting",
    "Leaking",
  ],
  "plumbing.sump": [
    "Pump not working",
    "No check valve",
    "Debris in pit",
    "Missing pit cover",
    "Discharge too close to house",
  ],
  // Fire and life safety
  "safety.alarms": [
    "Panel in trouble condition",
    "Inspection tags expired",
    "Sprinkler heads obstructed",
    "Corroded sprinkler piping",
    "Missing fire extinguisher",
  ],
  "safety.exits": [
    "Exit sign not lit",
    "Emergency light failed",
    "Exit path blocked",
    "Faulty door hardware",
    "Missing signage",
  ],
};
const SPECIALIST_COMMENTS = {
  "Radon measurement": [
    "Above 200 Bq/m³ guideline",
    "Mitigation recommended",
    "Retest recommended",
    "Test conditions not met",
    "Long-term test advised",
  ],
  "Thermal imaging": [
    "Missing insulation",
    "Moisture detected",
    "Air leakage",
    "Overheating electrical component",
    "Further investigation needed",
  ],
  "Drone / aerial inspection": [
    "Damaged roofing",
    "Debris on roof",
    "Clogged gutters",
    "Ponding water",
    "Areas not visible",
  ],
  "Septic system": [
    "Tank needs pumping",
    "Damaged baffles",
    "Wet area over bed",
    "Odour present",
    "No maintenance records",
  ],
  "Well water testing": [
    "Bacteria present",
    "Elevated nitrates",
    "Low flow",
    "Damaged well cap",
    "Retest recommended",
  ],
  "Mould assessment": [
    "Visible mould growth",
    "Elevated moisture readings",
    "Musty odour",
    "Moisture source found",
    "Remediation recommended",
  ],
  "Phase I environmental assessment": [
    "Possible contamination concern",
    "Historical use concern",
    "Storage tank suspected",
    "Records incomplete",
    "Phase II recommended",
  ],
  "Phase II environmental assessment": [
    "Contaminants above standards",
    "Further delineation needed",
    "Remediation recommended",
    "Results pending",
    "Monitoring recommended",
  ],
  "Accessibility assessment": [
    "Ramp too steep",
    "No accessible washroom",
    "Door too narrow",
    "Missing grab bars",
    "Missing signage",
  ],
};

const section = (id, title, subtitle, icon, system, fields = []) => ({
  id,
  title,
  subtitle,
  icon,
  system,
  fields,
  comments: COMMENTS[id] || GENERIC_COMMENTS,
});

// Shared option lists.
const CONDITION = ["Excellent", "Good", "Fair", "Poor", "Not applicable"];
const WORKING = [
  "Functional",
  "Partial failure",
  "Non-functional",
  "Not tested",
];
const SECURE = ["Secure", "Loose", "Damaged", "Missing"];

export const RESIDENTIAL_TYPES = [
  "Detached home",
  "Townhouse",
  "Condominium",
  "Duplex / small multi-unit",
];

export const TEMPLATES = {
  residential: {
    name: "Residential home inspection",
    categories: [
      {
        id: "exterior",
        title: "Exterior",
        icon: "House",
        sections: [
          section(
            "exterior.overview",
            "Property overview",
            "Overall condition, access and visible safety concerns.",
            "House",
            "exterior",
            [
              select("overall", "Overall condition", CONDITION),
              select("access", "Property accessibility", [
                "Fully accessible",
                "Partially accessible",
                "Not accessible",
              ]),
              yesNo("safety", "Safety concerns"),
            ],
          ),
          section(
            "exterior.grading",
            "Grading & drainage",
            "Lot slope, surface water and drainage around the foundation.",
            "Mountain",
            "exterior",
            [
              select("grading", "Grading", [
                "Slopes away from house",
                "Flat",
                "Slopes toward house",
              ]),
              select("drainage", "Surface drainage", [
                "Adequate",
                "Ponding observed",
                "Erosion observed",
              ]),
            ],
          ),
          section(
            "exterior.walls",
            "Walls & siding",
            "Cladding, trim, sealants and signs of water entry.",
            "Layers",
            "envelope",
            [
              select("cladding", "Cladding type", [
                "Vinyl",
                "Brick",
                "Stone",
                "Stucco",
                "Wood",
                "Fibre cement",
                "Aluminum",
                "Other",
              ]),
              select("condition", "Cladding condition", [
                "Good",
                "Cracking",
                "Loose or missing pieces",
                "Rot or decay",
                "Water damage",
              ]),
              yesNo("water", "Signs of water entry"),
            ],
          ),
          section(
            "exterior.windows",
            "Windows & doors",
            "Operation, seals and hardware.",
            "DoorOpen",
            "envelope",
            [
              select("windows", "Window operation", [
                "Functional",
                "Difficult operation",
                "Broken",
              ]),
              select("seals", "Seal condition", [
                "Good",
                "Failed",
                "Condensation observed",
              ]),
              select("doors", "Door hardware", [
                "Functional",
                "Loose",
                "Damaged",
              ]),
            ],
          ),
          section(
            "exterior.decks",
            "Decks, porches & steps",
            "Structure, railings and stairs outside the house.",
            "Fence",
            "exterior",
            [
              select("structure", "Structure", [
                "Sound",
                "Loose",
                "Rot or decay",
                "Not present",
              ]),
              select("railings", "Railings & guards", SECURE),
            ],
          ),
          section(
            "exterior.garage",
            "Garage",
            "Garage door, opener safety and fire separation.",
            "Car",
            "exterior",
            [
              select("door", "Garage door & opener", [
                "Functional",
                "Auto-reverse failed",
                "Damaged",
                "Not present",
              ]),
              yesNo("separation", "Fire separation to house intact"),
            ],
          ),
        ],
      },
      {
        id: "roof",
        title: "Roof",
        icon: "Triangle",
        sections: [
          section(
            "roof.covering",
            "Roof covering",
            "Material, wear and how the roof was inspected.",
            "Triangle",
            "roof",
            [
              select("material", "Roof material", [
                "Asphalt shingles",
                "Metal",
                "Tile",
                "Flat / membrane",
                "Wood shakes",
                "Other",
              ]),
              select("condition", "Covering condition", [
                "Good",
                "Worn",
                "Curling or cracking",
                "Missing pieces",
                "Active leak signs",
              ]),
              select("method", "Inspection method", [
                "Walked on roof",
                "From ladder at edge",
                "From ground",
                "Drone",
              ]),
              text("age", "Estimated age", "e.g. 8–12 years"),
            ],
          ),
          section(
            "roof.flashing",
            "Flashing & penetrations",
            "Vents, skylights, chimneys and flashing seals.",
            "Wrench",
            "roof",
            [
              select("penetrations", "Roof penetrations", [
                "Properly sealed",
                "Minor gaps",
                "Major gaps",
                "Active leak signs",
              ]),
              select("flashing", "Flashing", [
                "Good",
                "Lifted",
                "Rusted",
                "Missing",
              ]),
            ],
          ),
          section(
            "roof.gutters",
            "Gutters & downspouts",
            "Collection and discharge of roof water.",
            "Droplets",
            "roof",
            [
              select("gutters", "Gutters", [
                "Good",
                "Clogged",
                "Leaking",
                "Missing",
              ]),
              select("discharge", "Downspout discharge", [
                "Away from foundation",
                "Too close to foundation",
                "Into ground — not verified",
              ]),
            ],
          ),
          section(
            "roof.chimney",
            "Chimney",
            "Masonry, cap and crown.",
            "Flame",
            "roof",
            [
              select("condition", "Chimney condition", [
                "Good",
                "Cracked crown",
                "Spalling masonry",
                "Missing cap",
                "Not present",
              ]),
            ],
          ),
        ],
      },
      {
        id: "structure",
        title: "Structure",
        icon: "Building2",
        sections: [
          section(
            "structure.foundation",
            "Foundation",
            "Visible foundation walls, cracks and movement.",
            "Building2",
            "structure",
            [
              select("type", "Foundation type", [
                "Poured concrete",
                "Concrete block",
                "Stone",
                "Slab on grade",
                "Piers",
                "Not visible",
              ]),
              select("cracks", "Cracking", [
                "None visible",
                "Hairline",
                "Moderate",
                "Major / displaced",
              ]),
              yesNo("water", "Signs of water entry"),
            ],
          ),
          section(
            "structure.basement",
            "Basement & crawlspace",
            "Moisture, framing and access below the main floor.",
            "Warehouse",
            "structure",
            [
              select("moisture", "Moisture", [
                "Dry",
                "Damp",
                "Standing water",
                "Efflorescence",
              ]),
              select("framing", "Floor framing", [
                "Sound",
                "Sagging",
                "Damaged",
                "Not visible",
              ]),
            ],
          ),
        ],
      },
      {
        id: "interior",
        title: "Interior",
        icon: "Sofa",
        sections: [
          section(
            "interior.living",
            "Living areas & bedrooms",
            "Ceilings, walls, floors and windows inside.",
            "Sofa",
            "interior",
            [
              select("ceiling", "Ceiling condition", [
                "Good",
                "Stains",
                "Sagging",
                "Cracks",
              ]),
              select("flooring", "Flooring condition", [
                "Good",
                "Uneven",
                "Damaged",
              ]),
            ],
          ),
          section(
            "interior.kitchen",
            "Kitchen",
            "Cabinets, counters and built-in appliances.",
            "CookingPot",
            "interior",
            [
              select("cabinets", "Cabinets", ["Good", "Loose", "Damaged"]),
              select("countertops", "Countertops", [
                "Good",
                "Cracked",
                "Water damage",
              ]),
              select("appliances", "Appliances", [
                "Operational",
                "Partial failure",
                "Non-functional",
                "Not tested",
              ]),
            ],
          ),
          section(
            "interior.bathrooms",
            "Bathrooms",
            "Fixtures, ventilation, water pressure and moisture.",
            "Bath",
            "interior",
            [
              select("toilet", "Toilet", ["Functional", "Loose", "Leaking"]),
              select("sink", "Sinks & tubs", [
                "Functional",
                "Slow drain",
                "Leaking",
              ]),
              select("pressure", "Water pressure", ["Normal", "Low", "High"]),
              yesNo("moisture", "Moisture issues"),
            ],
          ),
          section(
            "interior.stairs",
            "Stairs & handrails",
            "Stair condition, handrails and measurements.",
            "Footprints",
            "interior",
            [
              select("stairs", "Stair condition", [
                "Stable",
                "Uneven",
                "Damaged",
              ]),
              select("handrail", "Handrail stability", SECURE),
              number("riser", "Riser height", "in"),
              number("tread", "Tread depth", "in"),
            ],
          ),
        ],
      },
      {
        id: "hvac",
        title: "HVAC",
        icon: "AirVent",
        sections: [
          section(
            "hvac.heating",
            "Heating system",
            "Heating equipment, combustion safety and venting.",
            "Flame",
            "hvac",
            [
              select("type", "Heating type", [
                "Forced-air furnace",
                "Boiler",
                "Heat pump",
                "Electric baseboard",
                "Radiant floor",
                "Other",
              ]),
              select("fuel", "Fuel", [
                "Natural gas",
                "Electric",
                "Oil",
                "Propane",
                "Wood",
                "Other",
              ]),
              select("combustion", "Combustion safety", [
                "Safe",
                "Minor concern",
                "Hazardous",
                "Not applicable",
              ]),
              text("age", "Estimated age", "e.g. 2015 (from label)"),
            ],
          ),
          section(
            "hvac.cooling",
            "Cooling system",
            "Air conditioning or heat pump cooling.",
            "Wind",
            "hvac",
            [
              select("type", "Equipment type", [
                "Central split system",
                "Heat pump",
                "Ductless mini-split",
                "Window units",
                "None",
              ]),
              select("performance", "Cooling performance", [
                "Normal",
                "Weak cooling",
                "Not cooling",
                "Not tested (too cold outside)",
              ]),
            ],
          ),
          section(
            "hvac.ventilation",
            "Ventilation",
            "Exhaust fans, HRV/ERV and fresh air.",
            "Fan",
            "hvac",
            [
              select("exhaust", "Exhaust fans", WORKING),
              select("hrv", "HRV / ERV", [
                "Functional",
                "Needs service",
                "Not present",
              ]),
            ],
          ),
          section(
            "hvac.distribution",
            "Ducts & filters",
            "Ductwork, registers and filters.",
            "AirVent",
            "hvac",
            [
              select("ducts", "Ductwork", [
                "Good",
                "Leaking",
                "Damaged",
                "Dirty",
              ]),
              select("filter", "Filter", ["Clean", "Dirty", "Missing"]),
            ],
          ),
        ],
      },
      {
        id: "electrical",
        title: "Electrical",
        icon: "Zap",
        sections: [
          section(
            "electrical.panel",
            "Main service panel",
            "Panel type, capacity, grounding and exposed wiring.",
            "Zap",
            "electrical",
            [
              select("panel", "Main panel type", [
                "Breaker panel",
                "Fuse panel",
                "Combination",
                "Unknown",
              ]),
              select("capacity", "Service capacity", [
                "60 Amp",
                "100 Amp",
                "125 Amp",
                "200 Amp",
                "Unknown",
              ]),
              select("grounding", "Grounding", [
                "Properly grounded",
                "Improper grounding",
                "Not verified",
              ]),
              yesNo("exposed", "Exposed wiring"),
            ],
          ),
          section(
            "electrical.wiring",
            "Branch wiring",
            "Wiring type and condition at visible locations.",
            "Cable",
            "electrical",
            [
              select("type", "Wiring type", [
                "Copper",
                "Aluminum",
                "Knob and tube",
                "Mixed",
                "Not visible",
              ]),
              select("condition", "Wiring condition", [
                "Good",
                "Loose",
                "Damaged insulation",
                "Overheating signs",
              ]),
              yesNo("splices", "Open splices"),
            ],
          ),
          section(
            "electrical.receptacles",
            "Receptacles & GFCI",
            "Outlets, ground-fault and arc-fault protection.",
            "Plug",
            "electrical",
            [
              select("receptacles", "Standard receptacles", [
                "Functional",
                "Loose",
                "Damaged",
                "Reverse polarity",
                "Not tested",
              ]),
              rating("gfciKitchen", "GFCI — kitchen"),
              rating("gfciBathroom", "GFCI — bathrooms"),
              rating("gfciExterior", "GFCI — exterior"),
            ],
          ),
          section(
            "electrical.lighting",
            "Lighting & fans",
            "Fixtures, switches and ceiling fans.",
            "Lightbulb",
            "electrical",
            [
              select("lighting", "Lighting", [
                "Functional",
                "Partial outage",
                "Non-functional",
              ]),
              select("fixtures", "Fixtures", SECURE),
            ],
          ),
          section(
            "electrical.alarms",
            "Smoke & CO alarms",
            "Presence and test of alarms on each level.",
            "BellRing",
            "electrical",
            [
              select("smoke", "Smoke alarms", [
                "Present & tested",
                "Present — not tested",
                "Missing on some levels",
                "Missing",
              ]),
              select("co", "Carbon monoxide alarms", [
                "Present & tested",
                "Present — not tested",
                "Missing",
                "Not required (no fuel appliances)",
              ]),
            ],
          ),
        ],
      },
      {
        id: "plumbing",
        title: "Plumbing",
        icon: "Droplets",
        sections: [
          section(
            "plumbing.supply",
            "Water supply",
            "Supply piping, shut-off valve and pressure.",
            "Droplets",
            "plumbing",
            [
              select("material", "Supply piping", [
                "Copper",
                "PEX",
                "Galvanized steel",
                "Polybutylene",
                "Lead",
                "Mixed",
              ]),
              select("shutoff", "Main shut-off valve", [
                "Functional",
                "Corroded",
                "Leaking",
                "Not accessible",
              ]),
              yesNo("leaks", "Active leaks"),
            ],
          ),
          section(
            "plumbing.drains",
            "Drain & waste",
            "Drain flow, venting and pipe condition.",
            "Waves",
            "plumbing",
            [
              select("flow", "Drain flow", ["Normal", "Slow", "Backflow"]),
              select("corrosion", "Pipe corrosion", [
                "None",
                "Minor",
                "Moderate",
                "Severe",
              ]),
            ],
          ),
          section(
            "plumbing.heater",
            "Water heater",
            "Fuel, capacity, age and safety valve.",
            "Thermometer",
            "plumbing",
            [
              select("fuel", "Fuel source", [
                "Natural gas",
                "Electric",
                "Oil",
                "Propane",
                "Tankless",
              ]),
              text("capacity", "Capacity", "e.g. 40 gal / 151 L"),
              text("age", "Estimated age", "e.g. 2018 (from label)"),
              select("valve", "Relief valve & discharge pipe", [
                "Present",
                "Missing discharge pipe",
                "Leaking",
              ]),
            ],
          ),
          section(
            "plumbing.sump",
            "Sump pump",
            "Sump pit and pump operation.",
            "Gauge",
            "plumbing",
            [
              yesNo("present", "Sump pit present"),
              select("operation", "Pump operation", [
                "Operational (float tested)",
                "Not functional",
                "Not tested (dry pit)",
                "Not present",
              ]),
            ],
          ),
        ],
      },
      {
        id: "attic",
        title: "Attic & insulation",
        icon: "Layers",
        sections: [
          section(
            "attic.space",
            "Attic space",
            "Access, roof framing and signs of moisture.",
            "Triangle",
            "structure",
            [
              select("access", "Attic access", [
                "Entered",
                "Viewed from hatch",
                "Not accessible",
              ]),
              select("moisture", "Moisture or mould signs", [
                "None visible",
                "Staining",
                "Active moisture",
                "Suspected mould",
              ]),
            ],
          ),
          section(
            "attic.insulation",
            "Insulation & ventilation",
            "Insulation type, depth and attic ventilation.",
            "Layers",
            "envelope",
            [
              select("type", "Insulation type", [
                "Blown cellulose",
                "Fibreglass batts",
                "Blown fibreglass",
                "Spray foam",
                "Vermiculite (possible asbestos)",
                "Other",
              ]),
              number("depth", "Approximate depth", "in"),
              select("ventilation", "Attic ventilation", [
                "Adequate",
                "Limited",
                "Blocked",
              ]),
            ],
          ),
        ],
      },
    ],
  },
  commercial: {
    name: "Commercial property condition assessment",
    categories: [
      {
        id: "exterior",
        title: "Exterior",
        icon: "Building2",
        sections: [
          section(
            "exterior.overview",
            "Property overview",
            "Assess the building's structural integrity and visible conditions.",
            "Building2",
            "exterior",
            [
              select("overall", "Overall condition", CONDITION),
              select("access", "Structural accessibility", [
                "Fully accessible",
                "Partially accessible",
                "Not accessible",
              ]),
              yesNo("parking", "Parking"),
              yesNo("safety", "Safety concerns"),
            ],
          ),
          section(
            "exterior.roof",
            "Roof",
            "Evaluate the condition of the roof system and components.",
            "Triangle",
            "roof",
            [
              select("penetrations", "Roof penetrations", [
                "Properly sealed",
                "Minor gaps",
                "Major gaps",
                "Active leak signs",
              ]),
              select("membrane", "Roof membrane", [
                "Good",
                "Blistering",
                "Ponding",
                "Punctured",
                "Not visible",
              ]),
              text("age", "Roof age estimate", "Enter roof age estimate"),
            ],
          ),
          section(
            "exterior.envelope",
            "Building envelope",
            "Inspect exterior walls, cracks, sealants and water intrusion.",
            "Layers",
            "envelope",
            [
              select("walls", "Wall condition", [
                "Good",
                "Cracking",
                "Spalling",
                "Water intrusion",
              ]),
              select("sealant", "Sealant condition", [
                "Good",
                "Deteriorated",
                "Missing",
              ]),
              yesNo("water", "Water intrusion signs"),
            ],
          ),
          section(
            "exterior.windows",
            "Windows & doors",
            "Evaluate operation, seals and hardware.",
            "DoorOpen",
            "envelope",
            [
              select("windows", "Window operation", [
                "Functional",
                "Difficult operation",
                "Broken",
              ]),
              select("seals", "Seal condition", [
                "Good",
                "Failed",
                "Condensation observed",
              ]),
              select("doors", "Door hardware", [
                "Functional",
                "Loose",
                "Damaged",
              ]),
            ],
          ),
        ],
      },
      {
        id: "interior",
        title: "Interior",
        icon: "Sofa",
        sections: [
          section(
            "interior.common",
            "Common areas & suites",
            "Inspect ceilings, walls and flooring.",
            "Sofa",
            "interior",
            [
              select("ceiling", "Ceiling condition", [
                "Good",
                "Stains",
                "Sagging",
              ]),
              select("flooring", "Flooring condition", [
                "Good",
                "Uneven",
                "Damaged",
              ]),
            ],
          ),
          section(
            "interior.kitchen",
            "Kitchens & break rooms",
            "Inspect cabinets, countertops and appliances.",
            "CookingPot",
            "interior",
            [
              select("cabinets", "Cabinets", ["Good", "Loose", "Damaged"]),
              select("countertops", "Countertops", [
                "Good",
                "Cracked",
                "Water damage",
              ]),
              select("appliances", "Appliances", [
                "Operational",
                "Partial failure",
                "Non-functional",
              ]),
            ],
          ),
          section(
            "interior.washrooms",
            "Washrooms",
            "Inspect toilets, sinks, ventilation, water pressure and moisture.",
            "Bath",
            "interior",
            [
              select("toilet", "Toilet condition", [
                "Functional",
                "Loose",
                "Leaking",
              ]),
              select("sink", "Sink condition", [
                "Functional",
                "Loose",
                "Leaking",
              ]),
              select("pressure", "Water pressure", ["Normal", "Low", "High"]),
              yesNo("moisture", "Moisture issues"),
            ],
          ),
          section(
            "interior.stairs",
            "Stairs & handrails",
            "Assess handrail stability, stair condition and measurements.",
            "Footprints",
            "interior",
            [
              select("stairs", "Stair condition", [
                "Stable",
                "Uneven",
                "Damaged",
              ]),
              select("handrail", "Handrail stability", [
                "Secure",
                "Loose",
                "Missing",
              ]),
              number("riser", "Riser height", "in"),
              number("tread", "Tread depth", "in"),
              number("rail", "Rail height", "in"),
            ],
          ),
        ],
      },
      {
        id: "hvac",
        title: "HVAC",
        icon: "AirVent",
        sections: [
          section(
            "hvac.safety",
            "HVAC safety",
            "Assess safety-related HVAC conditions and clearances.",
            "ShieldCheck",
            "hvac",
            [],
          ),
          section(
            "hvac.cooling",
            "Air conditioning units",
            "Inspect cooling equipment and performance.",
            "Wind",
            "hvac",
            [
              select("type", "Equipment type", [
                "RTU",
                "Chiller",
                "Split system",
                "Condenser",
              ]),
              select("performance", "Cooling performance", [
                "Normal",
                "Weak cooling",
                "Not cooling",
                "Not tested",
              ]),
              yesNo("refrigerant", "Refrigerant leak signs"),
            ],
          ),
          section(
            "hvac.heating",
            "Heating systems",
            "Inspect heating equipment and combustion safety.",
            "Flame",
            "hvac",
            [
              select("type", "Heating type", [
                "Boiler",
                "Furnace",
                "Heat pump",
                "Electric heat",
              ]),
              select("combustion", "Combustion safety", [
                "Safe",
                "Minor concern",
                "Hazardous",
                "Not tested",
              ]),
              select("venting", "Exhaust venting", [
                "Proper",
                "Restricted",
                "Unsafe",
              ]),
            ],
          ),
          section(
            "hvac.ventilation",
            "Ventilation",
            "Evaluate ventilation components and airflow.",
            "Fan",
            "hvac",
            [
              select("airflow", "Airflow", ["Good", "Weak", "Restricted"]),
              select("exhaust", "Exhaust systems", [
                "Functional",
                "Partial failure",
                "Non-functional",
              ]),
              select("intake", "Fresh air intake", [
                "Adequate",
                "Restricted",
                "Missing",
              ]),
            ],
          ),
          section(
            "hvac.distribution",
            "Distribution system",
            "Evaluate ductwork and filters.",
            "AirVent",
            "hvac",
            [
              select("ducts", "Ductwork condition", [
                "Good",
                "Leaking",
                "Damaged",
                "Dirty",
              ]),
              select("filters", "Filters", ["Clean", "Dirty", "Missing"]),
            ],
          ),
        ],
      },
      {
        id: "electrical",
        title: "Electrical",
        icon: "Zap",
        sections: [
          section(
            "electrical.elevator",
            "Elevator operation",
            "Evaluate elevator performance, movement and operational controls.",
            "ArrowUpDown",
            "electrical",
            [
              select("power", "Control power", [
                "Normal",
                "Intermittent",
                "No power",
                "Not present",
              ]),
              select("machineRoom", "Machine room wiring", [
                "Good",
                "Damaged",
                "Not accessible",
              ]),
              text(
                "certificate",
                "Inspection certificate expiry",
                "e.g. March 2027",
              ),
            ],
          ),
          section(
            "electrical.panel",
            "Main service panel",
            "Inspect main panel type, service capacity, grounding and exposed wiring.",
            "Zap",
            "electrical",
            [
              select("panel", "Main panel type", [
                "Breaker panel",
                "Fuse panel",
                "Combination",
                "Unknown",
              ]),
              select("capacity", "Service capacity", [
                "100 Amp",
                "200 Amp",
                "400 Amp",
                "600+ Amp",
                "Unknown",
              ]),
              select("grounding", "Grounding system", [
                "Properly grounded",
                "Improper grounding",
                "Not verified",
              ]),
              yesNo("exposed", "Exposed wiring"),
            ],
          ),
          section(
            "electrical.wiring",
            "Branch wiring & junctions",
            "Inspect wiring and conduit condition and visible splices.",
            "Cable",
            "electrical",
            [
              select("wiring", "Wiring condition", [
                "Good",
                "Loose",
                "Damaged insulation",
                "Overheating signs",
              ]),
              select("conduit", "Conduit condition", [
                "Secure",
                "Corroded",
                "Loose",
                "Missing sections",
              ]),
              yesNo("splices", "Visible splices"),
            ],
          ),
          section(
            "electrical.receptacles",
            "Receptacles & GFCI",
            "Assess standard receptacles, GFCI and AFCI protection.",
            "Plug",
            "electrical",
            [
              select("receptacles", "Standard receptacles", [
                "Functional",
                "Loose",
                "Damaged",
                "Not tested",
              ]),
              select("afci", "AFCI protection", [
                "Present",
                "Missing",
                "Not verified",
              ]),
              rating("gfciKitchen", "GFCI — kitchen"),
              rating("gfciBathroom", "GFCI — washrooms"),
              rating("gfciCover", "GFCI cover plates"),
            ],
          ),
          section(
            "electrical.lighting",
            "Lighting, fans & fixtures",
            "Assess lighting, fixture and fan condition.",
            "Lightbulb",
            "electrical",
            [
              select("lighting", "Lighting condition", [
                "Functional",
                "Partial outage",
                "Non-functional",
              ]),
              select("fixtures", "Fixture condition", [
                "Secure",
                "Loose",
                "Damaged",
              ]),
              select("fans", "Fan condition", [
                "Functional",
                "Partial outage",
                "Non-functional",
                "Not present",
              ]),
              number("lights", "Lights counted"),
              number("fanCount", "Fans counted"),
            ],
          ),
        ],
      },
      {
        id: "plumbing",
        title: "Plumbing",
        icon: "Droplets",
        sections: [
          section(
            "plumbing.supply",
            "Water supply system",
            "Evaluate shut-off valves, water pressure and active leaks.",
            "Droplets",
            "plumbing",
            [
              select("shutoff", "Shut-off valves", [
                "Functional",
                "Corroded",
                "Leaking",
                "Not accessible",
              ]),
              select("pressure", "Water pressure", ["Normal", "High", "Low"]),
              yesNo("leaks", "Active leaks"),
            ],
          ),
          section(
            "plumbing.drains",
            "Drain & waste system",
            "Inspect drain flow, venting and pipe corrosion.",
            "Waves",
            "plumbing",
            [
              select("flow", "Drain flow", ["Normal", "Slow", "Backflow"]),
              select("venting", "Venting condition", [
                "Adequate",
                "Restricted",
                "Missing",
              ]),
              select("corrosion", "Pipe corrosion", [
                "None",
                "Minor",
                "Moderate",
                "Severe",
              ]),
            ],
          ),
          section(
            "plumbing.heater",
            "Water heating equipment",
            "Inspect fuel source and capacity.",
            "Thermometer",
            "plumbing",
            [
              select("fuel", "Fuel source", [
                "Natural gas",
                "Electric",
                "Oil",
                "Propane",
                "Solar",
              ]),
              text("capacity", "Capacity", "Enter capacity"),
            ],
          ),
          section(
            "plumbing.sump",
            "Sump pump & ejector",
            "Inspect sump pump condition.",
            "Gauge",
            "plumbing",
            [
              yesNo("present", "Sump pit present"),
              select("operation", "Pump operation", [
                "Operational (float tested)",
                "Not functional",
                "Not tested (dry pit)",
              ]),
            ],
          ),
        ],
      },
      {
        id: "safety",
        title: "Fire & life safety",
        icon: "Siren",
        sections: [
          section(
            "safety.alarms",
            "Fire alarm & sprinklers",
            "Alarm panel, sprinkler system and inspection tags.",
            "Siren",
            "safety",
            [
              select("alarm", "Fire alarm panel", [
                "Normal",
                "Trouble condition",
                "Not present",
              ]),
              select("sprinklers", "Sprinkler system", [
                "Present — tags current",
                "Present — tags expired",
                "Not present",
              ]),
            ],
          ),
          section(
            "safety.exits",
            "Exits & emergency lighting",
            "Exit signs, emergency lights and egress paths.",
            "DoorOpen",
            "safety",
            [
              select("exits", "Exit signs", [
                "Illuminated",
                "Some not illuminated",
                "Missing",
              ]),
              select("egress", "Egress paths", [
                "Clear",
                "Partially obstructed",
                "Blocked",
              ]),
            ],
          ),
        ],
      },
    ],
  },
};

// Building-system services cover one system; full inspections cover everything.
export const SERVICE_SYSTEMS = {
  "Roof inspection": ["roof"],
  "Building envelope": ["envelope"],
  "HVAC inspection": ["hvac"],
  "Electrical inspection": ["electrical"],
  "Plumbing inspection": ["plumbing"],
  "Structural assessment": ["structure"],
};

export const FULL_SERVICES = [
  "Pre-purchase home inspection",
  "Pre-listing home inspection",
  "New-home inspection",
  "Home maintenance inspection",
  "Property Condition Assessment (PCA)",
  "Pre-purchase commercial inspection",
  "Capital needs assessment",
];

// Specialist services become one section each in a "Specialist services" category.
export const SPECIALIST_SERVICES = [
  "Radon measurement",
  "Thermal imaging",
  "Drone / aerial inspection",
  "Septic system",
  "Well water testing",
  "Mould assessment",
  "Phase I environmental assessment",
  "Phase II environmental assessment",
  "Accessibility assessment",
];

export function specialistSection(service) {
  return {
    ...specialistBase(service),
    comments: SPECIALIST_COMMENTS[service] || GENERIC_COMMENTS,
  };
}
function specialistBase(service) {
  return section(
    "specialist." + service.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    service,
    "Record the result, how it was measured and any follow-up needed.",
    "Microscope",
    "specialist",
    [
      select("result", "Result", [
        "Within normal range",
        "Needs attention",
        "Further testing recommended",
        "Results pending",
      ]),
      text(
        "measurement",
        "Measured value or method",
        "e.g. 120 Bq/m³ over 4 days",
      ),
    ],
  );
}

export const RATINGS = [
  { id: "pass", label: "Pass" },
  { id: "marginal", label: "Marginal" },
  { id: "defective", label: "Defective" },
  { id: "not_inspected", label: "Not inspected" },
];

export const NOT_INSPECTED_REASONS = [
  "Not accessible",
  "Not present",
  "Outside the agreed scope",
  "Unsafe to inspect",
  "Weather conditions",
];

export const URGENCY = [
  { id: "immediate", label: "Immediate" },
  { id: "soon", label: "Within 6 months" },
  { id: "monitor", label: "Monitor" },
];
