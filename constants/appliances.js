// Reference data for the "Save Electricity" feature: typical power draw and
// monthly consumption (in "units" i.e. kWh, the term Indian electricity bills
// use) for common household appliances, plus practical tips to cut usage.
// Wattage ranges, usage assumptions, and tips are sourced from BEE/manufacturer
// guides and energy-saving references (Bajaj Finserv, Crompton, Voltas, Onida,
// Atomberg, Orient Electric, and similar) — see the app's release notes for
// the full source list.
export const APPLIANCES = [
  {
    key: 'ceiling_fan',
    label: 'Ceiling Fan',
    icon: 'fan',
    watts: '70–80W (standard) · 28–35W (BLDC)',
    usage: '~18 units/month (standard, 8 hrs/day) · ~7 units/month (BLDC)',
    reduceTips: [
      'Switch to a BLDC fan — up to 50% less power for the same airflow.',
      'Run at speed 3 instead of 5 once the room has cooled down.',
      'Clean the blades monthly — dust buildup makes the motor work harder.',
      'Check the capacitor if the fan starts slow or wobbles — a weak one makes the motor draw more current.',
    ],
    useTips: [
      'Turn it off when leaving the room, even briefly.',
      "Don't run the fan on max with the AC — set the AC a bit higher and let the fan help instead.",
    ],
  },
  {
    key: 'ac',
    label: 'Air Conditioner',
    icon: 'air-conditioner',
    watts: '~1500W (1.5 ton, 3-star)',
    usage: '~360 units/month at 8 hrs/day heavy use — scales down fast with fewer hours',
    reduceTips: [
      'Set the thermostat to 24°C — every degree below adds roughly 6–8% to consumption.',
      'Run a ceiling fan alongside the AC so you can set the temperature higher.',
      'Clean or wash the filters every 2–4 weeks — clogged filters make the compressor work harder.',
      'Use a 3–4 hour sleep timer instead of running it all night.',
      'Prefer an inverter AC — it adjusts compressor load to demand instead of full on/off cycling.',
    ],
    useTips: [
      'Keep doors and windows sealed while it runs.',
      "Setting the temperature far below what you need doesn't cool the room faster — the compressor runs the same either way.",
    ],
  },
  {
    key: 'refrigerator',
    label: 'Refrigerator',
    icon: 'fridge-outline',
    watts: '200–400W (compressor; runs intermittently)',
    usage: '~15–60 units/month (~45 typical for a mid-size frost-free)',
    reduceTips: [
      'Let hot food cool to room temperature before refrigerating it.',
      'Clean the condenser coils at the back periodically — dust insulates them and forces harder cooling.',
      "Don't overfill or leave it nearly empty — both reduce efficiency.",
      'Check the door seal for gaps that let cold air leak out.',
    ],
    useTips: [
      'Keep it away from direct sunlight or the stove.',
      'Minimize how often and how long the door stays open.',
    ],
  },
  {
    key: 'washing_machine',
    label: 'Washing Machine',
    icon: 'washing-machine',
    watts: '400–1400W (heating for a hot wash is 80%+ of the energy use)',
    usage: '~15 units/month for cold-wash cycles — hot-wash cycles cost far more',
    reduceTips: [
      'Wash in cold or 40°C water instead of 60°C — cuts energy use by up to 55%.',
      'Only run full loads — a half-full drum uses about the same energy.',
      "Use the quick/eco cycle when clothes aren't heavily soiled.",
    ],
    useTips: [
      "Don't overload the drum — it forces the motor to work harder and wears it out faster.",
      'Clean the lint filter regularly.',
    ],
  },
  {
    key: 'television',
    label: 'Television',
    icon: 'television',
    watts: '60–120W (32–43" LED)',
    usage: '~12 units/month at 5 hrs/day',
    reduceTips: [
      'Lower the screen brightness — the single biggest lever for an LED TV.',
      'Turn off "vivid"/dynamic picture modes, which push the backlight to max.',
      "Switch off at the wall instead of leaving it on standby if you'll be away for a while.",
    ],
    useTips: [
      "Use the TV's built-in eco/power-saving mode.",
      "Avoid leaving it on as background noise.",
    ],
  },
  {
    key: 'geyser',
    label: 'Water Heater / Geyser',
    icon: 'water-boiler',
    watts: '2000–3000W (storage) · 3000–4500W (instant)',
    usage: '~30–45 units/month',
    reduceTips: [
      "Set the thermostat to about 60°C, not max — hotter water just gets diluted with cold anyway.",
      'Heat water once for the whole household in sequence rather than switching it on repeatedly.',
      "Turn it off right after use — don't leave it on to 'keep warm'.",
      'Choose a 5-star/BEE-rated or well-insulated tank — cuts consumption by up to 60%.',
    ],
    useTips: [
      "Don't leave a storage geyser running unattended for long periods — a faulty thermostat can waste power continuously.",
    ],
  },
  {
    key: 'microwave',
    label: 'Microwave Oven',
    icon: 'microwave',
    watts: '1200–1500W (up to 2000W for grill/convection)',
    usage: '~13–20 units/month at 20–30 min/day',
    reduceTips: [
      'Use it instead of the oven or stovetop for small reheating jobs — much faster for small quantities.',
      "Avoid opening the door repeatedly mid-cook — it resets the heating.",
      'Match the container size to the amount of food.',
    ],
    useTips: [
      "Don't run it empty or with metal containers inside.",
      'Clean the interior regularly — splattered food absorbs energy and forces longer cook times.',
    ],
  },
  {
    key: 'iron',
    label: 'Electric Iron',
    icon: 'iron',
    watts: '800–2000W (avg ~1100W)',
    usage: '~7–9 units/month at 20 min/day, 5 days/week',
    reduceTips: [
      'Iron clothes in batches rather than one at a time with reheating gaps in between.',
      'Use the heat setting appropriate for the fabric — overheating synthetics wastes energy.',
      'Unplug it as soon as the last item is done instead of leaving it hot and idle.',
    ],
    useTips: [
      'Dampen clothes instead of using continuous steam spray — steam mode draws more power.',
      "Don't iron clothes that are already dry with barely any wrinkles.",
    ],
  },
  {
    key: 'led_light',
    label: 'LED Bulb / Tube Light',
    icon: 'lightbulb-on-outline',
    watts: '~9–10W (bulb) · ~18–20W (4ft tube, vs. 40W+ for old fluorescent)',
    usage: '~1.5 units/month per bulb · ~3 units/month per tube (5 hrs/day)',
    reduceTips: [
      'Replace any remaining incandescent/CFL/fluorescent lights with LED — up to 90% less energy, 15x longer life.',
      'Use daylight or motion sensors for passageways and outdoor lights.',
      'Choose lumens matched to the room size instead of over-lighting.',
    ],
    useTips: [
      'Turn lights off when leaving a room even for a few minutes — unlike CFLs, LEDs have no extra wear from frequent switching.',
    ],
  },
  {
    key: 'water_pump',
    label: 'Water Pump / Motor',
    icon: 'pump',
    watts: '~500–600W (0.5 HP) · ~850–1000W (1 HP)',
    usage: '~11–17 units/month at 30–45 min/day',
    reduceTips: [
      "Fix the tank's float-valve/auto-cutoff so the pump doesn't keep running after the tank is full — a stuck float is a very common silent waster.",
      'Size the pump to the actual head/distance needed — an oversized pump wastes power.',
      'Service it annually — worn bearings or misalignment increase power draw.',
    ],
    useTips: [
      'Never let the pump run dry — it burns out the motor and wastes power.',
      'Avoid running it during peak-demand hours if your tariff is time-of-day based.',
    ],
  },
  {
    key: 'mixer_grinder',
    label: 'Mixer Grinder',
    icon: 'blender',
    watts: '500–750W',
    usage: '~8 units/month at 30 min/day',
    reduceTips: [
      'Keep the blades sharp and clean — dull blades make the motor work harder for the same result.',
      "Don't overload the jars — extra strain reduces efficiency and shortens motor life.",
      'Consider a BLDC-motor mixer — more RPM at lower wattage.',
    ],
    useTips: [
      "Don't run it continuously beyond its rated duty cycle — most mixers are built for short bursts, not long grinding sessions.",
    ],
  },
  {
    key: 'kettle',
    label: 'Electric Kettle',
    icon: 'kettle',
    watts: '1000–2000W (some up to 3000W)',
    usage: '~10–16 units/month at 3–4 boils/day',
    reduceTips: [
      "Boil only the water you actually need — boiling extra wastes energy reheating water you won't use.",
      'Choose a kettle with auto shut-off/boil-dry protection.',
      'Descale it regularly — mineral buildup on the heating element reduces efficiency.',
    ],
    useTips: [
      "Don't reboil already-hot water repeatedly — use a flask instead.",
      'Keep the lid closed while boiling.',
    ],
  },
  {
    key: 'laptop_desktop',
    label: 'Laptop / Desktop',
    icon: 'laptop',
    watts: '40–65W (laptop) · 200–300W (desktop + monitor)',
    usage: '~8 units/month (laptop) · ~40 units/month (desktop), both at 5.5 hrs/day',
    reduceTips: [
      'Enable power-saving/sleep mode after short idle periods.',
      'Lower the screen brightness.',
      'Prefer a laptop over a desktop for light tasks — roughly 4–5x less power.',
      'Unplug the charger/power supply at the wall — desktops especially draw phantom power even when "off" but plugged in.',
    ],
    useTips: [
      "Don't leave it charging for extended periods after it hits 100%.",
      'Keep the vents unblocked — overheating increases fan power draw.',
    ],
  },
  {
    key: 'air_cooler',
    label: 'Air Cooler',
    icon: 'weather-windy',
    watts: '180–250W (desert) · 50–150W (personal/tower)',
    usage: '~42 units/month (desert) · ~21 units/month (personal), both at 7 hrs/day in summer',
    reduceTips: [
      'Run it at a moderate fan speed rather than always on max.',
      'Size the cooler to the room — an undersized one has to work continuously.',
      'Clean the cooling pads and water tank regularly — clogged pads reduce cooling and force longer runtime.',
      'Prefer it over an AC in dry climates — it uses about 80% less power for similar comfort.',
    ],
    useTips: [
      'Keep a window or door slightly open for cross-ventilation — a sealed room reduces cooling effectiveness.',
      'Refill or drain the water tank regularly to avoid stagnation and motor strain.',
    ],
  },
];
